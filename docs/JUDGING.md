# For judges

How each line of the rubric is met, with the file or page that proves it. Everything here can be checked without trusting this document.

## Where to look first

1. Open the live app and go to **Create a job**, then **Fill in the demo job**. The landing page shows the newest job as a pay check with one signature line per verifier.
2. Read [DEMO.md](DEMO.md) for a four-minute path that shows a pass, a gamed pass that reviewers catch, a tampered test that the runner catches, and an audit that slashes a rubber stamp.
3. Open any evidence report from a job page. The page recomputes the report hash and compares it with the one revealed on-chain.
4. Skim [THREAT_MODEL.md](THREAT_MODEL.md) and [LIMITATIONS.md](LIMITATIONS.md). The second one says what is not solved.

## Rubric

### User experience (15)

| Evidence | Where |
| --- | --- |
| A job is rendered as the thing it is, a pay check with a signature line per verifier that fills in as verdicts are revealed, and a PAID or REFUNDED stamp at the end | `apps/web/components/check.tsx`, landing page and job page |
| Every state has one plain sentence saying what happens next and who must act | `apps/web/lib/next.ts` |
| Buttons are role-gated and say why they are disabled. Deadlines and countdowns follow block time, not the laptop clock | `apps/web/components/actions.tsx`, `hooks.ts` |
| Funding and submitting need no gas token. Each person signs once with their wallet | `apps/web/lib/actions.ts` |
| The spec builder validates as you type and shows the fingerprint that both sides will sign | `apps/web/components/new-job.tsx` |
| Failure and emptiness are explained: database offline, worker stale, no wallet, no relayer. No state is ever invented | job page, landing page, `app/api/health` |
| Keyboard focus, reduced motion, light and dark, and a layout that works at phone width | `apps/web/app/globals.css` |

### Demo (10)

| Evidence | Where |
| --- | --- |
| A scripted four-minute path with what to say and what to point at | [DEMO.md](DEMO.md) |
| A real demo repository with four commits that behave differently, built deterministically so everyone gets the same commit IDs | `scripts/build-demo-app.mjs`, `demo/` |
| A fast-timing preset so a whole job finishes in minutes | the Timing choice in the create form |
| A secret-shopper command that plants known-good and known-bad jobs | `pnpm --filter @paycheck/worker shopper` |

### Documentation (10)

| Evidence | Where |
| --- | --- |
| Architecture, threat model with code pointers, limitations, deployment, demo script, platform feedback | `docs/` |
| Agents are documented in the product itself | `/agents` page, `/llms.txt` |
| The contracts carry NatSpec on the rules that matter | `contracts/src/PayCheckEscrow.sol` |
| A README that starts from the problem and ends with commands that work | `README.md` |

### Innovation and originality (20)

| Idea | Why it is new | Where |
| --- | --- | --- |
| **An executable acceptance spec signed by both sides** | The requirement is code and rubrics, hashed into the terms, not a paragraph to argue about later | `packages/shared/src/spec.ts` |
| **A mixed panel enforced on-chain** | A deterministic runner plus model reviewers from different families. The contract rejects two reviewers of the same family | `PayCheckEscrow._checkPanel` |
| **Verifiers with money at stake, audited by secret shoppers** | Reviewers lock 10% of the milestone per verdict. The auditor commits on-chain to planted jobs and burns the lock of any reviewer that gets one wrong | `revealAudit`, `apps/worker/src/auditor.ts` |
| **Sealed verdicts and public evidence** | Commit-reveal stops copying, and the evidence hash inside the seal stops after-the-fact swaps | `commitVerdict`, `revealVerdict`, the report page |
| **A reviewer built to resist the code it reads** | Boundary tags, a canary, strict schema, verified citations, a verdict derived by code, and "unclear" never becomes a pass | `apps/worker/src/review/guard.ts` |
| **Anti-gaming as a first-class requirement** | A red-team stance and a built-in `_honest` requirement on every milestone, demonstrated by the demo's `hardcoded` branch | `apps/worker/src/review/reviewer.ts` |
| **Agent-native from the start** | Every step is an MCP tool and a REST call. Verifiers publish ERC-8004 files. A model can read `/llms.txt` and operate the whole thing | `apps/web/lib/mcp.ts` |
| **Payee bound to an agent identity** | If the developer's ERC-8004 agent wallet moves mid-job, payment holds for the arbiter | `PayCheckEscrow._holdPayee` |

### Technical quality and platform integration (15)

| Evidence | Where |
| --- | --- |
| Designed around Aevum's real constraints: Shanghai EVM pinned and checked in the bytecode, legacy transactions, the 1,000-block log cap, Multicall3 | [ARCHITECTURE.md](ARCHITECTURE.md#8-aevum-specifics), `scripts/check-shanghai.mjs` |
| Uses tUSD8's EIP-3009 for gasless funding, with the job id as the authorization nonce | `PayCheckEscrow._receiveWithAuthorization` |
| ERC-8004 identity for verifiers and developer agents, EIP-712 and ERC-1271 signatures | `contracts/src/identity`, `apps/web/lib/actions.ts` |
| Contract tests: lifecycle scenarios, fuzz tests and invariants | `contracts/test/` (`make test-contracts`) |
| TypeScript tests for the guard, zip reader, delivery manifest, canonical JSON, spec validator, typehashes, and the runner harness against real git repositories | `apps/worker/test`, `packages/shared/test`, `runner/test` (`pnpm test`) |
| Idempotent worker: lease-based queue, per-event retry flags, fail-safe escalation | `apps/worker/src/queue.ts`, `indexer.ts`, `verify.ts` |
| CI builds the contracts, checks opcodes, runs every test and builds the web app | `.github/workflows/ci.yml` |

### Real-world utility (15)

- **Freelance and bounty work.** Open-source bounties and contract coding are paid on trust or by a maintainer's time. A signed spec and a panel make small jobs payable without a human in the loop, and put a human back in only when the panel disagrees.
- **Grants and milestone payments.** A DAO or a company can release milestone funds when objective checks pass, and have a person decide only the cases the panel cannot.
- **Agents hiring agents.** An agent that subcontracts coding needs a counterparty it can pay without a human. Every step here is an API.
- **Verifiers as a market.** Registration is permissionless, and track records are public, so independent operators can compete on reliability.

### Safety, trust and controls (15)

| Evidence | Where |
| --- | --- |
| A threat model with an attack-to-defence table that points at code | [THREAT_MODEL.md](THREAT_MODEL.md) |
| The client can veto, freeze all AI verdicts, or accept. Nobody is paid before a veto window | `veto`, `freezeAI`, `accept`, `release` |
| Every deadlock resolves: arbiter timeout, reclaim after a missed deadline, permissionless release | `settleTimeout`, `reclaim` |
| The operator cannot move escrowed or bonded funds, and there is no proxy | `PayCheckEscrow` operator section |
| Guardrails on the testnet: per-job cap, minimums, window bounds, attempt limit | constants in `PayCheckEscrow.sol` |
| Honest limits, stated up front | [LIMITATIONS.md](LIMITATIONS.md) |
| Secrets stay out of the web app's reach | `apps/web/lib/db.ts` |

## What has and has not been verified

Verified by running code in development: the guard, the zip reader, the delivery manifest, canonical JSON hashing, the spec validator, the runner's integrity checks against real git repositories, and the demo repository's four commits (the stub fails its tests, the solution passes, the hard-coded commit passes, and the tampered commit is caught by the protected-files check).

Run it yourself: `make test-contracts` and `pnpm test`. The contract tests and the live panel behaviour depend on your environment, so the demo script says what should happen and how to read it when a model disagrees.
