import { STATE } from "@paycheck/shared";
import type { SigState, Signer } from "@/components/check";
import type { JobView, MilestoneView } from "./jobs";
import { verifierLabel } from "./labels";

/** One signature line per verifier on the panel, filled in as verdicts are sealed and revealed. */
export function signersFor(job: JobView, ms: MilestoneView | undefined): Signer[] {
  const panel = job.agreement?.panel ?? (job.draft?.terms.verifierIds ?? []).map(Number);
  return panel.map((vid, slot) => {
    const v = job.verifiers[vid];
    const vote = ms?.votes.find((x) => x.slot === slot);
    let state: SigState = "empty";
    if (vote?.verdict) state = vote.verdict === 1 ? "pass" : vote.verdict === 2 ? "fail" : "escalate";
    else if (vote?.committed) state = "sealed";
    return { key: vid, name: v ? verifierLabel(v) : `Verifier #${vid}`, state, href: vote?.reportPublic ? `/r/${vote.evidenceHash}` : undefined };
  });
}

export const outcomeOf = (state: number) => (state === STATE.Paid ? "paid" : state === STATE.Refunded ? "refunded" : state === STATE.Review ? "review" : null);
