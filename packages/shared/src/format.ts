import { BaseError, ContractFunctionRevertedError, formatUnits, parseUnits } from "viem";

export function formatUsd8(units: bigint | number | string): string {
  const s = formatUnits(BigInt(units), 6);
  const [whole, frac = ""] = s.split(".");
  const trimmed = frac.replace(/0+$/, "");
  return `${whole}.${trimmed.padEnd(2, "0").slice(0, Math.max(2, trimmed.length))}`;
}

export function parseUsd8(text: string): bigint {
  return parseUnits(text.trim(), 6);
}

export function shortAddress(a: string): string {
  return a && a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

export function shortHash(h: string, n = 8): string {
  return h && h.length > n + 4 ? `${h.slice(0, n + 2)}…` : h;
}

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return "now";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m`;
  return `${Math.floor(seconds)}s`;
}

const MESSAGES: Record<string, string> = {
  NotClient: "Only the client can do that.",
  NotDeveloper: "Only the developer can do that.",
  NotArbiter: "Only this agreement's arbiter can rule.",
  NotAuditor: "Only the auditor can reveal audit answers.",
  NotVerifier: "This key is not a registered verifier.",
  NotPanelVerifier: "This verifier is not on the agreement's panel.",
  RevokedVerifier: "This verifier has been revoked.",
  NewAgreementsPaused: "New agreements are paused by the operator.",
  AgreementExists: "These exact terms were already funded.",
  PartiesNotDistinct: "Client, developer, payee and arbiter must be different addresses.",
  ArbiterNotApproved: "That arbiter is not on the approved list.",
  PayeeNotAgentWallet: "The payee must be the developer agent's ERC-8004 wallet.",
  NotAgentController: "The developer does not control that ERC-8004 agent.",
  BadWindow: "Windows must be between 1 minute and 7 days.",
  BadMilestones: "Use 1 to 10 milestones, each with a deadline.",
  BadDeadline: "Deadlines must be in the future and within a year.",
  BadAmount: "Each milestone must be between 0.01 and 100 tUSD8.",
  TotalTooLarge: "Testnet agreements are capped at 100 tUSD8.",
  BadPanel: "The panel needs 1 to 4 distinct verifiers, including a bonded reviewer.",
  VerifierNotEligible: "A verifier on the panel is revoked or under-bonded.",
  ConflictedVerifier: "A verifier on the panel belongs to one of the parties.",
  SameFamily: "Two reviewers on the panel use the same model family.",
  BadSignature: "The signature does not match the developer.",
  FundingMismatch: "The token transfer did not deliver the full amount.",
  BadState: "The milestone is not in the right state for that.",
  DeadlinePassed: "The milestone deadline has passed.",
  DeadlineNotPassed: "The deadline has not passed yet.",
  TooManyAttempts: "This milestone has used all 5 attempts.",
  CommitClosed: "The commit window has closed.",
  RevealTooEarly: "Reveals open once every verifier has committed or the commit window closes.",
  RevealClosed: "The reveal window has closed.",
  SealMismatch: "The revealed verdict does not match the sealed one.",
  VetoWindowClosed: "The veto window has closed.",
  VetoWindowOpen: "The veto window is still open.",
  ReviewWindowOpen: "The arbiter still has time to rule.",
  ReviewWindowClosed: "The arbiter's window has closed; settle the timeout instead.",
  DisputeWindowClosed: "Disputes must be raised within 3 days of a failure.",
  AlreadyDisputed: "This attempt was already disputed.",
  AlreadyFrozen: "AI verdicts are already frozen for this agreement.",
  BadAuditProof: "The audit answer does not match the commitment.",
  TooEarly: "Too early for that.",
  InsufficientBond: "The verifier's free bond is too small for this verdict.",
};

/** Turn a viem error into one sentence for the UI. */
export function friendlyError(e: unknown): string {
  if (e instanceof BaseError) {
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName ?? "";
      return MESSAGES[name] ?? (name || revert.shortMessage);
    }
    if (/User rejected|denied/i.test(e.shortMessage)) return "You cancelled the request in your wallet.";
    return e.shortMessage;
  }
  return e instanceof Error ? e.message : String(e);
}
