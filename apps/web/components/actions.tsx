"use client";
import { useState, type ReactNode } from "react";
import type { Hex } from "viem";
import { commitToBytes20, escrowAbi, hashJson, parseGithubRepo, submissionTypedData, DELIVERY_SCHEMA, RULING, STATE, type DeliveryManifest } from "@paycheck/shared";
import type { JobView, MilestoneView } from "@/lib/jobs";
import { useConfig } from "./hooks";
import { TxLink } from "./ui";
import { useWallet } from "./wallet";
import { readJson } from "@/lib/read-json";

const DISPUTE_WINDOW = 3 * 86_400;

function useRunner(refresh: () => Promise<void>) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string; tx?: string } | null>(null);
  const run = async (label: string, fn: () => Promise<{ tx?: string } | Hex | void>) => {
    setBusy(label);
    setMsg(null);
    try {
      const out = await fn();
      const tx = typeof out === "string" ? out : out && typeof out === "object" ? out.tx : undefined;
      setMsg({ tone: "ok", text: `${label}: done.`, tx });
      await refresh();
      setTimeout(refresh, 2500);
    } catch (e) {
      setMsg({ tone: "error", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  return { busy, msg, run };
}

function Row({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="action">
      <p>{text}</p>
      {children}
    </div>
  );
}

/** What this milestone lets each person do right now. Buttons for other roles stay visible but disabled, so the rules are readable. */
export function MilestoneActions({ job, ms, now, refresh }: { job: JobView; ms: MilestoneView; now: number; refresh: () => Promise<void> }) {
  const w = useWallet();
  const cfg = useConfig();
  const { busy, msg, run } = useRunner(refresh);
  const a = job.agreement!;
  const me = w.address?.toLowerCase();
  const isClient = me === a.client.toLowerCase();
  const isArbiter = me === a.arbiter.toLowerCase();
  const id = job.id as Hex;
  const send = (label: string, fn: string, extra: unknown[] = []) =>
    run(label, () => w.write({ address: cfg!.escrow, abi: escrowAbi, functionName: fn, args: [id, BigInt(ms.index), ...extra] }));
  const btn = (label: string, fn: string, ok: boolean, why: string, tone = "", extra: unknown[] = []) => (
    <button className={`btn small ${tone}`} disabled={!cfg || !w.address || !ok || busy !== null} title={!w.address ? "Connect your wallet first" : ok ? undefined : why} onClick={() => send(label, fn, extra)}>
      {busy === label ? "Waiting for the wallet…" : label}
    </button>
  );

  const rows: ReactNode[] = [];
  const s = ms.state;
  const afterFailWindow = now > Math.max(ms.failedAt + DISPUTE_WINDOW, ms.deadline);

  if (s === STATE.Open || s === STATE.Failed) {
    if (now <= ms.deadline && ms.attempt < 5) rows.push(<SubmitWork key="submit" job={job} ms={ms} refresh={refresh} />);
    if (s === STATE.Failed) {
      rows.push(
        <Row key="dispute" text={`Dispute the failure. A human arbiter reviews it. Open until ${new Date((ms.failedAt + DISPUTE_WINDOW) * 1000).toLocaleString()}.`}>
          {btn("Dispute", "dispute", me === a.developer.toLowerCase() && !ms.disputed && now <= ms.failedAt + DISPUTE_WINDOW, "Only the developer can dispute, within 3 days of a failure.")}
        </Row>,
      );
      rows.push(
        <Row key="accept" text="Accept the work anyway and pay for it (the client only).">
          {btn("Accept and pay", "accept", isClient, "Only the client can accept.")}
        </Row>,
      );
    }
    if ((s === STATE.Open && now > ms.deadline) || (s === STATE.Failed && afterFailWindow))
      rows.push(
        <Row key="reclaim" text="The deadline has passed. The money goes back to the client.">
          {btn("Reclaim funds", "reclaim", true, "")}
        </Row>,
      );
  }
  if (s === STATE.Submitted && now > ms.revealDeadline)
    rows.push(
      <Row key="finalize" text="The reveal window is over. Anyone can close this attempt; verifiers that did not reveal lose part of their lock.">
        {btn("Finalize verdicts", "finalizeAttempt", true, "")}
      </Row>,
    );
  if (s === STATE.Submitted || s === STATE.Passed)
    rows.push(
      <Row key="accept2" text="Accept the work now and pay without waiting for the rest (the client only).">
        {btn("Accept and pay", "accept", isClient, "Only the client can accept.")}
      </Row>,
    );
  if (s === STATE.Passed) {
    rows.push(
      <Row key="veto" text="Veto the payment. A human arbiter then decides, and verifiers that voted pass can be slashed if the arbiter agrees with you.">
        {btn("Veto", "veto", isClient && now <= ms.vetoUntil, "Only the client can veto, while the window is open.", "danger")}
      </Row>,
    );
    if (now > ms.vetoUntil)
      rows.push(
        <Row key="release" text="The veto window is over. Anyone can release the payment to the developer.">
          {btn("Release payment", "release", true, "")}
        </Row>,
      );
  }
  if (s === STATE.Review) {
    rows.push(
      <Row key="rule" text="The arbiter rules. Pay sends the money to the developer, Refund returns it to the client, Reopen lets the developer try again.">
        <span className="row">
          {btn("Pay developer", "rule", isArbiter, "Only the arbiter can rule.", "", [RULING.Pay])}
          {btn("Refund client", "rule", isArbiter, "Only the arbiter can rule.", "", [RULING.Refund])}
          {btn("Reopen", "rule", isArbiter, "Only the arbiter can rule.", "", [RULING.Reopen])}
        </span>
      </Row>,
    );
    if (now > ms.reviewUntil)
      rows.push(
        <Row key="timeout" text="The arbiter did not rule in time. Anyone can settle: the last unanimous pass is paid, otherwise the milestone reopens.">
          {btn("Settle timeout", "settleTimeout", true, "")}
        </Row>,
      );
  }
  if ((s === STATE.Open || s === STATE.Submitted || s === STATE.Passed) && !a.aiFrozen)
    rows.push(
      <Row key="freeze" text="Do not trust the automated panel for this job? Freeze AI verdicts: a human arbiter decides everything from here on (the client only).">
        <button
          className="btn small"
          disabled={!cfg || !isClient || busy !== null}
          title={isClient ? undefined : "Only the client can freeze AI verdicts."}
          onClick={() => run("Freeze AI verdicts", () => w.write({ address: cfg!.escrow, abi: escrowAbi, functionName: "freezeAI", args: [id] }))}
        >
          {busy === "Freeze AI verdicts" ? "Waiting for the wallet…" : "Freeze AI verdicts"}
        </button>
      </Row>,
    );

  if (!rows.length) return null;
  return (
    <div className="actions">
      {rows}
      {msg && (
        <p role={msg.tone === "error" ? "alert" : "status"} style={{ color: msg.tone === "error" ? "var(--fail)" : "var(--pass)", margin: 0 }}>
          {msg.text} {msg.tx && <TxLink hash={msg.tx} />}
        </p>
      )}
    </div>
  );
}

/** Developer: pick a commit, sign it, and let the relayer send it, so no gas is needed. */
function SubmitWork({ job, ms, refresh }: { job: JobView; ms: MilestoneView; refresh: () => Promise<void> }) {
  const w = useWallet();
  const cfg = useConfig();
  const a = job.agreement!;
  const [repo, setRepo] = useState(job.spec?.repo.url ?? "");
  const [commit, setCommit] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<{ busy?: boolean; error?: string; ok?: string }>({});
  const isDev = w.address?.toLowerCase() === a.developer.toLowerCase();
  const attempt = ms.attempt + 1;
  const valid = /^[0-9a-f]{40}$/.test(commit) && Boolean(parseGithubRepo(repo));

  async function latest() {
    const gh = parseGithubRepo(repo);
    if (!gh) return setState({ error: "Enter a GitHub repository URL first." });
    try {
      const r = await fetch(`https://api.github.com/repos/${gh.owner}/${gh.repo}/commits/HEAD`);
      if (!r.ok) throw new Error(r.status === 404 ? "GitHub cannot find that repository. It must be public." : `GitHub returned ${r.status}.`);
      setCommit((await r.json()).sha);
      setState({});
    } catch (e) {
      setState({ error: (e as Error).message });
    }
  }

  async function submit() {
    setState({ busy: true });
    try {
      const delivery: DeliveryManifest = { schema: DELIVERY_SCHEMA, repo: repo.trim().replace(/\/$/, "").replace(/\.git$/, ""), commit, ...(note.trim() ? { note: note.trim() } : {}) };
      const typed = submissionTypedData(cfg!.escrow, { agreementId: job.id as Hex, milestone: BigInt(ms.index), attempt: BigInt(attempt), commit: commitToBytes20(commit), deliveryHash: hashJson(delivery) });
      const signature = await w.signTypedData(typed);
      const res = await fetch(`/api/jobs/${job.id}/submission`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ milestone: ms.index, delivery, signature }) });
      const out = await readJson(res);
      if (!res.ok) throw new Error(out.error ?? "The submission was rejected.");
      setState({ ok: `Submitted attempt ${attempt}. The verifiers have started.` });
      await refresh();
    } catch (e) {
      setState({ error: (e as Error).message });
    }
  }

  return (
    <div className="action" style={{ display: "block" }}>
      <h3 style={{ marginBottom: 6 }}>{ms.attempt ? "Submit a fix" : "Submit your work"}</h3>
      <p className="muted">
        Pick the exact commit. You sign it with your wallet and PayCheck sends it, so you pay no gas. This is attempt {attempt} of 5.
      </p>
      <div className="grid2">
        <div className="field">
          <label htmlFor={`repo-${ms.index}`}>Public GitHub repository</label>
          <input id={`repo-${ms.index}`} value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="https://github.com/you/project" />
        </div>
        <div className="field">
          <label htmlFor={`commit-${ms.index}`}>Commit SHA</label>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <input id={`commit-${ms.index}`} className="mono" value={commit} onChange={(e) => setCommit(e.target.value.trim().toLowerCase())} placeholder="40 characters" />
            <button type="button" className="btn small" onClick={latest}>
              Use latest
            </button>
          </div>
        </div>
      </div>
      <div className="field">
        <label htmlFor={`note-${ms.index}`}>Note for the verifiers (optional)</label>
        <input id={`note-${ms.index}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
      </div>
      <div className="row">
        <button className="btn primary" disabled={!valid || !isDev || state.busy || !cfg || !job.agreement} onClick={submit}>
          {state.busy ? "Waiting for the wallet…" : "Sign and submit"}
        </button>
        {!w.address && <span className="hint">Connect the developer wallet to submit.</span>}
        {w.address && !isDev && <span className="hint">Connect the developer wallet ({a.developer.slice(0, 8)}…) to submit.</span>}
      </div>
      {state.error && <p role="alert" style={{ color: "var(--fail)", marginTop: 10 }}>{state.error}</p>}
      {state.ok && <p role="status" style={{ color: "var(--pass)", marginTop: 10 }}>{state.ok}</p>}
    </div>
  );
}
