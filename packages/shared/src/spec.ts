/**
 * The executable acceptance spec. Client and developer sign its hash inside the Terms, so "done" is
 * fixed before any work starts. Each requirement says how it is checked:
 *   command  the runner executes it in a sandbox and compares the exit code
 *   file     the runner checks a file exists (and optionally matches a pattern)
 *   review   the model reviewers judge it against the code, citing file and line
 * protectedPaths (tests, fixtures, the spec itself) must not change between baseCommit and the
 * delivered commit, so a delivery cannot pass by editing the tests.
 */
export const SPEC_SCHEMA = "paycheck.spec/v1" as const;

export type Check =
  | { type: "command"; run: string; expectExit?: number; timeoutSec?: number }
  | { type: "file"; path: string; pattern?: string }
  | { type: "review"; rubric?: string };

export interface Requirement {
  id: string;
  text: string;
  check: Check;
}

export interface MilestoneSpec {
  title: string;
  summary?: string;
  requirements: Requirement[];
}

export interface AcceptanceSpec {
  schema: typeof SPEC_SCHEMA;
  title: string;
  repo: { url: string; baseCommit: string };
  runtime: { image: string; setup: string[]; timeoutSec: number };
  protectedPaths: string[];
  milestones: MilestoneSpec[];
}

export const ALLOWED_IMAGES = /^(node|python|golang|rust|ruby|eclipse-temurin|denoland\/deno|oven\/bun):[A-Za-z0-9._-]+$/;
const GITHUB_REPO = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;
const SHA = /^[0-9a-f]{40}$/;
const REQ_ID = /^[A-Za-z][A-Za-z0-9_-]{0,15}$/;

export function parseGithubRepo(url: string): { owner: string; repo: string } | null {
  const m = GITHUB_REPO.exec(url.trim());
  return m ? { owner: m[1], repo: m[2] } : null;
}

export function validateSpec(input: unknown): { ok: true; spec: AcceptanceSpec } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const err = (path: string, msg: string) => errors.push(`${path}: ${msg}`);
  const s = input as AcceptanceSpec;
  if (!s || typeof s !== "object") return { ok: false, errors: ["spec must be an object"] };
  if (s.schema !== SPEC_SCHEMA) err("schema", `must be "${SPEC_SCHEMA}"`);
  if (typeof s.title !== "string" || !s.title.trim() || s.title.length > 120) err("title", "1-120 characters");

  if (!s.repo || typeof s.repo !== "object") err("repo", "required");
  else {
    if (typeof s.repo.url !== "string" || !parseGithubRepo(s.repo.url)) err("repo.url", "must be https://github.com/owner/repo");
    if (typeof s.repo.baseCommit !== "string" || !SHA.test(s.repo.baseCommit)) err("repo.baseCommit", "40-character lowercase commit SHA");
  }

  if (!s.runtime || typeof s.runtime !== "object") err("runtime", "required");
  else {
    if (typeof s.runtime.image !== "string" || !ALLOWED_IMAGES.test(s.runtime.image))
      err("runtime.image", "an official image such as node:22, python:3.12 or golang:1.23");
    if (!Array.isArray(s.runtime.setup) || s.runtime.setup.length > 5 || s.runtime.setup.some((c) => typeof c !== "string" || c.length > 300))
      err("runtime.setup", "up to 5 commands of 300 characters");
    if (!Number.isInteger(s.runtime.timeoutSec) || s.runtime.timeoutSec < 30 || s.runtime.timeoutSec > 900)
      err("runtime.timeoutSec", "30-900 seconds");
  }

  if (!Array.isArray(s.protectedPaths) || s.protectedPaths.length > 20 || s.protectedPaths.some((p) => typeof p !== "string" || !p || p.length > 200))
    err("protectedPaths", "up to 20 glob patterns");

  if (!Array.isArray(s.milestones) || s.milestones.length < 1 || s.milestones.length > 10) err("milestones", "1-10 milestones");
  else
    s.milestones.forEach((m, i) => {
      const p = `milestones[${i}]`;
      if (typeof m?.title !== "string" || !m.title.trim() || m.title.length > 120) err(`${p}.title`, "1-120 characters");
      if (!Array.isArray(m?.requirements) || m.requirements.length < 1 || m.requirements.length > 20) {
        err(`${p}.requirements`, "1-20 requirements");
        return;
      }
      const ids = new Set<string>();
      m.requirements.forEach((r, j) => {
        const q = `${p}.requirements[${j}]`;
        if (typeof r?.id !== "string" || !REQ_ID.test(r.id)) err(`${q}.id`, "letter first, up to 16 of [A-Za-z0-9_-]");
        else if (ids.has(r.id)) err(`${q}.id`, `duplicate id ${r.id}`);
        else ids.add(r.id);
        if (typeof r?.text !== "string" || !r.text.trim() || r.text.length > 500) err(`${q}.text`, "1-500 characters");
        const c = r?.check as Check | undefined;
        if (!c || typeof c !== "object") return err(`${q}.check`, "required");
        if (c.type === "command") {
          if (typeof c.run !== "string" || !c.run.trim() || c.run.length > 300) err(`${q}.check.run`, "1-300 characters");
          if (c.expectExit !== undefined && (!Number.isInteger(c.expectExit) || c.expectExit < 0 || c.expectExit > 255))
            err(`${q}.check.expectExit`, "0-255");
          if (c.timeoutSec !== undefined && (!Number.isInteger(c.timeoutSec) || c.timeoutSec < 1 || c.timeoutSec > 600))
            err(`${q}.check.timeoutSec`, "1-600 seconds");
        } else if (c.type === "file") {
          if (typeof c.path !== "string" || !c.path || c.path.length > 200 || c.path.startsWith("/") || c.path.split("/").includes(".."))
            err(`${q}.check.path`, "a relative path inside the repo");
          if (c.pattern !== undefined) {
            try {
              if (typeof c.pattern !== "string" || c.pattern.length > 200) throw new Error();
              new RegExp(c.pattern);
            } catch {
              err(`${q}.check.pattern`, "a valid regular expression up to 200 characters");
            }
          }
        } else if (c.type === "review") {
          if (c.rubric !== undefined && (typeof c.rubric !== "string" || c.rubric.length > 1000)) err(`${q}.check.rubric`, "up to 1000 characters");
        } else err(`${q}.check.type`, 'one of "command", "file", "review"');
      });
    });

  return errors.length ? { ok: false, errors } : { ok: true, spec: s };
}

/** Glob to RegExp for protectedPaths: ** spans directories, * and ? stay inside one segment. */
export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
        if (glob[i + 1] === "/") i++;
      } else re += "[^/]*";
    } else if (ch === "?") re += "[^/]";
    else re += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

export function requirementsByType(m: MilestoneSpec) {
  return {
    machine: m.requirements.filter((r) => r.check.type !== "review"),
    review: m.requirements.filter((r) => r.check.type === "review"),
  };
}
