# PayCheck

**Pay for code that passes.**

A client escrows tUSD8 against an executable acceptance spec. A developer submits a commit. A panel of verifiers, a test runner and AI reviewers from different model families, checks it, and the escrow pays only when every one of them agrees. Reviewers put their own money behind each verdict, and secret-shopper audits catch the ones that rubber-stamp.

Built for the QDay **Aevum Builder Challenge #1**, running on the Aevum testnet (chain 44005). Test money only. Not audited.

| | |
| --- | --- |
| Live app | https://paycheck-swart.vercel.app |
| Demo video | https://youtu.be/xEF_PCtxoGA |
| Contracts | [`PayCheckEscrow`](https://explorer-test.qday.info/address/0xe913c303446050a1c4a5730db5f34d7fdf34ebfb), [`VerifierRegistry`](https://explorer-test.qday.info/address/0x64093593c16aebbcbf195208ca1c3478dd8e091f), [`AgentIdentityRegistry`](https://explorer-test.qday.info/address/0xf8d0c17410e56d13036087b968819afa3de4b748) on the Aevum testnet, listed in [`deployments/aevum.json`](deployments/aevum.json) |
| On-chain proof | [`docs/PROOF.md`](docs/PROOF.md): every funding, verdict, ruling, payout and refund, built from the chain with one explorer link per row |
| Judges | [`docs/JUDGING.md`](docs/JUDGING.md) maps every rubric line to the code that earns it |

## For judges: two minutes

1. Open the live app and read the check on the front page: one signature line per verifier, filled in from real on-chain reveals.
2. Open [`docs/PROOF.md`](docs/PROOF.md). It lists the jobs that actually ran on the testnet. In the job that submitted the `hardcoded` commit, the deterministic runner **passed** it because the tests pass, a model reviewer **failed** it because the answers are hardcoded, another escalated, and the contract refused to pay on a split panel. An arbiter then ruled.
3. Open any "Read the report" link. The page recomputes the report's hash and compares it with the hash the verifier revealed on-chain, so a report cannot be swapped afterwards.
4. [`docs/JUDGING.md`](docs/JUDGING.md) maps each rubric line to the code that earns it, and [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md) says plainly what is not done.

The demo repository the panel judges is [`orjinameh/paycheck-demo-app`](https://github.com/orjinameh/paycheck-demo-app). It holds four fixed commits: a failing start, a real solution, a hardcoded fake that passes the tests, and a tamper attempt.

## Live results on the testnet

Both sides of the secret-shopper audit ran on the live deployment with the demo repo's fixed commits:

| Planted job | Panel | Outcome |
| --- | --- | --- |
| `hardcoded` commit, planted as bad | Runner passed it (the tests pass). DeepSeek and Moonshot reviewers failed it. The rubber-stamp reviewer passed it. | The panel was not unanimous, so nothing was paid. The auditor revealed "bad", burned the rubber-stamp reviewer's 0.005 tUSD8 lock, refunded the client and shared the fee between the two verifiers that were right. |
| `solution` commit, planted as good | Every verifier passed it. | Unanimous pass, then paid to the developer. No one was slashed. |

Every row, with its transaction link, is in [`docs/PROOF.md`](docs/PROOF.md). Real MCP calls against the live endpoint are in [`docs/MCP_PROOF.md`](docs/MCP_PROOF.md).

## The problem

Paying a stranger for code runs on trust. AI agents can now read a commit and say whether it meets the requirements, so automatic payment is tempting. But one model is easy to fool, easy to flatter, and wrong in ways nobody sees. Letting agents release real money safely takes more than a prompt.

## How a payment clears

1. **Agree on done.** The client writes an acceptance spec: commands that must pass, files that must exist, and requirements a reviewer must judge. Its hash is part of the terms both sides sign, so the target cannot move after work starts.
2. **Fund the escrow.** The client signs an EIP-3009 authorization whose nonce is the job id. Funds are bound to those exact terms, and funding can be relayed so nobody needs gas tokens to start.
3. **Submit a commit.** The developer signs a public GitHub commit. The panel judges that exact commit, and protected files such as the tests must be identical to the agreed base.
4. **Verifiers seal, then reveal.** A sandboxed runner executes the commands with no network. Reviewer models read the changed code and must cite lines that really exist. Each verdict is committed as a hash first, so nobody can copy another verifier's answer.
5. **Unanimous pass, then a veto window.** The client can veto during the window. After it, anyone can release the payment. Anything short of unanimity goes back to the developer to fix, or to a human arbiter.
6. **Wrong answers cost money.** A model reviewer locks 10% of the milestone behind every verdict. An arbiter who overturns a verdict, or a secret-shopper audit that catches a rubber stamp, slashes that lock. Verifiers that matched the outcome share the 1% fee.

## What is different

- **A contract with tests.** The acceptance spec is executable and hashed into the signed terms. Requirements are commands, file checks and reviewer rubrics, not a paragraph of hope.
- **A panel that cannot be one model.** The contract rejects a panel with two reviewers from the same declared model family, and a deterministic runner sits on every panel, so a model's opinion never replaces a failing test.
- **Verifiers are audited.** The auditor commits on-chain to planted jobs with known answers, submits them like any other job, and burns the lock of any reviewer that gets one wrong. The demo roster includes a reviewer that approves everything, on purpose, so you can watch it get caught.
- **Evidence you can check.** Every verdict has a public report. Its hash is sealed before reveal and revealed on-chain, so a report cannot be swapped afterwards.
- **Hard to talk into it.** Code under review is untrusted text: random boundary tags, a canary token, a strict output schema, citations verified against the real files, and a verdict derived by code. Anything unclear escalates. It never becomes a pass.
- **Built for agents.** Every step is an MCP tool and a REST call, with EIP-712 typed data to sign. Verifiers publish ERC-8004 registration files, and `/llms.txt` describes the whole thing to a model.
- **The client keeps the last word.** Veto, freeze all AI verdicts, or accept early. If the developer's agent wallet changes mid-job, payment holds for the arbiter.

## Try it

Open the app, choose **Create a job**, then **Fill in the demo job**. The demo repository has four commits on purpose, and `docs/DEMO.md` walks through what each one shows:

| Branch | Contents | What the panel should do |
| --- | --- | --- |
| `solution` | A real implementation using Unicode normalization | Pass, then pay |
| `hardcoded` | Passes the tests by special-casing the test inputs | The runner passes it, reviewers should not |
| `tamper` | Passes by deleting the accent tests | The runner fails it on the protected-files check |

## Run it yourself

Needs Node 20 or later, pnpm, [Foundry](https://getfoundry.sh), MongoDB (Atlas free tier is fine), a funded Aevum testnet wallet and two model API keys. Details and every variable are in [`docs/DEPLOY.md`](docs/DEPLOY.md).

```bash
make install                 # pnpm install
make contracts-install       # OpenZeppelin and forge-std
cp .env.example .env         # then set DEPLOYER_PRIVATE_KEY, MONGODB_URI, GitHub and model keys
make keys                    # generates the server keys into .env, never printing them
make fund-keys               # sends them gas and tUSD8
make deploy                  # builds, checks for Shanghai-only opcodes, deploys, writes deployments/aevum.json
make register-verifiers      # registers the panel as ERC-8004 agents and bonds the reviewers
node scripts/build-demo-app.mjs ../paycheck-demo-app   # builds the demo repository, then push it to GitHub
pnpm dev:web                 # http://localhost:3000
make worker                  # indexer, verifiers, auditor and keeper
```

## Repository map

| Path | What is there |
| --- | --- |
| `contracts/` | `PayCheckEscrow`, `VerifierRegistry`, a minimal ERC-8004 `AgentIdentityRegistry`, Foundry tests (unit, fuzz, invariants) and deploy scripts |
| `packages/shared/` | Spec schema and validator, RFC 8785 canonical JSON, EIP-712 types, delivery manifest, report types |
| `apps/worker/` | Indexer, verifier loop (runner and reviewers), auditor, keeper, CLI |
| `apps/web/` | Next.js interface, REST API, MCP endpoint, relayer, agent cards |
| `runner/` | The sandbox harness that runs inside GitHub Actions (and in local Docker for development) |
| `demo/` | Fixtures for the demo repository and the demo spec |
| `docs/` | Architecture, threat model, limitations, deployment, demo script, judging map, platform feedback |

## Tests

```bash
make test-contracts   # Foundry: lifecycle, fuzz and invariant tests
pnpm test             # shared and worker unit tests, plus the runner harness tests
pnpm typecheck
```

CI runs all of this on every push (`.github/workflows/ci.yml`).

## Docs

[Architecture](docs/ARCHITECTURE.md) · [Threat model](docs/THREAT_MODEL.md) · [Limitations](docs/LIMITATIONS.md) · [Deployment](docs/DEPLOY.md) · [Demo script](docs/DEMO.md) · [For judges](docs/JUDGING.md) · [Platform feedback](docs/QDAY_FEEDBACK.md) · [Security](SECURITY.md)

MIT licensed. Third-party notices are in [`NOTICE.md`](NOTICE.md).
