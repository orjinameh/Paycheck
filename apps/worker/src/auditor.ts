import { parseSignature, type Hex } from "viem";
import {
  agreementIdOf,
  auditCommitmentOf,
  canonicalize,
  commitToBytes20,
  DELIVERY_SCHEMA,
  escrowAbi,
  fundingTotal,
  fundingTypedData,
  hashJson,
  parseGithubRepo,
  randomBytes32,
  STATE,
  termsTypedData,
  validateSpec,
  type AcceptanceSpec,
  type DeliveryManifest,
  type Terms,
} from "@paycheck/shared";
import { addressOf, send, walletFor } from "./clients";
import { localVerifiers, nowSec, readMilestone } from "./chain";
import { config } from "./config";
import { col, type JobDoc } from "./db";
import { done, later } from "./queue";

/**
 * Audit job: after a shopper job is tallied, the auditor (the only key the contract accepts for this) reveals
 * what the right answer was. Wrong Pass/Fail votes lose their locked bond; then the job pays or refunds.
 */
export async function handleAudit(job: JobDoc): Promise<void> {
  const id = job.payload.agreementId as Hex;
  const m = Number(job.payload.milestone);
  const shopper = await col.shoppers().findOne({ _id: id });
  if (!shopper || shopper.revealed) return done(job._id, "nothing to audit");
  if (!config.keys.auditor) throw new Error("AUDITOR_KEY is not set");
  const ms = await readMilestone(id, m);
  if (ms.state === STATE.Paid || ms.state === STATE.Refunded) {
    await col.shoppers().updateOne({ _id: id }, { $set: { revealed: true } });
    return done(job._id, "already settled");
  }
  const ready = ms.tallied && (ms.state === STATE.Passed || ms.state === STATE.Failed || ms.state === STATE.Review);
  if (!ready) return later(job._id, 10_000, "waiting for the tally");
  const tx = await send(config.keys.auditor, {
    address: config.escrow,
    abi: escrowAbi,
    functionName: "revealAudit",
    args: [id, BigInt(m), shopper.good, shopper.salt as Hex],
  });
  await col.shoppers().updateOne({ _id: id }, { $set: { revealed: true, revealTx: tx.hash } });
  return done(job._id, `audit revealed: the delivery was ${shopper.good ? "good" : "bad"}`);
}

/**
 * Open one secret-shopper job: a normal-looking agreement from fresh keys, funded and submitted like any other,
 * whose correct answer (good or bad) is committed on-chain and known only to the auditor. 0.05 tUSD8 by default.
 */
export async function createShopper(opts: { spec: AcceptanceSpec; commit: string; good: boolean; amount?: bigint }): Promise<{ id: Hex }> {
  const { shopperClient, shopperDev } = config.keys;
  if (!shopperClient || !shopperDev) throw new Error("SHOPPER_CLIENT_KEY and SHOPPER_DEV_KEY are required (make keys)");
  if (!config.arbiter) throw new Error("ARBITER_ADDRESS is required");
  const checked = validateSpec(opts.spec);
  if (!checked.ok) throw new Error(`spec: ${checked.errors[0]}`);
  const gh = parseGithubRepo(opts.spec.repo.url)!;

  const panel = (await localVerifiers()).map((v) => v.vid);
  if (panel.length < 2) throw new Error("the worker needs at least the runner and one reviewer registered and ready");
  const client = addressOf(shopperClient);
  const developer = addressOf(shopperDev);
  const auditSalt = randomBytes32();
  const now = nowSec();
  const terms: Terms = {
    client,
    developer,
    payee: developer,
    arbiter: config.arbiter,
    specHash: hashJson(opts.spec),
    auditCommitment: auditCommitmentOf(client, opts.good, auditSalt),
    devAgentId: 0n,
    verifierIds: panel,
    amounts: [opts.amount ?? 50_000n],
    deadlines: [BigInt(now + 6 * 3600)],
    vetoBase: 120n,
    commitWindow: 1200n,
    revealWindow: 600n,
    salt: randomBytes32(),
  };
  const id = agreementIdOf(terms, config.escrow);
  const delivery: DeliveryManifest = { schema: DELIVERY_SCHEMA, repo: `https://github.com/${gh.owner}/${gh.repo}`, commit: opts.commit };
  const deliveryHash = hashJson(delivery);

  const devSig = await walletFor(shopperDev).signTypedData(termsTypedData(terms, config.escrow));
  const validBefore = BigInt(now + 3600);
  const fundSig = await walletFor(shopperClient).signTypedData(
    fundingTypedData(config.token, { from: client, to: config.escrow, value: fundingTotal(terms.amounts), validAfter: 0n, validBefore, nonce: id }),
  );
  const { r, s, v, yParity } = parseSignature(fundSig);

  // stored before anything is sent, so the indexer sees it the moment the first event arrives
  await col.specs().updateOne({ _id: terms.specHash }, { $setOnInsert: { spec: opts.spec, canonical: canonicalize(opts.spec), createdAt: new Date() } }, { upsert: true });
  await col.deliveries().updateOne({ _id: deliveryHash }, { $setOnInsert: { delivery, createdAt: new Date() } }, { upsert: true });
  await col.shoppers().insertOne({ _id: id, good: opts.good, salt: auditSalt, repo: delivery.repo, commit: opts.commit, revealed: false, createdAt: new Date() });

  await send(shopperClient, {
    address: config.escrow,
    abi: escrowAbi,
    functionName: "createAgreement",
    args: [terms, devSig, { validAfter: 0n, validBefore, v: Number(v ?? 27n + BigInt(yParity)), r, s }],
  });
  await send(shopperDev, {
    address: config.escrow,
    abi: escrowAbi,
    functionName: "submitWork",
    args: [id, 0n, commitToBytes20(opts.commit), deliveryHash, "0x"],
  });
  return { id };
}
