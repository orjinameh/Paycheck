# Architecture

PayCheck has four moving parts: two contracts, a worker that runs the verifiers, a sandboxed runner, and a web app that is also an API for agents. The chain is the source of truth. MongoDB is an index and a store for evidence, never an authority over money.

```
 client ── signs funding (EIP-3009) ──┐                              ┌─ GitHub Actions runner
 developer ─ signs terms + commit ────┤                              │  clones the commit, runs commands with
                                      ▼                              │  no network, checks files and protected paths
 Web app ── relays ──▶ ┌───────────────────────┐   events   ┌────────┴───────┐
 UI · REST · MCP       │ PayCheckEscrow        │ ─────────▶ │ Worker         │ ──▶ model reviewers
                       │ VerifierRegistry      │ ◀───────── │ indexer        │     (guarded prompts)
                       │ AgentIdentityRegistry │ seal/reveal│ verifiers      │
                       └───────────────────────┘            │ auditor, keeper│
                                                            └────────┬───────┘
                         MongoDB: events, reports, specs, deliveries ┘  (public)
                                  seals, shoppers                        (worker only)
```

## 1. The agreement

`Terms` is the unit both sides sign: client, developer, payee, arbiter, `specHash`, `auditCommitment`, the developer's optional ERC-8004 agent id, the verifier panel, milestone amounts and deadlines, the veto base and the commit and reveal windows. Its EIP-712 digest (domain `PayCheck`, version `1`) is the **job id**. Everything else hangs off that id.

- **Spec.** `paycheck.spec/v1` is JSON: repository and base commit, a runtime image, setup commands, protected paths, and per milestone a list of requirements. A requirement's check is a `command`, a `file` (path and optional regular expression) or a `review` (a rubric for model reviewers). `specHash` is the keccak-256 of its RFC 8785 canonical form, so equal specs hash equal on every machine.
- **Funding.** The client signs an EIP-3009 `receiveWithAuthorization` on tUSD8 with `nonce = job id` and `to = escrow`. The escrow collects the total plus the 1% fee in `createAgreement`. A relayer can submit it, but it cannot change who gets paid, and the nonce makes the authorization usable for exactly this agreement.
- **Developer.** The developer signs the same `Terms` (EIP-712, ERC-1271 accepted) or submits directly. A client and developer must be different addresses, and the arbiter must be distinct from both and approved by the operator.

## 2. The milestone state machine

```
Open ──submitWork──▶ Submitted ──tally──▶ Passed ──release (anyone, after veto window)──▶ Paid
                         │                   │ └─ veto (client) ──▶ Review
                         ├──▶ Failed ──dispute (developer)──▶ Review
                         │      │  └─ resubmit (up to 5 attempts) ──▶ Submitted
                         │      └─ reclaim (anyone, after deadline and dispute window) ──▶ Refunded
                         └──▶ Review ──rule (arbiter)──▶ Paid | Refunded | Failed (reopen)
                                  └─ settleTimeout (anyone, after 72h) ──▶ Paid if the last pass was unanimous, else reopen
Open ──reclaim (anyone, after deadline)──▶ Refunded, whole fee returned
```

Also: once work is submitted the client can `accept` for an immediate payout that slashes nobody, and can `freezeAI` once to stop any AI verdict from moving money on that job.

## 3. Verdicts: seal, reveal, tally

Each verifier is an ERC-8004 agent with its own **vote key**. After a submission:

1. **Commit.** Inside the commit window each verifier posts `sealHash = keccak256(verdict, evidenceHash, salt, verifierId, jobId, milestone, attempt)`. Binding the job, milestone and attempt means a seal cannot be replayed elsewhere. A model reviewer locks 10% of the milestone from its bond at this moment. The runner locks nothing.
2. **Reveal.** Reveals open once every verifier has committed or the commit window closed, so nobody can copy a verdict they have seen. Each reveal publishes the verdict and the **evidence hash**, the hash of the public report.
3. **Tally.** When everyone has revealed or the reveal window ends: all Pass gives `Passed`, with a veto window of `vetoBase` plus one day per 100 tUSD8. Any Escalate, or a sealed verdict that was never revealed, gives `Review`. Otherwise it is `Failed`, and the developer may fix and resubmit.

## 4. Money

| Event | Result |
| --- | --- |
| Funding | `amount + 1%` per milestone held by the escrow |
| Paid | The amount goes to the payee. The fee splits 20% to the operator and 80% among verifiers whose revealed verdict matched the outcome, credited to their bonds. If none matched, the 80% returns to the client |
| Refunded after work was submitted | The amount returns to the client and the fee splits the same way, matching Fail |
| Refunded with no work ever submitted | Amount and fee both return to the client |
| Arbiter overturns a verdict | The wrong reviewer's whole lock goes to the side it hurt: a wrong Pass to the client, a wrong Fail to the payee. Escalate is never slashed |
| Secret-shopper audit | A reviewer whose revealed Pass or Fail contradicts the planted answer loses its whole lock to the burn address |
| Missed reveal | Half the lock goes to the payee, the rest is released |
| `accept`, `release`, `settleTimeout` | Locks are released and nobody is slashed |

The operator can approve arbiters, set the auditor and the fee recipient, and pause new agreements. It cannot move escrowed or bonded funds, and there is no proxy.

## 5. Verifier registry

A verifier registers an ERC-8004 agent id, a vote key, a kind (`Runner` or `Reviewer`) and, for reviewers, a model family. It bonds tUSD8, can request an unbond that waits out a delay, and accumulates a track record on-chain: verdicts, missed reveals, overturned verdicts, secret-shopper failures, earned and slashed amounts. Clients build panels from that record. The escrow checks at job creation that reviewers on a panel come from different declared families and that none of them is controlled by a party to the job.

## 6. The worker

One Node process with four roles. A role with a missing key or token stays silent instead of guessing.

- **Indexer.** Reads escrow and registry events in ranges of at most 1,000 blocks (the RPC's `eth_getLogs` limit) and stores them with their log index. Each event carries a `reacted` flag and a retry counter, so a failed reaction is retried and never lost.
- **Verifiers.** On a submission, each verifier runs a job from a lease-based queue (a 60-second heartbeat, a three-minute lease): fetch the delivery, produce a report, seal, commit, wait, reveal. After three failed attempts a verifier votes Escalate with an honest report. It never guesses a pass.
- **Auditor.** Creates secret-shopper jobs through the CLI and, after the tally, reveals the planted answer with the audit key.
- **Keeper.** Sweeps the stragglers that anyone may call: `finalizeAttempt`, `release`, `settleTimeout` and `reclaim`. It leaves unrevealed shopper jobs alone, except for finalizing.

### The runner

A GitHub Actions workflow (`.github/workflows/verify.yml`, started by `workflow_dispatch`, with the job id in the run name) clones the delivered commit and runs `runner/harness.mjs`. The harness first checks that the commit is what was submitted and that no protected path differs from the base commit. It then runs setup (the only step with network access) and the spec's commands in a Docker container with the network off, checks files, and uploads a `paycheck-report` artifact. The worker polls the run and reads the artifact with its own small zip reader. A local Docker mode runs the same harness for development.

### The reviewer

A reviewer sees the milestone's `review` requirements, the spec's other requirements as context, and the delivered source. It is never given tools. Around the model sits the guard (`apps/worker/src/review/guard.ts`):

1. An **injection pre-scan** records suspicious text in the delivered files.
2. The code goes inside **random boundary tags**, so it cannot close its own quotation.
3. A **canary token** is placed in the instructions. If it comes back, the reviewer was talked into repeating them.
4. Output must match a **strict JSON schema**, with one retry.
5. Every **citation** is checked against the real file and line range. A requirement marked met without a verifiable citation becomes unclear.
6. The **verdict is derived by code**, not by the model: any unmet requirement fails; a canary leak, a forced escalation, injection signals or any unclear requirement escalates; otherwise it passes.

An extra built-in requirement, `_honest`, asks every reviewer on every milestone whether the delivery games the tests rather than solving the problem. Stances differ: reviewer A verifies, reviewer B is a red team, and reviewer C passes everything, honestly labelled, so audits have something to catch.

## 7. The web app

Next.js (App Router). It reads job state from the chain and the indexer, and shows an honest offline or empty state rather than invented data.

- **Wallet.** A small EIP-1193 hook, no wallet library. Transactions are legacy type-0 with an explicit gas price.
- **Relay.** The server verifies each signature with `verifyTypedData` (ERC-1271 included) before paying gas for `createAgreement` and `submitWork`. The contracts also accept the same calls sent directly by the parties, so the relayer is a convenience, not a gate.
- **Agents.** REST routes and a stateless MCP JSON-RPC endpoint share one implementation in `lib/actions.ts`. `/llms.txt` describes them, and each verifier serves an ERC-8004 registration file at `/api/agents/<name>`.
- **Secrets.** The web app can only read the collections it needs. It has no access to the `seals` and `shoppers` collections.

## 8. Aevum specifics

| Fact about Aevum | How PayCheck deals with it |
| --- | --- |
| Shanghai EVM, no `TSTORE`, `TLOAD` or `MCOPY` | `evm_version = "shanghai"` is pinned, and `scripts/check-shanghai.mjs` scans the compiled bytecode and fails the build on a forbidden opcode |
| Legacy (type-0) transactions only | Foundry runs with `--legacy`, and the web app sends `gasPrice` transactions |
| `eth_getLogs` limited to 1,000 blocks | The indexer pages in ranges of at most 1,000 blocks |
| Multicall3 at the standard address | Job pages and the verifier directory batch their reads |
| tUSD8 supports EIP-3009 `receiveWithAuthorization` | Gasless funding, with the job id as the nonce |
| ERC-8004 agent identity | Verifiers and developer agents use it, and a changed agent wallet puts payment on hold |
