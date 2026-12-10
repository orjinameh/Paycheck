import type { AcceptanceSpec, CheckResult } from "@paycheck/shared";

export interface RunnerInput {
  /** short id used in the workflow's run name */
  jobId: string;
  /** owner/name of the delivery repository */
  repo: string;
  commit: string;
  spec: AcceptanceSpec;
  milestone: number;
}

/** report.json written by runner/harness.mjs */
export interface RunnerReport {
  schema: "paycheck.runner/v1";
  repo: string;
  commit: string;
  baseCommit: string;
  image: string | null;
  checks: CheckResult[];
  verdict: "pass" | "fail" | "escalate";
  runUrl: string | null;
  startedAt: string;
  finishedAt: string;
}

/** Only this milestone, only its machine requirements, so the dispatch input stays small. */
export function reduceSpec(spec: AcceptanceSpec, m: number): AcceptanceSpec {
  const ms = spec.milestones[m];
  return { ...spec, milestones: [{ ...ms, requirements: ms.requirements.filter((r) => r.check.type !== "review") }] };
}
