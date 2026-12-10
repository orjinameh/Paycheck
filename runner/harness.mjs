#!/usr/bin/env node
// PayCheck runner harness. Executes the machine-checkable requirements of one milestone against a
// checked-out commit and writes report.json. Commands run in Docker with no network; only the spec's
// setup step (dependency install) gets network. No dependencies: this file runs on a bare GitHub runner.
//
//   node harness.mjs --spec spec.json --milestone 0 --target ./target --out report.json \
//                    [--expect <commit sha>] [--run-url <url>]
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve, join, relative } from "node:path";

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, "")] = process.argv[i + 1];
const spec = JSON.parse(readFileSync(args.spec, "utf8"));
const m = Number(args.milestone ?? 0);
const milestone = spec.milestones?.[m];
if (!milestone) throw new Error(`spec has no milestone ${m}`);
const target = resolve(args.target);
const startedAt = new Date().toISOString();
const checks = [];
const tail = (s, n = 1500) => (s.length > n ? `…${s.slice(-n)}` : s);

function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") { re += ".*"; i++; if (glob[i + 1] === "/") i++; }
      else re += "[^/]*";
    } else if (ch === "?") re += "[^/]";
    else re += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

function git(...a) {
  return spawnSync("git", ["-C", target, ...a], { encoding: "utf8" });
}

// 0. the checkout is the commit the developer signed
const head = git("rev-parse", "HEAD").stdout.trim();
if (args.expect && head !== args.expect) {
  checks.push({ id: "commit", type: "integrity", status: "error", detail: `checked out ${head}, expected ${args.expect}` });
}

// 1. integrity: protected paths unchanged since the base commit both parties signed
const diff = git("diff", "--name-only", `${spec.repo.baseCommit}..HEAD`);
if (diff.status !== 0) {
  checks.push({ id: "integrity", type: "integrity", status: "error", detail: `git diff failed: ${tail(diff.stderr.trim(), 300)}` });
} else {
  const changed = diff.stdout.split("\n").filter(Boolean);
  const globs = (spec.protectedPaths ?? []).map(globToRegExp);
  const touched = changed.filter((f) => globs.some((g) => g.test(f)));
  checks.push({
    id: "integrity",
    type: "integrity",
    status: touched.length ? "fail" : "pass",
    detail: touched.length
      ? `protected files changed since the base commit: ${touched.join(", ")}`
      : `${changed.length} files changed since the base commit, none of them protected`,
  });
}

// 2. file checks
for (const r of milestone.requirements.filter((r) => r.check.type === "file")) {
  const p = resolve(target, r.check.path);
  if (relative(target, p).startsWith("..")) {
    checks.push({ id: r.id, type: "file", status: "fail", detail: "path escapes the repository" });
    continue;
  }
  if (!existsSync(p) || !statSync(p).isFile()) {
    checks.push({ id: r.id, type: "file", status: "fail", detail: `${r.check.path} does not exist` });
    continue;
  }
  if (r.check.pattern) {
    const ok = new RegExp(r.check.pattern, "m").test(readFileSync(p, "utf8"));
    checks.push({ id: r.id, type: "file", status: ok ? "pass" : "fail", detail: `${r.check.path} ${ok ? "matches" : "does not match"} /${r.check.pattern}/` });
  } else checks.push({ id: r.id, type: "file", status: "pass", detail: `${r.check.path} exists` });
}

// 3. setup, then each command, in the spec's image
const commands = milestone.requirements.filter((r) => r.check.type === "command");
if (commands.length) {
  const image = spec.runtime.image;
  const limits = ["--memory", "2g", "--cpus", "2", "--pids-limit", "512", "--security-opt", "no-new-privileges"];
  let n = 0;
  const docker = (network, script, timeoutSec) => {
    const name = `paycheck-${process.pid}-${n++}`;
    const started = Date.now();
    const r = spawnSync(
      "docker",
      ["run", "--rm", "--name", name, "--network", network, ...limits, "-v", `${target}:/work`, "-w", "/work", "-e", "CI=true", image, "sh", "-c", script],
      { encoding: "utf8", timeout: timeoutSec * 1000, maxBuffer: 64 * 1024 * 1024 },
    );
    const timedOut = r.error?.code === "ETIMEDOUT";
    if (timedOut) spawnSync("docker", ["rm", "-f", name]);
    return { code: timedOut ? null : r.status, timedOut, ms: Date.now() - started, out: `${r.stdout ?? ""}${r.stderr ?? ""}`, err: r.error };
  };
  const pull = spawnSync("docker", ["pull", "-q", image], { encoding: "utf8", timeout: 300_000 });
  if (pull.status !== 0) {
    for (const r of commands) checks.push({ id: r.id, type: "command", status: "error", detail: `could not pull ${image}` });
  } else {
    const setupScript = (spec.runtime.setup ?? []).join(" && ") || "true";
    const setup = docker("bridge", setupScript, spec.runtime.timeoutSec ?? 300);
    if (setup.code !== 0) {
      for (const r of commands)
        checks.push({
          id: r.id,
          type: "command",
          status: "fail",
          detail: setup.timedOut ? "setup timed out" : `setup failed with exit code ${setup.code}`,
          outputTail: tail(setup.out),
          durationMs: setup.ms,
        });
    } else {
      for (const r of commands) {
        const expect = r.check.expectExit ?? 0;
        const run = docker("none", r.check.run, r.check.timeoutSec ?? 300);
        const ok = !run.timedOut && run.code === expect;
        checks.push({
          id: r.id,
          type: "command",
          status: ok ? "pass" : "fail",
          detail: run.timedOut ? `\`${r.check.run}\` timed out` : `\`${r.check.run}\` exited ${run.code}, expected ${expect}`,
          exitCode: run.code ?? undefined,
          durationMs: run.ms,
          outputTail: tail(run.out),
        });
      }
    }
  }
}

const anyFail = checks.some((c) => c.status === "fail");
const anyError = checks.some((c) => c.status === "error");
const report = {
  schema: "paycheck.runner/v1",
  milestone: m,
  repo: spec.repo.url,
  commit: head,
  baseCommit: spec.repo.baseCommit,
  image: commands.length ? spec.runtime.image : null,
  checks,
  verdict: anyFail ? "fail" : anyError ? "escalate" : "pass",
  runUrl: args["run-url"] ?? null,
  startedAt,
  finishedAt: new Date().toISOString(),
};
writeFileSync(args.out ?? "report.json", JSON.stringify(report, null, 2));
console.log(`verdict: ${report.verdict}`);
for (const c of checks) console.log(`  ${c.status.padEnd(6)} ${c.id}: ${c.detail}`);
