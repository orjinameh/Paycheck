# Security

PayCheck is a testnet project. Use test money only. The contracts have not been audited.

## Reporting a problem

Use GitHub's **private vulnerability reporting** on this repository (Security tab, "Report a vulnerability"). Please include the transaction, job id or request that shows the problem. Do not open a public issue for something that could move funds.

## Scope

In scope: the contracts in `contracts/src`, the worker, the web app and its API, and the sandbox harness in `runner/`.

Out of scope: Aevum itself, GitHub, model providers, and anything that needs access to a key that belongs to someone else.

## Known limits

[docs/LIMITATIONS.md](docs/LIMITATIONS.md) lists what the project does not claim to solve. A finding that is already listed there is still welcome, but it is not a surprise.
