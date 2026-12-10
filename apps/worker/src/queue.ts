import { col as dbCol, type JobDoc } from "./db";

const col = () => dbCol.jobs();

const LEASE_MS = 3 * 60_000;

/** Add a job once. Re-enqueueing the same id is a no-op, which makes event replays safe. */
export async function enqueue(id: string, kind: JobDoc["kind"], payload: Record<string, any>, runAt = new Date()) {
  const now = new Date();
  await col().updateOne(
    { _id: id },
    { $setOnInsert: { kind, payload, status: "pending", runAt, tries: 0, createdAt: now, updatedAt: now } },
    { upsert: true },
  );
}

/** Lease the next due job. Jobs whose lease expired (a crashed worker) are picked up again. */
export async function claim(kinds: JobDoc["kind"][]): Promise<JobDoc | null> {
  const now = new Date();
  return col().findOneAndUpdate(
    {
      kind: { $in: kinds },
      $or: [{ status: "pending", runAt: { $lte: now } }, { status: "running", leaseUntil: { $lt: now } }],
    },
    { $set: { status: "running", leaseUntil: new Date(now.getTime() + LEASE_MS), updatedAt: now }, $inc: { tries: 1 } },
    { sort: { runAt: 1 }, returnDocument: "after" },
  );
}

/** A running job calls this every minute so a crashed worker's job is picked up again within LEASE_MS. */
export async function heartbeat(id: string) {
  await col().updateOne({ _id: id, status: "running" }, { $set: { leaseUntil: new Date(Date.now() + LEASE_MS) } });
}

export async function done(id: string, note?: string) {
  await col().updateOne({ _id: id }, { $set: { status: "done", note, updatedAt: new Date() }, $unset: { leaseUntil: "" } });
}

/** Put a job back to sleep without counting a try. `patch` merges fields into its payload. */
export async function later(id: string, delayMs: number, note?: string, patch: Record<string, unknown> = {}) {
  const fields = Object.fromEntries(Object.entries(patch).map(([k, v]) => [`payload.${k}`, v]));
  await col().updateOne(
    { _id: id },
    {
      $set: { status: "pending", runAt: new Date(Date.now() + delayMs), note, updatedAt: new Date(), ...fields },
      $inc: { tries: -1 },
      $unset: { leaseUntil: "" },
    },
  );
}

export async function retry(id: string, error: string, tries: number, maxTries = 6) {
  const status = tries >= maxTries ? "failed" : "pending";
  const backoff = Math.min(5 * 60_000, 5_000 * 2 ** tries);
  await col().updateOne(
    { _id: id },
    {
      $set: { status, lastError: error.slice(0, 2000), runAt: new Date(Date.now() + backoff), updatedAt: new Date() },
      $unset: { leaseUntil: "" },
    },
  );
}
