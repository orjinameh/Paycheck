#!/usr/bin/env node
// Reads Foundry's broadcast log for Deploy.s.sol and writes the addresses where the apps read them:
//   deployments/aevum.json and packages/shared/src/deployment.json
// Usage from the repo root: node scripts/sync-deployment.mjs [chainId]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const chainId = Number(process.argv[2] ?? 44005);
const file = resolve(root, `contracts/broadcast/Deploy.s.sol/${chainId}/run-latest.json`);
if (!existsSync(file)) {
  console.error(`No broadcast log at ${file}. Run the deploy script with --broadcast first.`);
  process.exit(1);
}
const run = JSON.parse(readFileSync(file, "utf8"));
const created = {};
for (const tx of run.transactions) {
  if (tx.transactionType === "CREATE" && tx.contractName) created[tx.contractName] = tx;
}
const escrow = created.PayCheckEscrow;
if (!escrow) { console.error("PayCheckEscrow not found in the broadcast log"); process.exit(1); }
const [token, verifierRegistry, identityRegistry, operator] = escrow.arguments ?? [];
const blocks = (run.receipts ?? []).map((r) => Number(BigInt(r.blockNumber)));
let commit = "unknown";
try { commit = execSync("git rev-parse HEAD", { cwd: root }).toString().trim(); } catch {}

const deployment = {
  network: "aevum-testnet",
  chainId,
  escrow: escrow.contractAddress,
  verifierRegistry: created.VerifierRegistry?.contractAddress ?? verifierRegistry,
  identityRegistry: created.AgentIdentityRegistry?.contractAddress ?? identityRegistry,
  token,
  operator,
  deployBlock: blocks.length ? Math.min(...blocks) : 0,
  sourceCommit: commit,
  deployedAt: new Date().toISOString(),
};
const json = JSON.stringify(deployment, null, 2) + "\n";
mkdirSync(resolve(root, "deployments"), { recursive: true });
writeFileSync(resolve(root, "deployments/aevum.json"), json);
mkdirSync(resolve(root, "packages/shared/src"), { recursive: true });
writeFileSync(resolve(root, "packages/shared/src/deployment.json"), json);
console.log(json);
console.log("Add these to .env:");
console.log(`ESCROW_ADDRESS=${deployment.escrow}`);
console.log(`VERIFIER_REGISTRY_ADDRESS=${deployment.verifierRegistry}`);
console.log(`IDENTITY_REGISTRY_ADDRESS=${deployment.identityRegistry}`);
console.log(`DEPLOY_BLOCK=${deployment.deployBlock}`);
