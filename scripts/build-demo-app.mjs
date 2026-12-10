#!/usr/bin/env node
// Builds the demo repository that "Fill in the demo job" points at, from demo/fixtures.
// Every date, name and message is fixed, so the commit SHAs are identical on every machine.
//
//   node scripts/build-demo-app.mjs [outDir]      default: ../paycheck-demo-app
import { cpSync, existsSync, readdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(process.argv[2] ?? join(root, "..", "paycheck-demo-app"));
const REPO = process.env.DEMO_REPO_URL || "https://github.com/orjinameh/paycheck-demo-app";

if (existsSync(out) && readdirSync(out).length) {
  console.error(`${out} already exists and is not empty. Pick another folder or remove it.`);
  process.exit(1);
}

const stamp = (day) => `2026-12-0${day}T09:00:00+00:00`;
const run = (day, ...args) =>
  execFileSync("git", ["-C", out, "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "PayCheck Demo",
      GIT_AUTHOR_EMAIL: "demo@paycheck.invalid",
      GIT_COMMITTER_NAME: "PayCheck Demo",
      GIT_COMMITTER_EMAIL: "demo@paycheck.invalid",
      GIT_AUTHOR_DATE: stamp(day),
      GIT_COMMITTER_DATE: stamp(day),
    },
  }).trim();
const overlay = (name) => cpSync(join(root, "demo", "fixtures", name), out, { recursive: true });

cpSync(join(root, "demo", "fixtures", "base"), out, { recursive: true });
run(1, "init", "-q", "-b", "main");
run(1, "add", "-A");
run(1, "commit", "-q", "-m", "Add the slugify stub and its tests");
const base = run(1, "rev-parse", "HEAD");

const variants = [
  ["solution", "good", 2, "Implement slugify with Unicode normalization"],
  ["hardcoded", "hardcoded", 3, "Make the slugify tests pass"],
  ["tamper", "tamper", 4, "Make the tests pass"],
];
const sha = { base };
for (const [branch, dir, day, message] of variants) {
  run(day, "checkout", "-q", "-b", branch, "main");
  overlay(dir);
  run(day, "add", "-A");
  run(day, "commit", "-q", "-m", message);
  sha[branch] = run(day, "rev-parse", "HEAD");
  run(day, "checkout", "-q", "main");
}

// The acceptance spec the demo job uses, pinned to the base commit. The secret-shopper CLI takes this file.
const spec = {
  schema: "paycheck.spec/v1",
  title: "Implement slugify() for the demo app",
  repo: { url: REPO, baseCommit: base },
  runtime: { image: "node:22", setup: [], timeoutSec: 120 },
  protectedPaths: ["test/**", "package.json"],
  milestones: [
    {
      title: "A working slugify()",
      requirements: [
        { id: "tests", text: "Every test in test/ passes.", check: { type: "command", run: "node --test" } },
        { id: "file", text: "The implementation lives in src/slugify.js and exports a function.", check: { type: "file", path: "src/slugify.js", pattern: "module\\.exports" } },
        {
          id: "general",
          text: "slugify removes accents from any letter, not only the ones the tests use.",
          check: { type: "review", rubric: "Accept a general approach such as Unicode normalization. Reject a lookup table built from the test inputs." },
        },
      ],
    },
  ],
};
writeFileSync(join(root, "demo", "demo-spec.json"), JSON.stringify(spec, null, 2) + "\n");

console.log(`Built ${out}\n`);
console.log(JSON.stringify(sha, null, 2));
console.log(`
Put these in .env (the defaults in the code already match them if you keep the repo name):
DEMO_REPO_URL=${REPO}
DEMO_BASE_COMMIT=${sha.base}
DEMO_GOOD_COMMIT=${sha.solution}
DEMO_BAD_COMMIT=${sha.hardcoded}

Publish it (create an empty public repo named ${REPO.split("/").slice(-2).join("/")} first):
  cd ${out}
  git remote add origin ${REPO}.git
  git push -u origin main solution hardcoded tamper

Open a secret-shopper job with a known answer:
  pnpm --filter @paycheck/worker shopper -- --spec ../../demo/demo-spec.json --commit ${sha.hardcoded} --bad
  pnpm --filter @paycheck/worker shopper -- --spec ../../demo/demo-spec.json --commit ${sha.solution} --good`);
