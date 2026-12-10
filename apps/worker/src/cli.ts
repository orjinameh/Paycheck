import { readFileSync } from "node:fs";
import { parseUsd8, shortAddress } from "@paycheck/shared";
import { createShopper } from "./auditor";
import { addressOf, publicClient } from "./clients";
import { localVerifiers } from "./chain";
import { config } from "./config";
import { closeDb, col, connectDb } from "./db";

function flags(argv: string[]): Record<string, string | true> {
  const out: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) out[argv[i].slice(2)] = true;
    else {
      out[argv[i].slice(2)] = next;
      i++;
    }
  }
  return out;
}

async function shopper(argv: string[]) {
  const f = flags(argv);
  if (typeof f.spec !== "string" || typeof f.commit !== "string" || (!f.good && !f.bad)) {
    console.error("usage: pnpm shopper -- --spec <spec.json> --commit <sha> (--good | --bad) [--amount 0.05]");
    process.exit(2);
  }
  const spec = JSON.parse(readFileSync(f.spec, "utf8"));
  const { id } = await createShopper({
    spec,
    commit: f.commit,
    good: Boolean(f.good),
    amount: typeof f.amount === "string" ? parseUsd8(f.amount) : undefined,
  });
  console.log(`secret-shopper job opened: ${id}`);
  console.log("It looks like any other job to the verifiers. The auditor reveals the answer after the tally.");
}

async function status() {
  const head = await publicClient.getBlockNumber();
  const cursor = await col.state().findOne({ _id: "indexer" });
  console.log(`escrow    ${config.escrow}`);
  console.log(`indexer   block ${cursor?.block ?? "—"} of ${head}`);
  for (const v of await localVerifiers(true)) {
    const bal = await publicClient.getBalance({ address: v.address });
    console.log(`verifier  ${v.role.padEnd(9)} #${v.vid} ${v.family.padEnd(14)} ${shortAddress(v.address)}  gas ${(Number(bal) / 1e18).toFixed(4)} tQDAY`);
  }
  if (config.keys.keeper) console.log(`keeper    ${shortAddress(addressOf(config.keys.keeper))}`);
  const jobs = await col.jobs().aggregate([{ $group: { _id: { kind: "$kind", status: "$status" }, n: { $sum: 1 } } }]).toArray();
  for (const j of jobs) console.log(`jobs      ${j._id.kind.padEnd(7)} ${j._id.status.padEnd(8)} ${j.n}`);
  console.log(`open milestones: ${await col.active().countDocuments()}`);
  const shoppers = await col.shoppers().find({}).toArray();
  console.log(`secret shoppers: ${shoppers.length} (${shoppers.filter((s: { revealed: boolean }) => s.revealed).length} audited)`);
}

const [cmd, ...rest] = process.argv.slice(2);
await connectDb();
try {
  if (cmd === "shopper") await shopper(rest);
  else if (cmd === "status") await status();
  else {
    console.error("commands: shopper, status");
    process.exitCode = 2;
  }
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
