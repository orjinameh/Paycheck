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
import http from 'node:http';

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

const port = Number(process.env.PORT) || 10000;
http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  })
  .listen(port, '0.0.0.0', () => {
    console.log(`Health server listening on port ${port}`);
  });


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
