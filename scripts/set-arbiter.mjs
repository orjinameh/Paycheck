#!/usr/bin/env node
// Approves an arbiter on the escrow (operator only) and saves it as ARBITER_ADDRESS in .env.
// Usage (repo root): node scripts/set-arbiter.mjs [0xAddress]    default: the deployer's own address
import { readFileSync } from "node:fs";
import { loadEnv, isKey, cast, addressOf } from "./env.mjs";

const env = loadEnv();
const rpc = env.get("AEVUM_RPC_URL") || "https://rpc-test.qday.info";
const pk = env.get("DEPLOYER_PRIVATE_KEY");
if (!isKey(pk)) throw new Error("Set DEPLOYER_PRIVATE_KEY in .env first");
const dep = JSON.parse(readFileSync("packages/shared/src/deployment.json", "utf8"));
const arbiter = process.argv[2] || addressOf(pk);
if (!/^0x[0-9a-fA-F]{40}$/.test(arbiter)) throw new Error("That is not an address");
cast(["send", "--legacy", "--rpc-url", rpc, "--private-key", pk, dep.escrow, "setArbiter(address,bool)", arbiter, "true"]);
const ok = cast(["call", "--rpc-url", rpc, dep.escrow, "approvedArbiter(address)(bool)", arbiter]);
if (ok !== "true") throw new Error("The arbiter was not approved on-chain");
env.set("ARBITER_ADDRESS", arbiter);
env.save();
console.log(`Arbiter ${arbiter} is approved on-chain and saved as ARBITER_ADDRESS in .env`);
