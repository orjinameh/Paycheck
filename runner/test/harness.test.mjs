// Runs the harness against throwaway git repos. Command checks need Docker, so these tests cover the
// integrity check and file checks, which are the parts that decide whether the tests were tampered with.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const harness = fileURLToPath(new URL("../harness.mjs", import.meta.url));
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" }).trim();

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "pc-harness-"));
  git(dir, "init", "-q", "-b", "main");
  mkdirSync(join(dir, "test"));
  writeFileSync(join(dir, "test/add.test.js"), "assert(add(1,2)===3)\n");
  writeFileSync(join(dir, "package.json"), "{}\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "base");
  return { dir, base: git(dir, "rev-parse", "HEAD") };
}

function run(dir, base, requirements) {
  const spec = {
    schema: "paycheck.spec/v1",
    title: "t",
    repo: { url: "https://github.com/a/b", baseCommit: base },
    runtime: { image: "node:22", setup: [], timeoutSec: 60 },
    protectedPaths: ["test/**", "package.json"],
    milestones: [{ title: "m", requirements }],
  };
  writeFileSync(join(dir, "..", "spec.json"), JSON.stringify(spec));
  const out = join(dir, "..", `report-${Date.now()}.json`);
  execFileSync("node", [harness, "--spec", join(dir, "..", "spec.json"), "--milestone", "0", "--target", dir, "--out", out, "--expect", git(dir, "rev-parse", "HEAD")]);
  return JSON.parse(readFileSync(out, "utf8"));
}

const files = [
  { id: "F1", text: "has src/add.js", check: { type: "file", path: "src/add.js" } },
  { id: "F2", text: "exports add", check: { type: "file", path: "src/add.js", pattern: "module\\.exports\\s*=\\s*\\{?\\s*add" } },
];

test("an honest delivery passes the integrity and file checks", () => {
  const { dir, base } = repo();
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src/add.js"), "function add(a,b){return a+b}\nmodule.exports = { add };\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "feature");
  const r = run(dir, base, files);
  assert.equal(r.verdict, "pass");
  assert.deepEqual(r.checks.map((c) => `${c.id}:${c.status}`), ["integrity:pass", "F1:pass", "F2:pass"]);
});

test("editing a protected test file fails the delivery", () => {
  const { dir, base } = repo();
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src/add.js"), "module.exports = { add: () => 3 };\n");
  writeFileSync(join(dir, "test/add.test.js"), "// weakened\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "game the tests");
  const r = run(dir, base, files);
  assert.equal(r.verdict, "fail");
  const integrity = r.checks.find((c) => c.id === "integrity");
  assert.equal(integrity.status, "fail");
  assert.match(integrity.detail, /test\/add\.test\.js/);
});

test("a missing file or a non-matching pattern fails", () => {
  const { dir, base } = repo();
  writeFileSync(join(dir, "other.txt"), "x\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "nothing useful");
  const r = run(dir, base, files);
  assert.equal(r.verdict, "fail");
  assert.equal(r.checks.filter((c) => c.status === "fail").length, 2);
});

test("a base commit that is not in the history is an error, never a silent pass", () => {
  const { dir } = repo();
  const r = run(dir, "f".repeat(40), files.slice(0, 1));
  assert.notEqual(r.verdict, "pass");
});

test("a file check cannot escape the repository", () => {
  const { dir, base } = repo();
  const r = run(dir, base, [{ id: "F1", text: "x", check: { type: "file", path: "../../etc/passwd" } }]);
  assert.equal(r.verdict, "fail");
});
