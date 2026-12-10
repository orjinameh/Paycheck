import type { Hex } from "viem";
import type { VerdictName } from "./states";

/**
 * An evidence report. Each verifier writes one per attempt, hashes it (canonical JSON, keccak256) and
 * seals that hash into its on-chain verdict, so the report cannot change after the verdict is sealed.
 * Reports are published when the verdict is revealed.
 */
export const EVIDENCE_SCHEMA = "paycheck.evidence/v1" as const;

export interface Citation {
  path: string;
  startLine: number;
  endLine: number;
  quote: string;
}

export interface CheckResult {
  id: string;
  type: "command" | "file" | "integrity";
  status: "pass" | "fail" | "error";
  detail: string;
  exitCode?: number;
  durationMs?: number;
  outputTail?: string;
}

export interface RequirementFinding {
  id: string;
  status: "met" | "unmet" | "unclear";
  reason: string;
  citations: Citation[];
}

export interface GuardResult {
  injectionSignals: string[];
  canaryLeaked: boolean;
  citationFailures: string[];
  schemaRetries: number;
  forcedEscalation: string | null;
}

export interface EvidenceReport {
  schema: typeof EVIDENCE_SCHEMA;
  agreementId: Hex;
  milestone: number;
  attempt: number;
  verifier: { id: number; kind: "runner" | "reviewer"; family: string; model: string; stance: string };
  subject: { repo: string; commit: string; baseCommit: string; specHash: Hex; deliveryHash: Hex };
  verdict: VerdictName;
  summary: string;
  checks: CheckResult[];
  findings: RequirementFinding[];
  guard: GuardResult | null;
  run: { url: string | null; image: string | null; startedAt: string; finishedAt: string } | null;
  createdAt: string;
}
