# Threat model

What PayCheck protects, who might attack it, and what stops them. Each row names the code that does the work, so you can check the claim. What is not covered is in [LIMITATIONS.md](LIMITATIONS.md).

## What is at stake

- **Escrowed money.** The milestone amounts plus fees held by `PayCheckEscrow`.
- **Verifier bonds.** Held by `VerifierRegistry`, and the amounts locked behind open verdicts.
- **The truth of a verdict.** A payment should follow whether the work meets the spec, not whoever argued best.

## Who we assume might be hostile

A developer, a client, a verifier, a reviewer model reading hostile text, the relayer operator, the contract operator, and an outsider with a good idea.

## Attacks and answers

| Attack | What stops it | Where |
| --- | --- | --- |
| **Developer special-cases the tests** to pass without solving the problem | A red-team reviewer is on the panel, every reviewer judges the built-in `_honest` requirement, and unanimity is needed to pay. The demo repo's `hardcoded` branch is exactly this attack | `apps/worker/src/review/reviewer.ts`, `demo/fixtures/hardcoded` |
| **Developer edits the tests** | Protected paths must be identical to the base commit. The harness fails the run before executing anything | `runner/harness.mjs`, demo branch `tamper` |
| **Developer submits a commit that is not what is judged** | The submission signs the exact commit. The harness refuses a checkout whose SHA differs from the one on-chain | `runner/harness.mjs` (`--expect`), `packages/shared/src/delivery.ts` |
| **Prompt injection in the code under review** | The code sits in random boundary tags. A canary token exposes a model that repeated its instructions. Output must fit a strict schema. Every citation is checked against the real file. The verdict is computed by code. Injection signals, a canary leak or any unclear requirement escalate to a human | `apps/worker/src/review/guard.ts` (unit tested in `apps/worker/test/guard.test.ts`) |
| **One model's blind spot or bias** | The contract rejects two reviewers of the same declared family. A deterministic runner is on every job. Paying needs a unanimous pass | `PayCheckEscrow._checkPanel` |
| **Verifiers copy each other** | Commit-reveal. Reveals open only after everyone committed or the commit window closed. Seals bind verifier, job, milestone and attempt | `commitVerdict`, `revealVerdict`, `sealOf` |
| **A verifier rubber-stamps to earn fees** | Secret shoppers burn the lock of any reviewer that gets a planted job wrong. Arbiter rulings slash overturned verdicts. Track records are public and clients choose panels from them | `revealAudit`, `rule`, the Verifiers page |
| **A verifier withholds its reveal to stall a job** | Half its lock goes to the payee, and the milestone goes to the arbiter instead of waiting for it | `_missedReveal`, `_tally` |
| **A client refuses to pay after a pass** | `release` is callable by anyone once the veto window ends. A veto only sends the milestone to the arbiter, never straight to a refund | `release`, `veto` |
| **A client walks away from a job** | The developer can dispute a failure. If the arbiter is silent for 72 hours, a unanimous pass is paid and anything else reopens | `dispute`, `settleTimeout` |
| **A developer never delivers** | Anyone can refund the client after the deadline, with the whole fee returned | `reclaim` |
| **A client and developer collude to drain a verifier's bond** | `accept` never slashes. Slashing needs an approved arbiter or the auditor. The arbiter must be distinct from both parties and approved by the operator | `accept`, `rule`, `setArbiter` |
| **A verifier is secretly a party to the job** | A panel whose verifier's owner or vote key is the client, developer, payee or arbiter is rejected | `_checkVerifier` (`ConflictedVerifier`) |
| **Replayed or stolen signatures** | EIP-712 signatures are bound to the chain and contract. Funding uses an EIP-3009 authorization with the job id as its nonce and the escrow as its only recipient | `hashTerms`, `SUBMISSION_TYPEHASH`, `_receiveWithAuthorization` |
| **The relayer misbehaves** | It only relays signed messages the server has verified, and it cannot change recipients or amounts. If it stops, the parties can send the calls themselves. A compromised relayer key can spend its own gas and nothing else | `apps/web/lib/actions.ts`, `apps/web/lib/chain.ts` |
| **The developer's agent wallet is swapped mid-job** | Before an AI-driven or client payout the escrow re-reads the ERC-8004 agent wallet. If it moved, the milestone goes to the arbiter | `_holdPayee` (`PayeeHold`) |
| **The operator takes the money** | The operator can approve arbiters, set the auditor and fee recipient and pause new agreements. No function lets it move escrowed or bonded funds, and there is no proxy | `PayCheckEscrow` operator section |
| **The auditor key is abused** | The audit reveal only works if its hash matches the commitment fixed in the job's own terms before it was funded, so it cannot touch an ordinary job | `revealAudit`, `auditCommitmentOf` |
| **Reentrancy** | Every function that moves funds is `nonReentrant`, and the only token is tUSD8 | `PayCheckEscrow` |
| **Evidence is swapped after the fact** | The report hash is inside the sealed verdict and revealed on-chain. The report page recomputes the hash and shows whether it matches | `apps/web/app/r/[hash]/page.tsx` |
| **A verifier model is down or confused** | After three failed tries it votes Escalate with an honest report. It never guesses a pass | `apps/worker/src/verify.ts` |
| **Leaking the secret-shopper answers** | The web app cannot read the collections that hold seals and shopper salts | `apps/web/lib/db.ts` |
| **Runaway cost or abuse of the API** | Testnet caps of 100 tUSD8 per job and 0.01 tUSD8 per milestone, a limit of five attempts, and rate-limited public routes | `PayCheckEscrow` constants, `apps/web/lib/http.ts` |
| **Dependency or build-time surprises on Aevum** | The Shanghai EVM is pinned, and a script scans the compiled bytecode for opcodes the chain lacks | `scripts/check-shanghai.mjs` |

## Trust assumptions we still make

- The arbiter is honest and available. It is a human chosen per job and approved by the operator.
- A verifier's model family is declared when it registers. The contract compares declarations, not the models behind them.
- The GitHub Actions runner and Docker isolate untrusted code well enough for testnet use.
- The worker's host keeps its keys and its database private.

Each is expanded, with what a production system would do instead, in [LIMITATIONS.md](LIMITATIONS.md).
