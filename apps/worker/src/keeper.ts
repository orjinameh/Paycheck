import type { Hex } from "viem";
import { escrowAbi, STATE } from "@paycheck/shared";
import { send } from "./clients";
import { chainNow, readMilestone } from "./chain";
import { config } from "./config";
import { col } from "./db";

const DISPUTE_WINDOW = 3 * 86_400;

/**
 * Nobody has to be online for money to move. Each pass looks at every open milestone and sends whichever
 * permissionless call is due: finalizeAttempt, release, settleTimeout or reclaim. All of them are open to anyone
 * and can only send money to where the contract already decided; the keeper key cannot redirect anything.
 */
export async function sweep(): Promise<number> {
  const key = config.keys.keeper;
  if (!key) return 0;
  const now = await chainNow();
  let sent = 0;
  for (const row of await col.active().find({}).toArray()) {
    const id = row.agreementId as Hex;
    const m = row.milestone;
    try {
      const ms = await readMilestone(id, m);
      const s = ms.state;
      if (s === STATE.Paid || s === STATE.Refunded) {
        await col.active().deleteOne({ _id: row._id });
        continue;
      }
      let fn: "finalizeAttempt" | "release" | "settleTimeout" | "reclaim" | null = null;
      if (s === STATE.Submitted && now > Number(ms.revealDeadline)) fn = "finalizeAttempt";
      else if (s === STATE.Passed && now > Number(ms.vetoUntil)) fn = "release";
      else if (s === STATE.Review && now > Number(ms.reviewUntil)) fn = "settleTimeout";
      else if (s === STATE.Open && now > Number(ms.deadline)) fn = "reclaim";
      else if (s === STATE.Failed && now > Math.max(Number(ms.failedAt) + DISPUTE_WINDOW, Number(ms.deadline))) fn = "reclaim";
      if (!fn) continue;
      // a secret-shopper job must reach its audit reveal before it can be paid out or refunded
      if (fn !== "finalizeAttempt" && (await col.shoppers().findOne({ _id: id, revealed: false }))) continue;
      await send(key, { address: config.escrow, abi: escrowAbi, functionName: fn, args: [id, BigInt(m)] });
      sent++;
      console.log(`[keeper] ${fn} ${id.slice(0, 10)}…#${m}`);
    } catch (e) {
      console.warn(`[keeper] ${row._id}: ${(e as Error).message}`);
    }
  }
  return sent;
}
