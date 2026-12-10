import { STATE } from "@paycheck/shared";
import type { MilestoneView } from "./jobs";

export type Who = "developer" | "client" | "arbiter" | "verifiers" | "anyone" | "nobody";

const clock = (t: number) => new Date(t * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

/** One sentence on what has to happen next and who can do it. Shown in the UI and returned to agents. */
export function nextStep(ms: MilestoneView, now: number): { who: Who; text: string } {
  const panel = ms.votes.length;
  switch (ms.state) {
    case STATE.Open:
      return now > ms.deadline
        ? { who: "client", text: "The deadline passed with no submission. The client can take the money back." }
        : { who: "developer", text: ms.attempt ? "Waiting for the developer's next commit." : "Waiting for the developer to submit a commit." };
    case STATE.Submitted:
      if (now > ms.revealDeadline) return { who: "anyone", text: "The reveal window is over. Anyone can finalize this attempt." };
      if (ms.commits < panel && now <= ms.commitDeadline) return { who: "verifiers", text: `Verifiers are sealing their verdicts (${ms.commits} of ${panel} sealed).` };
      return { who: "verifiers", text: `Verdicts are being revealed (${ms.reveals} of ${panel} open).` };
    case STATE.Passed:
      return now <= ms.vetoUntil
        ? { who: "client", text: `Every verifier passed it. The client can veto until ${clock(ms.vetoUntil)}; after that anyone can release the payment.` }
        : { who: "anyone", text: "The veto window is over. Anyone can release the payment." };
    case STATE.Failed:
      return { who: "developer", text: "A verifier failed this attempt. The developer can fix and resubmit, or dispute within 3 days." };
    case STATE.Review:
      return now <= ms.reviewUntil
        ? { who: "arbiter", text: `The arbiter decides. If they stay silent, ${clock(ms.reviewUntil)} is the cut-off.` }
        : { who: "anyone", text: "The arbiter's time is up. Anyone can settle the timeout." };
    case STATE.Paid:
      return { who: "nobody", text: "Paid to the developer's wallet." };
    case STATE.Refunded:
      return { who: "nobody", text: "Returned to the client." };
    default:
      return { who: "nobody", text: "Not created." };
  }
}
