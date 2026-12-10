import { hexToString, type Hex } from "viem";

export const STATE = { None: 0, Open: 1, Submitted: 2, Passed: 3, Failed: 4, Review: 5, Paid: 6, Refunded: 7 } as const;
export const VERDICT = { None: 0, Pass: 1, Fail: 2, Escalate: 3 } as const;
export const RULING = { None: 0, Pay: 1, Refund: 2, Reopen: 3 } as const;
export const KIND = { None: 0, Runner: 1, Reviewer: 2 } as const;
export const SETTLE_REASON = ["released", "missed reveal", "overturned", "secret shopper"] as const;

export type VerdictName = "pass" | "fail" | "escalate";

export const STATE_LABEL: Record<number, string> = {
  0: "Not created",
  1: "Funded",
  2: "Verifying",
  3: "Passed",
  4: "Needs fixes",
  5: "With arbiter",
  6: "Paid",
  7: "Refunded",
};

export const STATE_HINT: Record<number, string> = {
  1: "Money is locked. Waiting for the developer to submit a commit.",
  2: "Verifiers are sealing verdicts. Nobody can see another's verdict until all are in.",
  3: "Every verifier passed it. The client can veto until the window closes, then anyone can release.",
  4: "At least one verifier failed it. The developer can fix and resubmit, or dispute.",
  5: "An approved human arbiter decides. If the arbiter stays silent for 72 hours, the last unanimous pass stands.",
  6: "Paid to the developer's wallet.",
  7: "Returned to the client.",
};

export const VERDICT_LABEL: Record<number, string> = { 0: "Sealed", 1: "Pass", 2: "Fail", 3: "Escalate" };
export const KIND_LABEL: Record<number, string> = { 0: "—", 1: "Runner", 2: "Reviewer" };

export function verdictToNumber(v: VerdictName): number {
  return v === "pass" ? VERDICT.Pass : v === "fail" ? VERDICT.Fail : VERDICT.Escalate;
}

/** Model family stored as bytes32 text, e.g. "anthropic". */
export function familyName(b: Hex): string {
  try {
    return hexToString(b, { size: 32 }).replace(/\0+$/, "");
  } catch {
    return b;
  }
}
