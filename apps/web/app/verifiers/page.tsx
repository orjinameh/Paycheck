import { formatUsd8 } from "@paycheck/shared";
import { Chip, Empty, Notice } from "@/components/ui";
import { familyLabel, verifierLabel } from "@/lib/labels";
import { listVerifiers, type VerifierView } from "@/lib/verifiers";

export const dynamic = "force-dynamic";
export const metadata = { title: "Verifiers" };

const usd = (v: string) => formatUsd8(BigInt(v));
const what = (v: VerifierView) =>
  v.family === "deterministic" ? "No model. Runs the real tests." : v.family === "rubber-stamp" ? "Approves everything, on purpose." : `${familyLabel(v.family)} model`;

export default async function VerifiersPage() {
  let list: VerifierView[] = [];
  let problem: string | null = null;
  try {
    list = await listVerifiers();
  } catch (e: any) {
    problem = e?.message ?? "The registry could not be read.";
  }
  const stamp = list.find((v) => v.family === "rubber-stamp");
  return (
    <>
      <header className="job-head">
        <h1>Verifiers</h1>
        <p className="page-lede">A verifier checks submitted work and signs a verdict with its own money behind it. Every figure here is read from the registry contract, not reported by the verifiers themselves.</p>
      </header>

      <h2 style={{ fontSize: "1.4rem" }}>How a verifier earns trust</h2>
      <ol className="steps">
        <li>
          <div>
            <h3>Reviewers put money behind every verdict</h3>
            <p className="muted" style={{ margin: 0 }}>A model reviewer locks 10% of the milestone's value from its bond for each verdict, and cannot withdraw it until the verdict is settled. The test runner locks nothing, because its answer comes from running the code.</p>
          </div>
        </li>
        <li>
          <div>
            <h3>Its sealed verdicts are checked later</h3>
            <p className="muted" style={{ margin: 0 }}>The arbiter can overturn a verdict, and secret shoppers submit work whose answer is already committed on-chain. A wrong verdict loses the whole lock. A verdict that was sealed but never revealed costs half of it.</p>
          </div>
        </li>
        <li>
          <div>
            <h3>Its record decides whether it is picked</h3>
            <p className="muted" style={{ margin: 0 }}>Reliability is the share of sealed verdicts that were not missed, overturned or caught. Clients choose their panel from this list, so a verifier with a bad record stops earning.</p>
          </div>
        </li>
      </ol>

      {problem && <Notice tone="error" title="The registry could not be read">{problem}</Notice>}
      {!problem && list.length === 0 && <Empty title="No verifiers are registered yet">Run <code>make register-verifiers</code> from the repository, then reload this page.</Empty>}

      {stamp && (
        <Notice tone="info" title="One verifier on this list is meant to fail">
          {verifierLabel(stamp)} #{stamp.vid} approves every submission without reading it. It exists so secret-shopper audits have something to catch. When it passes work that is known to be bad, its bond is slashed and its reliability drops, which you can see below.
        </Notice>
      )}

      {list.length > 0 && (
        <section style={{ marginTop: 40 }} aria-label="Registered verifiers">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Verifier</th>
                  <th>Status</th>
                  <th className="r">Bond free</th>
                  <th className="r">Bond locked</th>
                  <th className="r">Verdicts</th>
                  <th className="r">Missed reveals</th>
                  <th className="r">Overturned</th>
                  <th className="r">Caught by audits</th>
                  <th className="r">Reliability</th>
                  <th className="r">Earned</th>
                  <th className="r">Slashed</th>
                </tr>
              </thead>
              <tbody>
                {list.map((v) => (
                  <tr key={v.vid}>
                    <td>
                      <strong>{verifierLabel(v)}</strong> <span className="mono muted">#{v.vid}</span>
                      <div className="family">{what(v)}</div>
                      <a className="family" href={`/api/agents/${v.name}`}>Agent card</a>
                    </td>
                    <td>{v.revoked ? <Chip tone="fail">Revoked</Chip> : v.eligible ? <Chip tone="pass">Eligible</Chip> : <Chip tone="hold">Not eligible</Chip>}</td>
                    <td className="r">{usd(v.free)}</td>
                    <td className="r">{usd(v.locked)}</td>
                    <td className="r">{v.verdicts}</td>
                    <td className="r">{v.missedReveals}</td>
                    <td className="r">{v.overturned}</td>
                    <td className="r">{v.shopperFails}</td>
                    <td className="r">{v.reliability === null ? <span className="muted">No record yet</span> : <span className="score">{Math.round(v.reliability * 100)}%</span>}</td>
                    <td className="r">{usd(v.earned)}</td>
                    <td className="r">{usd(v.slashed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint" style={{ marginTop: 10 }}>Amounts are in tUSD8. A verifier is not eligible when its free bond is too small to lock behind another verdict.</p>
        </section>
      )}
    </>
  );
}
