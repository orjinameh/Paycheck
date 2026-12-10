#!/usr/bin/env node
// Sends gas (tQDAY) from the deployer to every server key, and tUSD8 to the shopper client.
// Run from the repo root: node scripts/fund-keys.mjs [gasPerKey=0.05ether] [shopperTusd8=1]
import { loadEnv, SERVER_KEYS, isKey, cast, addressOf } from "./env.mjs";

const env = loadEnv();
const rpc = env.get("AEVUM_RPC_URL") || "https://rpc-test.qday.info";
const deployer = env.get("DEPLOYER_PRIVATE_KEY");
if (!isKey(deployer)) throw new Error("Set DEPLOYER_PRIVATE_KEY in .env first");
const gas = process.argv[2] ?? "0.05ether";
const shopperUsd = Number(process.argv[3] ?? 1);
const token = env.get("TUSD8_ADDRESS") || "0x456569838f1d43009A91ebA4263147Afd7233483";

for (const name of SERVER_KEYS) {
  const pk = env.get(name);
  if (!isKey(pk)) { console.log(`skip ${name} (no key; run make keys)`); continue; }
  const to = addressOf(pk);
  const value = name === "RELAYER_PRIVATE_KEY" ? "0.2ether" : gas;
  cast(["send", "--legacy", "--rpc-url", rpc, "--private-key", deployer, to, "--value", value]);
  console.log(`${name.padEnd(20)} ${to}  +${value} tQDAY`);
}
const shopper = env.get("SHOPPER_CLIENT_KEY");
if (isKey(shopper) && shopperUsd > 0) {
  const to = addressOf(shopper);
  const units = String(Math.round(shopperUsd * 1e6));
  cast(["send", "--legacy", "--rpc-url", rpc, "--private-key", deployer, token, "transfer(address,uint256)", to, units]);
  console.log(`SHOPPER_CLIENT_KEY   ${to}  +${shopperUsd} tUSD8`);
}
