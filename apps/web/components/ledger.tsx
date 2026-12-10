import type { ReactNode } from "react";
import { formatUsd8, shortAddress, shortHash, STATE_LABEL, VERDICT_LABEL, explorerTx } from "@paycheck/shared";
import type { EventRow } from "@/lib/db";
import { relativeTime, verifierLabel } from "@/lib/labels";

export type Names = Record<number, { kind: number; family: string }>;
type Tone = "pass" | "fail" | "hold" | undefined;
interface Line {
  tone?: Tone;
  head: string;
  rest?: string;
  report?: string;
}

const RULING = ["", "paid the developer", "refunded the client", "reopened the milestone"];
const usd = (v: unknown) => formatUsd8(BigInt(String(v ?? 0)));

/** One plain sentence per on-chain event. Events that carry no news for a reader return null. */
export function describe(ev: EventRow, names: Names): Line | null {
  const a = ev.args;
  const who = (vid: unknown) => (names[Number(vid)] ? verifierLabel(names[Number(vid)]) : `Verifier #${vid}`);
  switch (ev.name) {
    case "AgreementCreated":
      return { head: "Job funded", rest: `${usd(a.total)} tUSD8 is locked in escrow.` };
    case "WorkSubmitted":
      return { head: `Attempt ${a.attempt} submitted`, rest: `Commit ${String(a.commit).slice(2, 9)}.` };
    case "VerdictCommitted":
      return { head: `${who(a.verifierId)} sealed a verdict`, rest: BigInt(a.lockAmount ?? 0) > 0n ? `${usd(a.lockAmount)} tUSD8 of its bond is locked behind it.` : undefined };
    case "VerdictRevealed": {
      const v = Number(a.verdict);
      return { head: `${who(a.verifierId)} revealed: ${VERDICT_LABEL[v]}`, tone: v === 1 ? "pass" : v === 2 ? "fail" : "hold", report: a.evidenceHash };
    }
    case "AttemptTallied": {
      const s = Number(a.state);
      return { head: `Tally: ${STATE_LABEL[s]}`, tone: s === 3 ? "pass" : s === 4 ? "fail" : "hold" };
    }
    case "Vetoed":
      return { head: "Client vetoed the payment", rest: "The arbiter decides.", tone: "hold" };
    case "Disputed":
      return { head: "Developer disputed the failure", rest: "The arbiter decides.", tone: "hold" };
    case "ClientAccepted":
      return { head: "Client accepted the work" };
    case "Ruled":
      return { head: `Arbiter ${RULING[Number(a.ruling)] ?? "ruled"}` };
    case "TimeoutSettled":
      return { head: "The arbiter's window ended", rest: a.paid ? "The last unanimous pass stands." : "The milestone reopened.", tone: "hold" };
    case "AuditRevealed":
      return { head: "Audit revealed", rest: `This was a secret-shopper job. The right answer was ${a.good ? "pass" : "fail"}.` };
    case "VerdictOverturned":
      return { head: `${who(a.verifierId)} was overturned`, rest: `${usd(a.amount)} tUSD8 of its bond was slashed.`, tone: "fail" };
    case "ShopperFailed":
      return { head: `${who(a.verifierId)} failed a secret-shopper audit`, rest: `${usd(a.burned)} tUSD8 of its bond was burned.`, tone: "fail" };
    case "MissedReveal":
      return { head: `${who(a.verifierId)} missed its reveal`, rest: `${usd(a.penalty)} tUSD8 penalty.`, tone: "fail" };
    case "Paid":
      return { head: "Paid", rest: `${usd(a.amount)} tUSD8 went to ${shortAddress(a.payee)}.`, tone: "pass" };
    case "Refunded":
      return { head: "Refunded", rest: `${usd(a.amount)} tUSD8 went back to the client.`, tone: "hold" };
    case "FeeSettled":
      return { head: "Fee split", rest: `${usd(a.operatorCut)} to the operator, ${usd(a.verifierPool)} shared by ${a.sharedBy} verifier${Number(a.sharedBy) === 1 ? "" : "s"} that matched the outcome.` };
    case "PayeeHold":
      return { head: "Payment held", rest: "The developer's agent wallet changed after signing, so the arbiter must confirm.", tone: "hold" };
    case "AIFrozen":
      return { head: "AI verdicts frozen", rest: "A human arbiter decides from here.", tone: "hold" };
    default:
      return null;
  }
}

export function Ledger({ events, names, empty, newestFirst, withJob }: { events: EventRow[]; names: Names; empty?: ReactNode; newestFirst?: boolean; withJob?: boolean }) {
  const rows = events
    .map((ev) => ({ ev, line: describe(ev, names) }))
    .filter((r): r is { ev: EventRow; line: Line } => r.line !== null);
  if (newestFirst) rows.reverse();
  if (!rows.length) return <>{empty}</>;
  return (
    <ul className="ledger">
      {rows.map(({ ev, line }) => (
        <li key={ev._id} data-tone={line.tone}>
          <time dateTime={new Date(ev.time * 1000).toISOString()} title={new Date(ev.time * 1000).toLocaleString()} suppressHydrationWarning>
            {relativeTime(ev.time)}
          </time>
          <span>
            <strong>{line.head}</strong>
            {line.rest ? ` ${line.rest}` : ""}
            {withJob && ev.agreementId ? (
              <>
                {" "}
                <a href={`/j/${ev.agreementId}`} className="mono">{shortHash(ev.agreementId, 5)}</a>
              </>
            ) : null}
            {line.report ? (
              <>
                {" "}
                <a href={`/r/${line.report}`}>Read the report</a>
              </>
            ) : null}
            <a className="tx mono" href={explorerTx(ev.tx)} target="_blank" rel="noreferrer">{shortHash(ev.tx, 4)}</a>
          </span>
        </li>
      ))}
    </ul>
  );
}
