#!/usr/bin/env node
// Creates the server keys PayCheck needs and writes them into .env. Private keys are never printed.
// Needs Foundry's `cast`. Run from the repo root: node scripts/gen-keys.mjs
import { loadEnv, SERVER_KEYS, isKey, cast, addressOf } from "./env.mjs";

const env = loadEnv();
for (const name of SERVER_KEYS) {
  const existing = env.get(name);
  if (isKey(existing)) {
    console.log(`${name.padEnd(20)} ${addressOf(existing)}  (kept)`);
    continue;
  }
  const out = cast(["wallet", "new"]);
  const address = out.match(/Address:\s*(0x[0-9a-fA-F]{40})/)?.[1];
  const pk = out.match(/Private key:\s*(0x[0-9a-fA-F]{64})/)?.[1];
  if (!address || !pk) throw new Error("Could not read the output of `cast wallet new`");
  env.set(name, pk);
  console.log(`${name.padEnd(20)} ${address}`);
}
env.save();
console.log("\nKeys saved to .env. Next: make fund-keys");
