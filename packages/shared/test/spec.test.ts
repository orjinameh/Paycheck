import { test } from "node:test";
import assert from "node:assert/strict";
import { validateSpec, globToRegExp, parseGithubRepo, SPEC_SCHEMA } from "../src/spec";

const good = {
  schema: SPEC_SCHEMA,
  title: "Invoice API",
  repo: { url: "https://github.com/acme/invoice-api", baseCommit: "a".repeat(40) },
  runtime: { image: "node:22", setup: ["npm ci"], timeoutSec: 300 },
  protectedPaths: ["test/**", "paycheck.spec.json"],
  milestones: [
    {
      title: "Totals",
      requirements: [
        { id: "R1", text: "Tests pass", check: { type: "command", run: "npm test" } },
        { id: "R2", text: "API documented", check: { type: "file", path: "docs/API.md", pattern: "POST /invoices" } },
        { id: "R3", text: "Rounding uses integer cents", check: { type: "review" } },
      ],
    },
  ],
};

test("accepts a well-formed spec", () => {
  const r = validateSpec(good);
  assert.equal(r.ok, true, JSON.stringify(r));
});

test("rejects unsafe or malformed specs with readable errors", () => {
  const bad = structuredClone(good) as any;
  bad.runtime.image = "evil/miner:latest";
  bad.repo.baseCommit = "main";
  bad.milestones[0].requirements[1].check.path = "../secrets";
  bad.milestones[0].requirements[2].id = "R1";
  const r = validateSpec(bad);
  assert.equal(r.ok, false);
  if (!r.ok) {
    const all = r.errors.join("\n");
    assert.match(all, /runtime.image/);
    assert.match(all, /baseCommit/);
    assert.match(all, /check.path/);
    assert.match(all, /duplicate id R1/);
  }
});

test("globs match like .gitignore-style paths", () => {
  assert.ok(globToRegExp("test/**").test("test/a/b.spec.ts"));
  assert.ok(globToRegExp("**/*.test.ts").test("src/x/y.test.ts"));
  assert.ok(!globToRegExp("src/*.ts").test("src/a/b.ts"));
  assert.ok(globToRegExp("paycheck.spec.json").test("paycheck.spec.json"));
});

test("parses GitHub repo URLs", () => {
  assert.deepEqual(parseGithubRepo("https://github.com/acme/invoice-api.git"), { owner: "acme", repo: "invoice-api" });
  assert.equal(parseGithubRepo("https://gitlab.com/acme/x"), null);
});
