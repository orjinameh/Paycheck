#!/usr/bin/env node
// Sends tUSD8 (and optionally tQDAY) from the deployer to an address.
// Usage (repo root): node scripts/send.mjs 0xYourAddress 2 [0.05]
//   2     tUSD8 to send
//   0.05  optional tQDAY (gas) to send
import { loadEnv, isKey, cast, addressOf } from "./env.mjs";

const [to, usd, gas] = process.argv.slice(2);
if (!/^0x[0-9a-fA-F]{40}$/.test(to ?? "") || !(Number(usd) > 0)) {
  console.error("Usage: node scripts/send.mjs 0xAddress <tUSD8 amount> [tQDAY amount]");
  process.exit(1);
}
const env = loadEnv();
const rpc = env.get("AEVUM_RPC_URL") || "https://rpc-test.qday.info";
const pk = env.get("DEPLOYER_PRIVATE_KEY");
if (!isKey(pk)) throw new Error("Set DEPLOYER_PRIVATE_KEY in .env first");
const token = env.get("TUSD8_ADDRESS") || "0x456569838f1d43009A91ebA4263147Afd7233483";
const units = String(Math.round(Number(usd) * 1e6));

const bal = BigInt(cast(["call", "--rpc-url", rpc, token, "balanceOf(address)(uint256)", addressOf(pk)]).split(" ")[0]);
if (bal < BigInt(units)) throw new Error(`The deployer holds ${Number(bal) / 1e6} tUSD8, less than ${usd}`);

cast(["send", "--legacy", "--rpc-url", rpc, "--private-key", pk, token, "transfer(address,uint256)", to, units]);
console.log(`Sent ${usd} tUSD8 to ${to}`);
if (Number(gas) > 0) {
  cast(["send", "--legacy", "--rpc-url", rpc, "--private-key", pk, to, "--value", `${gas}ether`]);
  console.log(`Sent ${gas} tQDAY to ${to}`);
}
console.log(`Deployer now holds ${Number(BigInt(cast(["call", "--rpc-url", rpc, token, "balanceOf(address)(uint256)", addressOf(pk)]).split(" ")[0])) / 1e6} tUSD8`);
