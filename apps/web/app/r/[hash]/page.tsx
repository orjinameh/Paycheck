import { explorerTx, formatDuration, shortHash } from "@paycheck/shared";
import type { CheckResult, EvidenceReport, RequirementFinding } from "@paycheck/shared";
import { Chip, CopyButton, Empty, Notice } from "@/components/ui";
import { getReport } from "@/lib/actions";
import { verifierLabel } from "@/lib/labels";

export const dynamic = "force-dynamic";
export const metadata = { title: "Evidence report" };

const repoUrl = (r: string) => (/^https?:\/\//.test(r) ? r.replace(/\/$/, "") : `https://github.com/${r}`);
const tone = (v: string): "pass" | "fail" | "hold" => (v === "pass" || v === "met" ? "pass" : v === "fail" || v === "unmet" ? "fail" : "hold");
const VERDICT_WORD: Record<string, string> = { pass: "Pass", fail: "Fail", escalate: "Escalate to the arbiter" };

export default async function ReportPage({ params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  let data: any = null;
  let problem: { status: number; message: string } | null = null;
  try {
    data = await getReport(hash);
  } catch (e: any) {
    problem = { status: Number(e?.status) || 500, message: e?.message ?? "The report could not be loaded." };
  }
  if (problem)
    return problem.status === 404 || problem.status === 400 ? (
      <Empty title="No published report here">{problem.message}</Empty>
    ) : (
      <Notice tone="error" title="The report could not be loaded">{problem.message}</Notice>
    );

  const r = data.report as EvidenceReport;
  const base = repoUrl(r.subject.repo);
  const chain = data.revealedOnChain as { tx: string; block: number; time: number; verdict: number; verifierId: number; attempt: number } | null;
  const who = verifierLabel({ kind: r.verifier.kind === "runner" ? 1 : 2, family: r.verifier.family });
  const checks: CheckResult[] = r.checks ?? [];
  const findings: RequirementFinding[] = r.findings ?? [];

  return (
    <>
      <header className="job-head">
        <h1>Evidence from the {who.toLowerCase()}</h1>
        <p className="meta-row">
          <span>Attempt <b>{r.attempt}</b> of milestone <b>{r.milestone + 1}</b></span>
          <span>Job <a className="mono" href={`/j/${r.agreementId}`}>{shortHash(r.agreementId, 6)}</a></span>
          <span>Written <b suppressHydrationWarning>{new Date(r.createdAt).toLocaleString()}</b></span>
        </p>
        <div className="verdict-line">
          <Chip tone={tone(r.verdict)}>{VERDICT_WORD[r.verdict] ?? r.verdict}</Chip>
          <p>{r.summary}</p>
        </div>
      </header>

      <div className="proof" data-ok={String(data.hashMatches && Boolean(chain))} role="status">
        <p>
          <strong>{data.hashMatches ? "This is the report the verifier sealed." : "This report does not match its hash."}</strong>{" "}
          {data.hashMatches
            ? "Its canonical JSON hashes to the value below, which is the value the verifier committed to before anyone could see another verdict."
            : "The stored text does not hash to the value on-chain. Do not rely on it."}
        </p>
        <p className="mono" style={{ overflowWrap: "anywhere" }}>{data.hash}</p>
        <p>
          {chain ? (
            <>
              Revealed on-chain in block {chain.block}, <a href={explorerTx(chain.tx)} target="_blank" rel="noreferrer">transaction {shortHash(chain.tx, 5)}</a>.
            </>
          ) : (
            "The reveal transaction has not been indexed yet. The hash check above still holds."
          )}
        </p>
        <details>
          <summary>Check it yourself</summary>
          <p style={{ marginTop: 10 }}>Take the canonical JSON below, hash it with keccak-256 and compare it with the hash above. The report stored here was hashed as RFC 8785 canonical JSON.</p>
          <div className="row"><CopyButton text={data.canonical} label="Copy canonical JSON" /></div>
          <pre><code>{data.canonical}</code></pre>
        </details>
      </div>

      <section className="block" style={{ marginBlock: "44px" }} aria-labelledby="subject-h">
        <h2 id="subject-h" style={{ marginBottom: 12 }}>What was checked</h2>
        <dl className="kv">
          <dt>Verifier</dt>
          <dd>{who}{r.verifier.model ? `, model ${r.verifier.model}` : ", no model involved"}{r.verifier.stance && r.verifier.kind === "reviewer" ? `, stance ${r.verifier.stance}` : ""}</dd>
          <dt>Commit</dt>
          <dd><a className="mono" href={`${base}/commit/${r.subject.commit}`} target="_blank" rel="noreferrer">{r.subject.commit}</a></dd>
          <dt>Base commit</dt>
          <dd><a className="mono" href={`${base}/commit/${r.subject.baseCommit}`} target="_blank" rel="noreferrer">{r.subject.baseCommit}</a></dd>
          <dt>Spec hash</dt>
          <dd className="mono">{r.subject.specHash}</dd>
          <dt>Delivery hash</dt>
          <dd className="mono">{r.subject.deliveryHash}</dd>
          {r.run?.url && (<><dt>Run</dt><dd><a href={r.run.url} target="_blank" rel="noreferrer">The sandboxed run on GitHub Actions</a>{r.run.image ? `, image ${r.run.image}` : ""}</dd></>)}
        </dl>
      </section>

      {checks.length > 0 && (
        <section className="block" style={{ marginBlock: "44px" }} aria-labelledby="checks-h">
          <h2 id="checks-h" style={{ marginBottom: 12 }}>Commands and files</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Check</th><th>Result</th><th>What happened</th><th className="r">Time</th></tr>
              </thead>
              <tbody>
                {checks.map((c) => (
                  <tr key={c.id}>
                    <td><span className="mono">{c.id}</span> <span className="tag">{c.type}</span></td>
                    <td><Chip tone={c.status === "pass" ? "pass" : "fail"}>{c.status === "pass" ? "Passed" : c.status === "fail" ? "Failed" : "Errored"}</Chip></td>
                    <td>
                      {c.detail}
                      {typeof c.exitCode === "number" ? <span className="muted"> (exit code {c.exitCode})</span> : null}
                      {c.outputTail ? (
                        <details>
                          <summary>Last lines of output</summary>
                          <pre><code>{c.outputTail}</code></pre>
                        </details>
                      ) : null}
                    </td>
                    <td className="r">{typeof c.durationMs === "number" ? formatDuration(Math.max(1, Math.round(c.durationMs / 1000))) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {findings.length > 0 && (
        <section className="block" style={{ marginBlock: "44px" }} aria-labelledby="req-h">
          <h2 id="req-h" style={{ marginBottom: 6 }}>Requirements the reviewer judged</h2>
          <p className="muted">A requirement counts as met only if the reviewer cites lines that exist in the delivered commit. The citations below link to those lines.</p>
          {findings.map((f) => (
            <div key={f.id} className="finding">
              <div className="row">
                <Chip tone={tone(f.status)}>{f.status === "met" ? "Met" : f.status === "unmet" ? "Not met" : "Unclear"}</Chip>
                <strong className="mono">{f.id}</strong>
              </div>
              <p style={{ margin: "8px 0 0" }}>{f.reason}</p>
              {f.citations.map((c, i) => (
                <div key={i}>
                  <a className="mono" href={`${base}/blob/${r.subject.commit}/${c.path}#L${c.startLine}-L${c.endLine}`} target="_blank" rel="noreferrer">
                    {c.path}:{c.startLine === c.endLine ? c.startLine : `${c.startLine}-${c.endLine}`}
                  </a>
                  <blockquote>{c.quote}</blockquote>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      {r.guard && (
        <section className="block" style={{ marginBlock: "44px" }} aria-labelledby="guard-h">
          <h2 id="guard-h" style={{ marginBottom: 6 }}>Was the reviewer manipulated?</h2>
          <p className="muted">Code under review is untrusted text. These are the safeguards that ran around the model.</p>
          <dl className="kv">
            <dt>Instructions hidden in the code</dt>
            <dd>{r.guard.injectionSignals.length ? <>Found {r.guard.injectionSignals.length}: <span className="mono">{r.guard.injectionSignals.join(", ")}</span></> : "None found"}</dd>
            <dt>Canary token leaked</dt>
            <dd>{r.guard.canaryLeaked ? <strong style={{ color: "var(--fail)" }}>Yes, the model repeated text it was told to protect</strong> : "No"}</dd>
            <dt>Citations that did not check out</dt>
            <dd>{r.guard.citationFailures.length ? <ul className="guard-list">{r.guard.citationFailures.map((x, i) => <li key={i}>{x}</li>)}</ul> : "None"}</dd>
            <dt>Format retries</dt>
            <dd>{r.guard.schemaRetries}</dd>
            <dt>Forced escalation</dt>
            <dd>{r.guard.forcedEscalation ?? "No"}</dd>
          </dl>
        </section>
      )}
    </>
  );
}
