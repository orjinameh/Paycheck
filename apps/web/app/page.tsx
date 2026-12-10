import Link from "next/link";
import type { Hex } from "viem";
import { formatUsd8 } from "@paycheck/shared";
import { Check, type Signer } from "@/components/check";
import { Ledger, type Names } from "@/components/ledger";
import { Empty, Notice } from "@/components/ui";
import { recentEvents, stats } from "@/lib/actions";
import { col, type EventRow } from "@/lib/db";
import { getJob, isFinal, type JobView } from "@/lib/jobs";
import { outcomeOf, signersFor } from "@/lib/signers";
import { listVerifiers } from "@/lib/verifiers";

export const dynamic = "force-dynamic";

interface HomeData {
  problem: string | null;
  stats: any;
  events: EventRow[];
  names: Names;
  job: JobView | null;
}

/** Everything on this page is read from the chain and the indexer. If either is down, the page says so and shows the blank form. */
async function load(): Promise<HomeData> {
  const home: HomeData = { problem: null, stats: null, events: [], names: {}, job: null };
  try {
    const [s, events, latest] = await Promise.all([
      stats(),
      recentEvents(12),
      col<EventRow>("events").then((c) => c.find({ name: "AgreementCreated" }).sort({ block: -1, logIndex: -1 }).limit(1).toArray()),
    ]);
    home.stats = s;
    home.events = events;
    const verifiers = await listVerifiers().catch(() => []);
    home.names = Object.fromEntries(verifiers.map((v) => [v.vid, { kind: v.kind, family: v.family }]));
    const id = latest[0]?.agreementId;
    if (id) home.job = await getJob(id as Hex).catch(() => null);
  } catch (e: any) {
    home.problem = e?.message ?? "The database could not be reached.";
  }
  return home;
}

const BLANK: Signer[] = [
  { key: "runner", name: "Test runner", state: "empty" },
  { key: "a", name: "Reviewer", state: "empty" },
  { key: "b", name: "Reviewer", state: "empty" },
];

const STEPS: [string, string][] = [
  ["Agree on what done means", "The client writes the acceptance spec: commands that must pass, files that must exist, and plain-language requirements for reviewers to judge. Both sides sign its hash, so the target cannot move once work starts."],
  ["Fund the escrow", "The client signs a one-time transfer authorization and the money is locked in the contract, plus a 1% fee. Funding can be relayed, so nobody needs gas tokens to get started."],
  ["Submit a commit", "The developer signs a public GitHub commit. The panel looks at that exact commit, and protected files such as the tests must be identical to the agreed base."],
  ["Verifiers seal their verdicts", "The runner executes the commands in a sandbox with no network. Reviewer models read the changed code and must cite lines that really exist. Each verdict is sealed as a hash first, so nobody can copy another verifier's answer."],
  ["Verdicts open, then a veto window", "If every verifier passes, the client gets a short window to veto. After it, anyone can release the payment. A fail lets the developer fix the work and resubmit, or dispute."],
  ["Wrong answers cost money", "Each model reviewer locks 10% of the milestone behind its verdict. If the arbiter later overturns the verdict, or a secret shopper catches a rubber stamp, that lock is slashed. Verifiers that matched the outcome share the fee."],
];

const TRUST: [string, string][] = [
  ["One model cannot pay out alone", "The contract rejects a panel with two reviewers from the same model family, and a deterministic runner executes the real tests on every job. An opinion never replaces a failing test."],
  ["Reviewers cannot be talked into it", "Code is wrapped in random boundary tags and a canary token exposes a reviewer that followed instructions hidden in the code. Anything unclear escalates to the arbiter. It never becomes a pass."],
  ["Secret shoppers keep verifiers honest", "The auditor commits on-chain to work it knows is good or bad, then submits it like any other job. A reviewer that gets the known answer wrong loses everything it locked behind that verdict."],
  ["The client has the last word", "Veto a passed milestone, freeze AI verdicts, or accept early. If the developer's agent wallet changes mid-job, payment holds until it is re-checked."],
  ["Every verdict is checkable", "A report is hashed and the hash is revealed on-chain with the verdict, so it cannot be swapped afterwards. Open any report to verify its hash, its citations and the command output."],
  ["Disputes have a clock", "An arbiter has 72 hours to rule on a dispute or an escalation. If nobody rules, a unanimous pass is paid and anything else reopens for another attempt. Anyone can refund the client once a deadline passes with nothing delivered."],
];

export default async function Home() {
  const { problem, stats: s, events, names, job } = await load();
  const ms = job?.milestones.find((m) => !isFinal(m.state)) ?? job?.milestones.at(-1);
  const live = job?.agreement && ms;
  const title = job?.spec?.milestones[ms?.index ?? 0]?.title ?? job?.spec?.title;
  return (
    <>
      <section className="hero" aria-labelledby="top">
        <h1 id="top">Pay for code that passes.</h1>
        <p className="lede">
          Write down what <strong>done</strong> means as tests and checks. A test runner and AI reviewers from different model families check the developer's commit, and the escrow pays only when all of them agree.
        </p>
        <div className="row">
          <Link className="btn primary" href="/new">Create a job</Link>
          <a className="btn" href="#how">How a check clears</a>
        </div>
        <div>
          {live ? (
            <Link href={`/j/${job!.id}`} className="check-link" aria-label={`Open the job: ${title}`}>
              <Check payee={job!.agreement!.payee} amount={BigInt(ms!.amount)} memo={title} jobId={job!.id} milestone={ms!.index} attempt={ms!.attempt} signers={signersFor(job!, ms).map(({ href: _link, ...rest }) => rest)} outcome={outcomeOf(ms!.state)} />
            </Link>
          ) : (
            <Check signers={BLANK} />
          )}
          <p className="hero-caption">
            {live ? (
              <>
                The latest job on this deployment. Each signature line fills in when that verifier reveals its verdict, and the money moves only when every line is signed. <Link href={`/j/${job!.id}`}>Open the job</Link>.
              </>
            ) : (
              <>
                This is the blank form. Every verifier on a job gets its own signature line, and the line fills in when that verifier reveals its verdict. The money moves only when every line is signed. The newest job appears here.
              </>
            )}
          </p>
        </div>
        {problem && (
          <Notice tone="warn" title="Live numbers are unavailable right now">
            {problem} The pages that read straight from the chain still work.
          </Notice>
        )}
        {s && (
          <dl className="stats">
            <div>
              <dt>Jobs funded</dt>
              <dd>{s.created}</dd>
            </div>
            <div>
              <dt>Verdicts revealed</dt>
              <dd>{s.revealed}</dd>
            </div>
            <div>
              <dt>Paid out (tUSD8)</dt>
              <dd>{formatUsd8(BigInt(s.paid))}</dd>
            </div>
            <div>
              <dt>Wrong verdicts caught</dt>
              <dd>{Number(s.overturned) + Number(s.shopperFails)}</dd>
            </div>
          </dl>
        )}
      </section>

      <section id="how" className="block" aria-labelledby="how-h">
        <h2 id="how-h">How a check clears</h2>
        <ol className="clearing">
          {STEPS.map(([h, p]) => (
            <li key={h}>
              <div>
                <h3>{h}</h3>
                <p>{p}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="block" aria-labelledby="trust-h">
        <h2 id="trust-h">What stops a bad payment</h2>
        <div className="trust">
          {TRUST.map(([h, p]) => (
            <div key={h}>
              <h3>{h}</h3>
              <p>{p}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="block" aria-labelledby="live-h">
        <h2 id="live-h">Happening on-chain</h2>
        {problem ? (
          <Empty title="The activity feed is offline">The feed is read from the indexer's database, which could not be reached. Nothing on-chain is affected.</Empty>
        ) : (
          <Ledger events={events} names={names} withJob empty={<Empty title="No activity yet">Funded jobs, sealed verdicts and payments show up here as they happen. <Link href="/new">Create the first job</Link>.</Empty>} />
        )}
      </section>

      <section className="block" aria-labelledby="agents-h">
        <h2 id="agents-h">Agents can use it too</h2>
        <p>
          Every step above is also an MCP tool and a plain REST call, with the typed data to sign ready to hand over. An agent can write a spec, create the job, fund it, submit work and read the evidence without opening a browser.
        </p>
        <div className="row">
          <Link className="btn" href="/agents">Connect an agent</Link>
          <Link className="btn quiet" href="/verifiers">See the verifiers</Link>
        </div>
      </section>
    </>
  );
}
