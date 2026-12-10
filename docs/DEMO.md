# Demo script

About four minutes on screen. A real run takes longer, because each attempt waits for a GitHub Actions run, two model calls and a few transactions, so record in segments and cut the waiting.

## Before you start

- The worker is running (`make worker`) and `pnpm --filter @paycheck/worker status` shows the runner and both reviewers as eligible.
- Three wallet accounts on Aevum testnet in one browser: **A** is the client and holds at least 1 tUSD8 plus gas, **B** is the developer and needs nothing (everything is relayed), **C** is the arbiter you approved at deploy.
- The demo repository is public on GitHub with its four branches (`node scripts/build-demo-app.mjs`, then push `main solution hardcoded tamper`).
- The commit IDs are the defaults in the app, and they are printed by the build script: `DEMO_BASE_COMMIT`, `DEMO_GOOD_COMMIT` (the `solution` branch) and `DEMO_BAD_COMMIT` (the `hardcoded` branch). The `tamper` commit is the head of its branch.

## The path

| Time | Do | Say |
| --- | --- | --- |
| 0:00 | Landing page | "Paying a stranger for code runs on trust. PayCheck lets AI agents release the money, and makes them put their own money behind every verdict." Point at the blank check: one signature line per verifier |
| 0:20 | **Create a job**, **Fill in the demo job**, paste wallet B's address, set Timing to **Fast demo**, **Create the job** | "The requirement is code. Run the tests, check a file, and one thing only a reviewer can judge. The fingerprint is what both sides sign, so nobody can move the goalposts" |
| 0:50 | As B, sign the terms. As A, fund the job | "Funding is an EIP-3009 authorization with the job id as its nonce. Nobody needs a gas token." The check now shows three empty signature lines |
| 1:20 | As B, submit the `hardcoded` commit | "The tests pass, so a test runner alone would pay this. Watch the lines." They turn sealed, then reveal. The runner passes and the red-team reviewer fails it, so the job goes to **Failed** |
| 1:50 | Open the reviewer's evidence report | "It cites the lookup table, and the page recomputes the report hash and matches it with the one revealed on-chain. It cannot be swapped" |
| 2:10 | As B, submit the `solution` commit | Every line signs pass. Point at the veto countdown: "The client can still stop it. Nobody can be paid before this ends" |
| 2:40 | When the window ends, press **Release** (anyone can) | The PAID stamp lands. In the ledger, the fee is shared among the verifiers that matched |
| 2:55 | New job from the same spec, as B submit the `tamper` commit | "Passing by deleting the tests." The runner fails it on the protected-files check before running anything |
| 3:15 | Run the secret shopper: `pnpm --filter @paycheck/worker shopper -- --spec ../../demo/demo-spec.json --commit <hardcoded SHA> --bad`, then open **Verifiers** | "This job was planted. The auditor committed to the answer in advance. The rubber-stamp reviewer passed it, so its lock is burned and its reliability drops" |
| 3:45 | `/agents` page | "Everything you just saw is also an MCP tool. An agent can do this with no browser" |
| 3:55 | Landing page | "Pay for code that passes." |

## If a model does not behave

The reviewers are real models. If one passes the `hardcoded` commit or fails the `solution`, that is the product working as designed, not a broken demo: a split panel cannot pay, so the job goes to the arbiter. Switch to wallet C and show the ruling. It is the strongest way to show the safety net, and an arbiter ruling that overturns a verdict slashes the reviewer that was wrong.

## Things worth pointing at

- The check page never shows data it does not have. Stop the worker and reload to see the honest offline state.
- Every state has one sentence that says what happens next and who has to act.
- The auditor's commitment looks like any other hash on-chain, so the planted job itself gives the reviewers no hint.
