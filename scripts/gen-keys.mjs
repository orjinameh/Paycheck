#!/usr/bin/env node
// Creates the server keys PayCheck needs and writes them into .env. Private keys are never printed.
// Needs Foundry's `cast`. Run from the repo root: node scripts/gen-keys.mjs
import { randomBytes } from "node:crypto";
import { loadEnv, SERVER_KEYS, isKey, cast, addressOf } from "./env.mjs";

const env = loadEnv();
for (const name of SERVER_KEYS) {
  const existing = env.get(name);
  if (isKey(existing)) {
    console.log(`${name.padEnd(20)} ${addressOf(existing)}  (kept)`);
    continue;
  }
  // Random 32 bytes from the OS is a valid secp256k1 key (the chance of an invalid one is about 2^-128).
  // The address comes from cast, so the key never has to be parsed out of cast's own output.
  const pk = "0x" + randomBytes(32).toString("hex");
  const address = addressOf(pk);
  env.set(name, pk);
  console.log(`${name.padEnd(20)} ${address}`);
}
env.save();
console.log("\nKeys saved to .env. Next: make fund-keys");
