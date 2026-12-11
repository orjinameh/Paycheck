"use client";
import { useState } from "react";
import type { Hex } from "viem";
import { fundingTotal, fundingTypedData, formatDuration, formatUsd8, hashJson, STATE, STATE_LABEL, termsFromJson, termsTypedData, explorerAddress } from "@paycheck/shared";
import type { JobView as Job, MilestoneView } from "@/lib/jobs";
import { nextStep } from "@/lib/next";
import { signersFor } from "@/lib/signers";
import { verifierLabel } from "@/lib/labels";
import { MilestoneActions } from "./actions";
import { Check } from "./check";
import { useChainNow, useConfig, useJob } from "./hooks";
import { Ledger } from "./ledger";
import { Addr, Chip, CopyButton, Duration, Empty, Notice, Usd } from "./ui";
import { useWallet } from "./wallet";
import { readJson } from "@/lib/read-json";

const tone = (s: number) => (s === STATE.Paid ? "pass" : s === STATE.Passed ? "pass" : s === STATE.Failed ? "fail" : s === STATE.Refunded || s === STATE.Review ? "hold" : s === STATE.Submitted ? "live" : "plain");

export function JobView({ id, initial }: { id: string; initial: Job | null }) {
  const { job, error, refresh } = useJob(id, initial);
  const now = useChainNow(job?.now);

  if (!job) return error ? <Notice tone="error" title="This job could not be loaded">{error}</Notice> : <p className="muted" role="status">Loading the job from the chain…</p>;
  if (!job.onChain && !job.draft)
    return (
      <Empty title="No job with this id">
        Either the link is wrong, or the job was never saved. Start a new one from <a href="/new">New job</a>.
      </Empty>
    );

  const names = Object.fromEntries(Object.entries(job.verifiers).map(([k, v]) => [Number(k), { kind: v.kind, family: v.family }]));
  const terms = job.draft?.terms;
  const title = job.spec?.title ?? "Untitled job";

  return (
    <>
      <header className="job-head">
        <div className="row">
          <Chip tone={job.onChain ? "live" : "hold"}>{job.onChain ? "Funded and live" : "Waiting for signatures"}</Chip>
          {job.agreement?.aiFrozen && <Chip tone="hold">AI verdicts frozen</Chip>}
        </div>
        <h1>{title}</h1>
        <Parties job={job} />
      </header>

      {job.offline.database && <Notice tone="warn" title="The database is unreachable">Chain state below is live. The spec text, history and reports will be missing until it is back.</Notice>}
      {job.onChain && job.offline.indexer && !job.offline.database && (
        <Notice tone="warn" title="The verification worker has not reported in for two minutes">
          Nothing is lost: deadlines are enforced by the contract. Verification and payouts may be late until the worker is running.
        </Notice>
      )}
      {error && <Notice tone="warn" title="Refresh failed">{error} Showing the last good copy.</Notice>}

      <div className="job-cols">
        <div>
          {!job.onChain && terms && <DraftPanel job={job} refresh={refresh} now={now} />}
          {job.milestones.map((ms) => (
            <MilestoneBlock key={ms.index} job={job} ms={ms} now={now} refresh={refresh} />
          ))}
          {!job.onChain && terms && <DraftMilestones job={job} />}
        </div>
        <aside className="job-side">
          <h2 style={{ fontSize: "1.3rem", marginBottom: 12 }}>What happened</h2>
          <Ledger events={job.events} names={names} empty={<Empty title="Nothing on-chain yet">Events show up here once the job is funded.</Empty>} />
          <Fingerprints job={job} />
        </aside>
      </div>
    </>
  );
}

function Parties({ job }: { job: Job }) {
  const w = useWallet();
  const t = job.agreement ?? job.draft?.terms;
  if (!t) return null;
  const me = w.address?.toLowerCase();
  const p = (label: string, a: string) => (
    <div>
      <dt>{label}</dt>
      <dd>
        <Addr a={a} you={me === a.toLowerCase()} />
      </dd>
    </div>
  );
  return (
    <dl className="parties">
      {p("Client", t.client)}
      {p("Developer", t.developer)}
      {t.payee.toLowerCase() !== t.developer.toLowerCase() && p("Payee", t.payee)}
      {p("Arbiter", t.arbiter)}
    </dl>
  );
}

function MilestoneBlock({ job, ms, now, refresh }: { job: Job; ms: MilestoneView; now: number; refresh: () => Promise<void> }) {
  const spec = job.spec?.milestones[ms.index];
  const a = job.agreement!;
  const next = nextStep(ms, now);
  const outcome = ms.state === STATE.Paid ? "paid" : ms.state === STATE.Refunded ? "refunded" : ms.state === STATE.Review ? "review" : null;
  const repo = job.spec?.repo.url;
  return (
    <section className="milestone" aria-labelledby={`ms-${ms.index}`}>
      <div className="ms-head">
        <h2 id={`ms-${ms.index}`}>{job.milestones.length > 1 ? `${ms.index + 1}. ` : ""}{spec?.title ?? `Milestone ${ms.index + 1}`}</h2>
        <Chip tone={tone(ms.state) as any}>{STATE_LABEL[ms.state]}</Chip>
        <span className="muted">
          due {new Date(ms.deadline * 1000).toLocaleString()}
          {ms.state === STATE.Open && now < ms.deadline ? <> (in <Duration seconds={ms.deadline - now} />)</> : null}
        </span>
      </div>

      <Check payee={a.payee} amount={BigInt(ms.amount)} memo={spec?.title} jobId={job.id} milestone={ms.index} attempt={ms.attempt} signers={signersFor(job, ms)} outcome={outcome} />

      <p className="next-step" role="status">{next.text}</p>
      {ms.attempt > 0 && repo && (
        <p className="muted" style={{ margin: "0 0 6px" }}>
          Attempt {ms.attempt}: <a className="mono" href={`${repo.replace(/\.git$/, "")}/commit/${ms.commit.slice(2)}`} target="_blank" rel="noreferrer">{ms.commit.slice(2, 9)}</a>
          {ms.state === STATE.Passed && now <= ms.vetoUntil && (
            <>
              {" "}
              Veto window closes in <Duration seconds={ms.vetoUntil - now} />.
            </>
          )}
        </p>
      )}
      <p className="muted" style={{ margin: 0 }}>
        <Usd v={ms.amount} /> tUSD8 to the developer plus <Usd v={ms.fee} /> fee, already in escrow.
      </p>

      <MilestoneActions job={job} ms={ms} now={now} refresh={refresh} />

      {spec && <Requirements ms={spec} />}
    </section>
  );
}

function Requirements({ ms }: { ms: NonNullable<Job["spec"]>["milestones"][number] }) {
  return (
    <details open>
      <summary>What done means ({ms.requirements.length} requirement{ms.requirements.length === 1 ? "" : "s"})</summary>
      <ul className="reqs">
        {ms.requirements.map((r) => (
          <li key={r.id}>
            <span className="kind">{r.check.type === "command" ? "Run" : r.check.type === "file" ? "File" : "Review"}</span>
            <span>
              {r.text}
              {r.check.type === "command" && <code>$ {r.check.run}{r.check.expectExit ? `  (expects exit ${r.check.expectExit})` : ""}</code>}
              {r.check.type === "file" && <code>{r.check.path}{r.check.pattern ? `  matches /${r.check.pattern}/` : ""}</code>}
              {r.check.type === "review" && r.check.rubric && <code>{r.check.rubric}</code>}
            </span>
          </li>
        ))}
        <li>
          <span className="kind">Always</span>
          <span>No hard-coded answers, special-cased tests or changes to protected files. Every model reviewer judges this on every milestone.</span>
        </li>
      </ul>
    </details>
  );
}

function Fingerprints({ job }: { job: Job }) {
  const cfg = useConfig();
  const specHash = job.agreement?.specHash ?? job.draft?.terms.specHash;
  return (
    <details style={{ marginTop: 28 }}>
      <summary>Check it yourself</summary>
      <dl className="kv">
        <dt>Job id</dt>
        <dd className="mono">{job.id}</dd>
        <dt>Spec hash</dt>
        <dd className="mono">{specHash}</dd>
        {cfg && (
          <>
            <dt>Escrow</dt>
            <dd>
              <a className="mono" href={explorerAddress(cfg.escrow)} target="_blank" rel="noreferrer">{cfg.escrow}</a>
            </dd>
          </>
        )}
      </dl>
      <p className="hint">
        The job id is the EIP-712 hash of the signed terms, and the spec hash is the keccak256 of the spec's canonical JSON, so neither side can change what "done" means after signing. Evidence reports are hashed the same way before their verdict is sealed.
      </p>
    </details>
  );
}

/** Before the job is on-chain: both people sign, in either order, and the relayer creates it. */
function DraftPanel({ job, refresh, now }: { job: Job; refresh: () => Promise<void>; now: number }) {
  const w = useWallet();
  const cfg = useConfig();
  const t = job.draft!.terms;
  const terms = termsFromJson(t);
  const me = w.address?.toLowerCase();
  const isDev = me === t.developer.toLowerCase();
  const isClient = me === t.client.toLowerCase();
  const total = fundingTotal(terms.amounts);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function act(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setErr(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  const post = async (path: string, payload: unknown) => {
    const res = await fetch(`/api/jobs/${job.id}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const out = await readJson(res);
    if (!res.ok) throw new Error(out.error ?? "The server rejected that.");
    return out;
  };

  const signTerms = () =>
    act("sign", async () => {
      const signature = await w.signTypedData(termsTypedData(terms, cfg!.escrow));
      await post("terms-signature", { signature });
    });
  const fund = () =>
    act("fund", async () => {
      const validBefore = BigInt(Math.floor(now) + 3600);
      const signature = await w.signTypedData(fundingTypedData(cfg!.token, { from: terms.client, to: cfg!.escrow, value: total, validAfter: 0n, validBefore, nonce: job.id as Hex }));
      await post("funding", { signature, validBefore: validBefore.toString() });
    });

  return (
    <section style={{ marginBottom: 48 }}>
      <Check payee={t.payee} amount={terms.amounts.reduce((s, x) => s + x, 0n)} memo={job.spec?.title} jobId={job.id} signers={signersFor(job, undefined)} />
      <h2 style={{ marginTop: 36 }}>Two signatures start this job</h2>
      <p className="muted">Nothing is on-chain yet. Share this page with the other person; they can sign in any order.</p>
      <div className="row" style={{ marginBottom: 6 }}>
        <CopyButton text={typeof window !== "undefined" ? window.location.href : ""} label="Copy link to this job" />
      </div>
      <ol className="steps">
        <li>
          <div>
            <h3>The developer signs the terms {job.draft!.devSigned && <Chip tone="pass">Signed</Chip>}</h3>
            <p className="muted">Signing commits the developer to this exact spec, payment, panel and deadlines. It costs no gas.</p>
            {!job.draft!.devSigned && (
              <button className="btn primary" disabled={!cfg || !isDev || busy !== null} onClick={signTerms}>
                {busy === "sign" ? "Waiting for the wallet…" : "Sign as the developer"}
              </button>
            )}
            {!job.draft!.devSigned && !isDev && <p className="hint">{w.address ? "Connect the developer wallet" : "Connect a wallet"} ({t.developer.slice(0, 8)}…) to sign.</p>}
          </div>
        </li>
        <li>
          <div>
            <h3>The client funds {formatUsd8(total)} tUSD8</h3>
            <p className="muted">
              That is {formatUsd8(terms.amounts.reduce((s, x) => s + x, 0n))} for the work plus a 1% fee. You sign one authorization and PayCheck sends it, so you pay no gas. The authorization only works for this exact job.
            </p>
            <button className="btn primary" disabled={!cfg || !isClient || !job.draft!.devSigned || busy !== null} onClick={fund}>
              {busy === "fund" ? "Creating the job…" : "Sign and fund"}
            </button>
            {!job.draft!.devSigned && <p className="hint">Waiting for the developer's signature.</p>}
            {job.draft!.devSigned && !isClient && <p className="hint">{w.address ? "Connect the client wallet" : "Connect a wallet"} ({t.client.slice(0, 8)}…) to fund.</p>}
          </div>
        </li>
      </ol>
      {err && <Notice tone="error" title="That did not go through">{err}</Notice>}
    </section>
  );
}

function DraftMilestones({ job }: { job: Job }) {
  const t = job.draft!.terms;
  return (
    <section>
      <h2 style={{ marginBottom: 12 }}>The terms</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Milestone</th><th className="r">Pays</th><th>Due</th></tr>
          </thead>
          <tbody>
            {t.amounts.map((amount, i) => (
              <tr key={i}>
                <td>{job.spec?.milestones[i]?.title ?? `Milestone ${i + 1}`}</td>
                <td className="r"><Usd v={amount} /> tUSD8</td>
                <td>{new Date(Number(t.deadlines[i]) * 1000).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="kv">
        <dt>Panel</dt>
        <dd>{t.verifierIds.map((v) => (job.verifiers[Number(v)] ? verifierLabel(job.verifiers[Number(v)]) : `Verifier #${v}`)).join(", ")}</dd>
        <dt>Veto window</dt>
        <dd>at least {formatDuration(Number(t.vetoBase))}, longer for bigger amounts</dd>
        <dt>Verifiers seal and reveal within</dt>
        <dd>{formatDuration(Number(t.commitWindow))} and {formatDuration(Number(t.revealWindow))}</dd>
      </dl>
      {job.spec && job.spec.milestones.map((m, i) => <Requirements key={i} ms={m} />)}
    </section>
  );
}
