# Limitations

PayCheck is a testnet build. This is what it does not do, so nobody has to find out the hard way.

## Money and contracts

- **Not audited.** The contracts have unit, fuzz and invariant tests, not an external review. Do not use real money.
- **Testnet guardrails.** At most 100 tUSD8 per job, at least 0.01 per milestone, windows from 60 seconds to 7 days, at most 10 milestones, 4 verifiers and 5 attempts per milestone.
- **One token.** Only tUSD8, which supports EIP-3009.

## Verification

- **A model reviewer can be wrong.** Review requirements are judged probabilistically. The guard narrows the ways a model can be steered and requires verifiable citations, but it does not make a model infallible. That is why a pass needs every verifier and why a human arbiter exists.
- **The runner proves what the spec's commands prove.** If the commands do not test a behaviour, a green run says nothing about it. Writing a good spec is the client's job, and the reviewers help only where a `review` requirement points them at the right question.
- **Declared model families.** The contract checks that declared families differ. A verifier that registers under a false family is possible. Clients choose panels from public track records, and audits penalize wrong verdicts regardless of family, but the on-chain rule is not proof of model diversity.
- **A runner is trusted by declaration.** It locks no bond, so a wrong runner verdict cannot be slashed. Its accountability is the public evidence report, the link to the GitHub Actions run that produced it, and the arbiter. Clients choose which runner joins their panel.
- **Public repositories only.** The runner and the reviewers read the delivered commit over the public GitHub API.

## Sandbox

- Commands run in an unprivileged Docker container with the network off, a time limit and resource limits, on a GitHub-hosted runner. That is reasonable for testnet demos. A production service would add a stronger sandbox (gVisor or Firecracker), per-job ephemeral machines and egress logging.
- The setup step has network access so dependencies can install. It runs project-supplied commands, which is where a malicious project would try its luck.

## Operation

- **One operator runs all the demo verifiers.** Model diversity is real, operator diversity is not. The contracts let anyone register a verifier, so independent operators are possible, but this deployment has one worker holding every verifier key.
- **Secret-shopper secrets live next to the worker.** The auditor's key and the shopper salts are in the worker's environment and database, so whoever runs the worker could tell shopper jobs from real ones. A production system would run the auditor as a separate service, ideally with delayed disclosure or a TEE.
- **A single arbiter per job.** The arbiter must be on the operator's approved list. That is a centralization point, and an approved arbiter who colludes with both parties can slash reviewers, up to 10% of a milestone per reviewer per ruling. A production system would use a panel of arbiters or an on-chain court.
- **Operator powers.** The operator can pause new agreements, change the auditor and approve arbiters. It cannot touch funds, but it is still a role to trust for liveness.
- **The relayer and the web app are centralized conveniences.** The contracts accept the same calls sent directly, so no one is locked out when they are down, but the interface assumes them.
- **Time.** Windows use block timestamps, which a validator can nudge slightly. The shortest windows are 60 seconds, so very short demo windows are exposed to that.

## Not built

- Disputes over the spec itself (the arbiter rules on a milestone, not on whether the spec was fair)
- Private repositories and non-GitHub hosts
- Multiple tokens, partial payments within a milestone and streaming payments
- Reputation for developers beyond the paid and refunded counters on-chain

## Audit scoring notes

- The runner is counted as "caught" by a secret-shopper audit when the tests pass but the planted work is bad (for example the `hardcoded` commit). It locks no bond, so nothing is burned, but its reliability score still drops.
- On the live deployment, one planted-bad job was passed by the rubber-stamp reviewer and its 0.005 tUSD8 lock was burned. One planted-good job was passed by every verifier and paid.
