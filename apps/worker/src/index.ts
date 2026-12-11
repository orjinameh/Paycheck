import { createServer } from "node:http";
import { ZERO_ADDRESS } from "@paycheck/shared";
import { addressOf } from "./clients";
import { localVerifiers } from "./chain";
import { config } from "./config";
import { closeDb, connectDb } from "./db";
import { handleAudit } from "./auditor";
import { indexOnce } from "./indexer";
import { sweep } from "./keeper";
import { claim, heartbeat, retry } from "./queue";
import { handleReveal, handleVerify } from "./verify";

let stopping = false;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function loop(name: string, everyMs: number, fn: () => Promise<unknown>) {
  while (!stopping) {
    try {
      await fn();
    } catch (e) {
      console.error(`[${name}]`, (e as Error).message);
    }
    await sleep(everyMs);
  }
}

async function worker() {
  while (!stopping) {
    const job = await claim(["verify", "reveal", "audit"]).catch(() => null);
    if (!job) {
      await sleep(1500);
      continue;
    }
    const beat = setInterval(() => heartbeat(job._id).catch(() => undefined), 60_000);
    try {
      if (job.kind === "verify") await handleVerify(job);
      else if (job.kind === "reveal") await handleReveal(job);
      else await handleAudit(job);
    } catch (e) {
      const message = (e as Error).message;
      console.error(`[${job.kind}] ${job._id.slice(0, 60)}: ${message}`);
      await retry(job._id, message, job.tries).catch(() => undefined);
    } finally {
      clearInterval(beat);
    }
  }
}

async function main() {
  if (config.escrow === ZERO_ADDRESS) {
    console.error("No escrow address yet. Run `make deploy` (or set ESCROW_ADDRESS) and try again.");
    process.exit(1);
  }
  await connectDb();
  const mine = await localVerifiers();
  console.log(`PayCheck worker on ${config.escrow}`);
  for (const v of mine) console.log(`  ${v.role.padEnd(9)} verifier #${v.vid} (${v.family}) ${v.address}`);
  if (!mine.length) console.warn("  no verifier keys are ready: this worker will index and keep deadlines moving, but will not vote");
  if (config.keys.keeper) console.log(`  keeper    ${addressOf(config.keys.keeper)}`);

  // Hosts that only run web services (Render free tier) need something listening on $PORT. It answers every
  // request with a one-line status and serves nothing else. Pinging it also keeps a sleeping free instance awake.
  if (process.env.PORT) {
    createServer((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, service: "paycheck-worker", escrow: config.escrow, verifiers: mine.length }));
    }).listen(Number(process.env.PORT), () => console.log(`  status    listening on :${process.env.PORT}`));
  }

  const stop = () => {
    stopping = true;
    setTimeout(() => process.exit(0), 3000).unref();
    closeDb().catch(() => undefined);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  await Promise.all([
    loop("indexer", config.pollMs, indexOnce),
    loop("keeper", config.keeperMs, sweep),
    ...Array.from({ length: config.concurrency }, () => worker()),
  ]);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
