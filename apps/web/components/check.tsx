import type { ReactElement } from "react";
import { formatUsd8, shortAddress, shortHash } from "@paycheck/shared";
import { amountInWords } from "@/lib/labels";

export type SigState = "empty" | "sealed" | "pass" | "fail" | "escalate";

export interface Signer {
  key: string | number;
  name: string;
  state: SigState;
  href?: string;
}

const MARK: Record<Exclude<SigState, "empty">, ReactElement> = {
  sealed: (
    <g>
      <rect x="4" y="8" width="20" height="14" rx="1.5" />
      <path d="M4.5 9 L14 16.5 L23.5 9" />
    </g>
  ),
  pass: <path pathLength={1} className="draw" d="M5 15 L11 21 L23 6" />,
  fail: <path pathLength={1} className="draw" d="M6 6 L22 22 M22 6 L6 22" />,
  escalate: <path pathLength={1} className="draw" d="M9 10 C9 3.5 20 3.5 20 10 C20 15 14 15 14 20 M14 24.2 L14 24.3" />,
};

const WORD: Record<SigState, string> = { empty: "waiting", sealed: "sealed", pass: "pass", fail: "fail", escalate: "escalated" };

/**
 * The job as a pay check. A normal check has one signature line; this one has a line for every verifier on the
 * panel, and the money is only good once they have all signed. With no job given it draws the blank form.
 */
export function Check({
  payee,
  amount,
  memo,
  jobId,
  milestone,
  attempt,
  signers,
  outcome,
}: {
  payee?: string;
  amount?: bigint;
  memo?: string;
  jobId?: string;
  milestone?: number;
  attempt?: number;
  signers: Signer[];
  outcome?: "paid" | "refunded" | "review" | null;
}) {
  const filled = amount !== undefined;
  return (
    <figure className="check" data-outcome={outcome ?? undefined} aria-label={filled ? `Pay ${formatUsd8(amount!)} tUSD8 to ${payee}` : "A blank pay check"}>
      <div className="check-top">
        <div className="check-field check-to">
          <span className="check-label">Pay to the order of</span>
          <span className={`check-fill${payee ? " mono" : ""}`}>{payee ? shortAddress(payee) : ""}</span>
        </div>
        <div className="check-amount">
          <span className="check-cur">tUSD8</span>
          <span className="check-num">{filled ? formatUsd8(amount!) : ""}</span>
        </div>
      </div>
      <div className="check-field check-words">
        <span className="check-fill">{filled ? amountInWords(amount!) : ""}</span>
      </div>
      <div className="check-field check-memo">
        <span className="check-label">For</span>
        <span className="check-fill">{memo ?? ""}</span>
      </div>
      <ol className="check-sigs">
        {signers.map((s) => (
          <li key={s.key} className="sig" data-state={s.state}>
            <svg className="sig-mark" viewBox="0 0 28 28" aria-hidden="true">
              {s.state !== "empty" && <g key={s.state}>{MARK[s.state]}</g>}
            </svg>
            <span className="sig-line" />
            <span className="sig-name">
              {s.href ? <a href={s.href}>{s.name}</a> : s.name}
              <span className="sig-state">{WORD[s.state]}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="micr" aria-label="Job id">
        <i />
        <span>{jobId ? shortHash(jobId, 8) : "0x0000…0000"}</span>
        <i />
        <span>{milestone !== undefined ? `milestone ${milestone + 1}` : "milestone"}</span>
        <i />
        <span>{attempt ? `attempt ${attempt}` : "no attempt yet"}</span>
        <i />
      </div>
      {outcome && <div className="stamp" aria-hidden="true">{outcome === "paid" ? (signers.some((s) => s.state !== "pass") ? "Paid by ruling" : "Paid") : outcome === "refunded" ? "Refunded" : "With arbiter"}</div>}
    </figure>
  );
}
