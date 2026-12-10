# Feedback for QDay and Aevum

Notes from building PayCheck against the Aevum testnet: what made the design possible, and what would have saved time. They come from the constraints our code has to work around, each of which is handled in the repository.

## What helped

- **EIP-3009 on tUSD8.** `receiveWithAuthorization` is what makes gasless funding bound to one agreement possible: the client signs once, the authorization's nonce is the job id, and only the escrow can submit it. It is the most useful single property of the token for escrow apps. A short guide that states the domain (`tUSD8`, version `2`) and that `receiveWithAuthorization` requires the caller to be the recipient would save every builder an afternoon.
- **Multicall3 at the standard address**, which lets a job page read dozens of values in one request.
- **A public RPC and explorer**, so a judge can check every transaction without running anything.

## What shaped the code, and a suggestion for each

| Constraint | What we did | Suggestion |
| --- | --- | --- |
| Shanghai EVM, no `TSTORE`, `TLOAD` or `MCOPY` | Pinned `evm_version = "shanghai"` and added a script that scans compiled bytecode for forbidden opcodes | Publish a `foundry.toml` snippet and starter template for Aevum. Current compilers default to newer EVM versions, and a library that emits `MCOPY` fails only at run time |
| Legacy (type-0) transactions only | `--legacy` for Foundry, explicit `gasPrice` in the web app | State it at the top of the network page. Most wallets and libraries default to EIP-1559 |
| `eth_getLogs` limited to 1,000 blocks | The indexer pages in windows of at most 1,000 blocks | Document the cap next to the RPC URL, and consider a higher cap for address-filtered queries or a hosted indexer, because every dApp needs history |
| No canonical ERC-8004 registry address that we relied on | The deploy script deploys a minimal registry, and `REUSE_IDENTITY_REGISTRY` points at an existing one | Publish canonical ERC-8004 identity and reputation registries on the testnet, so agent identities are shared across projects instead of one per app |
| Faucet limits | The demo job is deliberately small (0.5 tUSD8 per milestone) | Escrow and payment apps need more than the faucet gives. A documented way to request extra tUSD8 for builders would let projects test larger flows |

## A request

Agents are the headline use case for this chain, and a builder working with agents needs a reliable way to read chain state, send transactions and discover identities with no human at the keyboard. A short "agent quickstart" covering RPC limits, transaction type, gas, faucets and the identity registry would do more for adoption than another sample dApp.
