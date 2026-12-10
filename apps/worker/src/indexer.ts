import { decodeEventLog, type Hex, type Log } from "viem";
import { escrowAbi, registryAbi, LOG_BLOCK_RANGE, STATE } from "@paycheck/shared";
import { publicClient } from "./clients";
import { config } from "./config";
import { col, type EventDoc } from "./db";
import { jsonSafe, localVerifiers, readAgreement } from "./chain";
import { enqueue } from "./queue";

const CURSOR = "indexer";
const blockTimes = new Map<bigint, number>();

async function timeOf(block: bigint): Promise<number> {
  let t = blockTimes.get(block);
  if (t === undefined) {
    t = Number((await publicClient.getBlock({ blockNumber: block })).timestamp);
    blockTimes.set(block, t);
    if (blockTimes.size > 5000) blockTimes.clear();
  }
  return t;
}

function decode(log: Log) {
  const abi = log.address.toLowerCase() === config.registry.toLowerCase() ? registryAbi : escrowAbi;
  try {
    return decodeEventLog({ abi, data: log.data, topics: log.topics }) as { eventName: string; args: Record<string, unknown> };
  } catch {
    return null;
  }
}

/**
 * Pull escrow and registry logs in windows of at most 1,000 blocks (Aevum's eth_getLogs cap), store
 * them for the UI and react to the ones that need work. Returns how many logs were stored.
 */
export async function indexOnce(): Promise<number> {
  const cursor = await col.state().findOne({ _id: CURSOR });
  let from = cursor ? BigInt(cursor.block) + 1n : config.deployBlock;
  const head = await publicClient.getBlockNumber();
  let stored = 0;
  while (from <= head) {
    const to = from + LOG_BLOCK_RANGE - 1n < head ? from + LOG_BLOCK_RANGE - 1n : head;
    const logs = await publicClient.getLogs({ address: [config.escrow, config.registry], fromBlock: from, toBlock: to });
    for (const log of logs) {
      const ev = decode(log);
      if (!ev || log.blockNumber === null || log.transactionHash === null) continue;
      const args = jsonSafe(ev.args);
      const doc: EventDoc = {
        _id: `${log.transactionHash}:${log.logIndex}`,
        name: ev.eventName,
        address: log.address,
        args,
        agreementId: typeof args.id === "string" ? args.id : undefined,
        milestone: args.milestone !== undefined ? Number(args.milestone) : undefined,
        block: Number(log.blockNumber),
        logIndex: Number(log.logIndex),
        tx: log.transactionHash,
        time: await timeOf(log.blockNumber),
      };
      const res = await col.events().updateOne({ _id: doc._id }, { $setOnInsert: { ...doc, reacted: false } }, { upsert: true });
      if (res.upsertedCount) stored++;
      const row = res.upsertedCount ? { reactTries: 0 } : await col.events().findOne({ _id: doc._id, reacted: false }, { projection: { reactTries: 1 } });
      if (!row) continue;
      try {
        await react(doc);
        await col.events().updateOne({ _id: doc._id }, { $set: { reacted: true } });
      } catch (e) {
        // a failed reaction must not be lost: keep the cursor where it is and try this window again (up to 5 times)
        const tries = (row.reactTries ?? 0) + 1;
        const message = (e as Error).message;
        await col.events().updateOne({ _id: doc._id }, { $set: tries >= 5 ? { reacted: true, reactTries: tries, reactError: message } : { reactTries: tries } });
        if (tries < 5) throw new Error(`reacting to ${doc.name} failed (try ${tries}): ${message}`);
        console.error(`[indexer] giving up on ${doc.name} ${doc._id}: ${message}`);
      }
    }
    await col.state().updateOne({ _id: CURSOR }, { $set: { block: Number(to), at: new Date() } }, { upsert: true });
    from = to + 1n;
  }
  return stored;
}

async function react(ev: EventDoc) {
  const id = ev.agreementId as Hex | undefined;
  if (!id) return;
  const key = `${id}:${ev.milestone}`;
  switch (ev.name) {
    case "MilestoneFunded":
      await col.active().updateOne(
        { _id: key },
        { $set: { agreementId: id, milestone: ev.milestone!, updatedAt: new Date() } },
        { upsert: true },
      );
      break;
    case "Paid":
    case "Refunded":
      await col.active().deleteOne({ _id: key });
      break;
    case "WorkSubmitted": {
      if (Number(ev.args.state) !== STATE.Submitted) return; // frozen agreements go straight to the arbiter
      const attempt = Number(ev.args.attempt);
      const m = ev.milestone!;
      const agreement = await readAgreement(id);
      const mine = await localVerifiers();
      for (const v of mine) {
        if (!agreement.panel.includes(v.vid)) continue;
        await enqueue(`verify:${id}:${m}:${attempt}:${v.vid}`, "verify", {
          agreementId: id,
          milestone: m,
          attempt,
          verifierId: v.vid,
          role: v.role,
        });
      }
      break;
    }
    case "AttemptTallied": {
      const shopper = await col.shoppers().findOne({ _id: id });
      if (shopper && !shopper.revealed) {
        await enqueue(`audit:${id}:${ev.milestone}:${ev.args.attempt}`, "audit", { agreementId: id, milestone: ev.milestone });
      }
      break;
    }
  }
}
