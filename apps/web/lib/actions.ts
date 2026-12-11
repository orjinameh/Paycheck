import { getAddress, isAddress, parseSignature, verifyTypedData as verifyTypedDataLocal, type Address, type Hex } from "viem";
import {
  agreementIdOf,
  canonicalize,
  commitToBytes20,
  escrowAbi,
  fundingTotal,
  fundingTypedData,
  hashJson,
  identityAbi,
  parseGithubRepo,
  randomBytes32,
  registryAbi,
  STATE,
  submissionTypedData,
  termsFromJson,
  termsToJson,
  termsTypedData,
  usd8Abi,
  validateDelivery,
  validateSpec,
  ZERO_ADDRESS,
  formatUsd8,
  type AcceptanceSpec,
  type Terms,
  type TermsJson,
} from "@paycheck/shared";
import { chainNow, publicClient, relay } from "./chain";
import { cfg, MAX_TOTAL, MAX_WINDOW, MIN_AMOUNT, MIN_WINDOW } from "./config";
import { col, type EventRow } from "./db";
import { assertPublicCommit } from "./github";
import { HttpError, plain } from "./http";
import { listVerifiers } from "./verifiers";
import { KIND_REVIEWER, KIND_RUNNER } from "./labels";

const HEX_SIG = /^0x[0-9a-fA-F]{130,}$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;

export interface TermsInput {
  client: string;
  developer: string;
  payee?: string;
  arbiter?: string;
  devAgentId?: string | number;
  verifierIds?: number[];
  /** token base units (6 decimals) as integer strings */
  amounts: (string | number)[];
  /** unix seconds */
  deadlines: (string | number)[];
  vetoBase?: string | number;
  commitWindow?: string | number;
  revealWindow?: string | number;
  salt?: Hex;
  auditCommitment?: Hex;
}

export const parseJobId = (id: string): Hex => {
  if (!HASH.test(id)) throw new HttpError(400, "A job id is a 66-character hex string starting with 0x.");
  return id.toLowerCase() as Hex;
};

const asBig = (v: unknown, name: string): bigint => {
  try {
    return BigInt(v as string);
  } catch {
    throw new HttpError(400, `${name} must be a whole number.`);
  }
};

function wallet(v: unknown, name: string): Address {
  if (typeof v !== "string" || !isAddress(v, { strict: false })) throw new HttpError(400, `${name} must be a wallet address (0x followed by 40 hex characters).`);
  const a = getAddress(v);
  if (a === ZERO_ADDRESS) throw new HttpError(400, `${name} cannot be the zero address.`);
  return a;
}

/** The runner plus up to two reviewers from different families. Used when the caller does not pick a panel. */
export async function defaultPanel(): Promise<number[]> {
  const all = (await listVerifiers()).filter((v) => v.eligible && !v.revoked);
  const runner = all.find((v) => v.kind === KIND_RUNNER);
  const seen = new Set<string>();
  const reviewers = all.filter((v) => v.kind === KIND_REVIEWER && v.family !== "rubber-stamp" && !seen.has(v.family) && seen.add(v.family)).slice(0, 2);
  return [...(runner ? [runner.vid] : []), ...reviewers.map((r) => r.vid)];
}

async function normalize(input: TermsInput, spec: AcceptanceSpec): Promise<Terms> {
  const client = wallet(input.client, "The client");
  const developer = wallet(input.developer, "The developer");
  const payee = input.payee ? wallet(input.payee, "The payee") : developer;
  const arbiter = wallet(input.arbiter || cfg.arbiter, "The arbiter");
  if (client === developer || client === payee) throw new HttpError(400, "The client and the developer must be different wallets. Use two wallets.");
  if (arbiter === client || arbiter === developer || arbiter === payee) throw new HttpError(400, "The arbiter must be a fourth, independent wallet.");
  const approved = await publicClient.readContract({ address: cfg.escrow, abi: escrowAbi, functionName: "approvedArbiter", args: [arbiter] });
  if (!approved) throw new HttpError(422, "That arbiter is not on the approved list. Use the arbiter set at deployment.");

  const n = spec.milestones.length;
  if (input.amounts.length !== n || input.deadlines.length !== n) throw new HttpError(400, `The spec has ${n} milestone${n === 1 ? "" : "s"}; give one amount and one deadline for each.`);
  const amounts = input.amounts.map((a, i) => asBig(a, `Amount ${i + 1}`));
  amounts.forEach((a, i) => {
    if (a < MIN_AMOUNT) throw new HttpError(400, `Milestone ${i + 1} must pay at least ${formatUsd8(MIN_AMOUNT)} tUSD8.`);
  });
  if (amounts.reduce((s, a) => s + a, 0n) > MAX_TOTAL) throw new HttpError(400, `The testnet caps a job at ${formatUsd8(MAX_TOTAL)} tUSD8.`);
  const now = await chainNow();
  const deadlines = input.deadlines.map((d, i) => {
    const t = asBig(d, `Deadline ${i + 1}`);
    if (t < BigInt(now + 120)) throw new HttpError(400, `Milestone ${i + 1}'s deadline must be at least a couple of minutes from now.`);
    if (t > BigInt(now + 365 * 86_400)) throw new HttpError(400, `Milestone ${i + 1}'s deadline must be within a year.`);
    return t;
  });
  const win = (v: unknown, fallback: number, name: string) => {
    const w = asBig(v ?? fallback, name);
    if (w < BigInt(MIN_WINDOW) || w > BigInt(MAX_WINDOW)) throw new HttpError(400, `${name} must be between 1 minute and 7 days.`);
    return w;
  };

  const panel = (input.verifierIds?.length ? input.verifierIds : await defaultPanel()).map(Number);
  if (panel.length < 2 || panel.length > 4 || new Set(panel).size !== panel.length || panel.some((v) => !Number.isInteger(v) || v < 1))
    throw new HttpError(400, "Pick 2 to 4 different verifiers: the runner and at least one reviewer.");
  const infos = await publicClient.multicall({
    allowFailure: false,
    contracts: panel.map((vid) => ({ address: cfg.registry, abi: registryAbi, functionName: "panelInfo", args: [vid] }) as const),
  });
  const families = new Set<string>();
  let reviewers = 0;
  infos.forEach(([owner, voteKey, kind, family, eligible], i) => {
    if (!eligible) throw new HttpError(422, `Verifier #${panel[i]} is not eligible right now (revoked, or its bond is too low).`);
    if ([client, developer, payee, arbiter].some((p) => p === owner || p === voteKey)) throw new HttpError(422, `Verifier #${panel[i]} is controlled by one of the parties and cannot judge this job.`);
    if (kind === KIND_REVIEWER) {
      reviewers++;
      if (families.has(family)) throw new HttpError(422, "Two reviewers on the panel come from the same model family. Use reviewers from different families.");
      families.add(family);
    }
  });
  if (!reviewers) throw new HttpError(422, "The panel needs at least one model reviewer.");

  const devAgentId = asBig(input.devAgentId ?? 0, "The developer agent id");
  if (devAgentId !== 0n) {
    const agentWallet = await publicClient.readContract({ address: cfg.identity, abi: identityAbi, functionName: "getAgentWallet", args: [devAgentId] });
    if (agentWallet.toLowerCase() !== payee.toLowerCase()) throw new HttpError(422, "The payee must be the agent's registered wallet.");
  }

  return {
    client,
    developer,
    payee,
    arbiter,
    specHash: hashJson(spec),
    auditCommitment: input.auditCommitment && HASH.test(input.auditCommitment) ? input.auditCommitment : randomBytes32(),
    devAgentId,
    verifierIds: panel,
    amounts,
    deadlines,
    vetoBase: win(input.vetoBase, 3600, "The veto window"),
    commitWindow: win(input.commitWindow, 3600, "The commit window"),
    revealWindow: win(input.revealWindow, 3600, "The reveal window"),
    salt: input.salt && HASH.test(input.salt) ? input.salt : randomBytes32(),
  };
}

/** viem's verifyTypedData generics reject spread typed-data objects; the arguments are checked by the builders that make them. */
const verifyTyped = async (args: any): Promise<boolean> => {
  // An ordinary wallet signature is checked locally, with no network call. Only when that fails (a smart-contract
  // wallet) does it ask the chain, which keeps the common path fast on a slow RPC.
  try {
    if (await (verifyTypedDataLocal as any)(args)) return true;
  } catch {
    /* fall through to the on-chain check */
  }
  return publicClient.verifyTypedData(args);
};

const exists = async (id: Hex) => (await publicClient.readContract({ address: cfg.escrow, abi: escrowAbi, functionName: "getAgreement", args: [id] })).client !== ZERO_ADDRESS;

/** Store a job draft: the spec and the exact terms both sides will sign. Its id is the EIP-712 hash of the terms. */
export async function createDraft(input: { spec: unknown; terms: TermsInput }) {
  const checked = validateSpec(input.spec);
  if (!checked.ok) throw new HttpError(400, "The acceptance spec has problems.", checked.errors);
  if (!input.terms || typeof input.terms !== "object") throw new HttpError(400, "terms are required.");
  const terms = await normalize(input.terms, checked.spec);
  const id = agreementIdOf(terms, cfg.escrow).toLowerCase() as Hex;
  if (await exists(id)) throw new HttpError(409, "A job with exactly these terms already exists.");
  await (await col("specs")).updateOne({ _id: terms.specHash.toLowerCase() as any }, { $setOnInsert: { spec: checked.spec, canonical: canonicalize(checked.spec), createdAt: new Date() } }, { upsert: true });
  await (await col("drafts")).updateOne({ _id: id as any }, { $setOnInsert: { terms: termsToJson(terms), status: "draft", createdAt: new Date() } }, { upsert: true });
  return { id, url: `${cfg.appUrl}/j/${id}`, total: fundingTotal(terms.amounts).toString(), typedData: { terms: plain(termsTypedData(terms, cfg.escrow)) } };
}

async function draftOf(id: Hex) {
  const d = await (await col<any>("drafts")).findOne({ _id: id });
  if (!d) throw new HttpError(404, "No draft with that id. Either it is already on-chain or the link is wrong.");
  return d as { _id: Hex; terms: TermsJson; devSig?: Hex; status: string };
}

/** The developer's EIP-712 signature over the terms (ERC-1271 wallets work too). */
export async function saveTermsSignature(id: Hex, signature: Hex) {
  if (!HEX_SIG.test(signature)) throw new HttpError(400, "That does not look like a signature.");
  const draft = await draftOf(id);
  if (draft.status === "created") throw new HttpError(409, "This job is already funded.");
  const terms = termsFromJson(draft.terms);
  const ok = await verifyTyped({ address: terms.developer, ...termsTypedData(terms, cfg.escrow), signature });
  if (!ok) throw new HttpError(422, "That signature is not from the developer wallet for these exact terms.");
  await (await col("drafts")).updateOne({ _id: id as any }, { $set: { devSig: signature, devSignedAt: new Date() } });
  return { ok: true };
}

/** What the client signs to fund the job: an EIP-3009 authorization whose nonce is the job id. */
export async function fundingTypedDataFor(id: Hex, validBefore?: number) {
  const draft = await draftOf(id);
  const terms = termsFromJson(draft.terms);
  const now = await chainNow();
  const vb = BigInt(validBefore ?? now + 3600);
  return plain(fundingTypedData(cfg.token, { from: terms.client, to: cfg.escrow, value: fundingTotal(terms.amounts), validAfter: 0n, validBefore: vb, nonce: id }));
}

/** Check the client's authorization, then create the job on-chain from the relayer (the client pays no gas). */
export async function fundJob(id: Hex, input: { signature: Hex; validBefore: string | number; validAfter?: string | number }) {
  if (!HEX_SIG.test(input.signature)) throw new HttpError(400, "That does not look like a signature.");
  const draft = await draftOf(id);
  if (draft.status === "created") throw new HttpError(409, "This job is already funded.");
  if (!draft.devSig) throw new HttpError(409, "The developer has not signed the terms yet.");
  const terms = termsFromJson(draft.terms);
  const total = fundingTotal(terms.amounts);
  const validAfter = asBig(input.validAfter ?? 0, "validAfter");
  const validBefore = asBig(input.validBefore, "validBefore");
  const typed = fundingTypedData(cfg.token, { from: terms.client, to: cfg.escrow, value: total, validAfter, validBefore, nonce: id });
  // The three checks are independent, so run them together: three slow round trips become one.
  const [chainTime, ok, balance] = await Promise.all([
    chainNow(),
    verifyTyped({ address: terms.client, ...typed, signature: input.signature }),
    publicClient.readContract({ address: cfg.token, abi: usd8Abi, functionName: "balanceOf", args: [terms.client] }),
  ]);
  if (validBefore <= BigInt(chainTime) + 120n) throw new HttpError(400, "The authorization expires too soon. Sign it again.");
  if (!ok) throw new HttpError(422, "That signature is not from the client wallet for this job and amount.");
  if (balance < total) throw new HttpError(422, `The client wallet holds ${formatUsd8(balance)} tUSD8 but the job needs ${formatUsd8(total)} (the amounts plus the 1% fee).`);
  const { r, s, v, yParity } = parseSignature(input.signature);
  const txHash = await relay({
    address: cfg.escrow,
    abi: escrowAbi,
    functionName: "createAgreement",
    args: [terms, draft.devSig, { validAfter, validBefore, v: Number(v ?? 27n + BigInt(yParity)), r, s }],
  });
  await (await col("drafts")).updateOne({ _id: id as any }, { $set: { status: "created", createTx: txHash } });
  return { txHash, url: `${cfg.appUrl}/j/${id}` };
}

async function currentMilestone(id: Hex, m: number) {
  if (!Number.isInteger(m) || m < 0) throw new HttpError(400, "milestone must be a whole number starting at 0.");
  const a = await publicClient.readContract({ address: cfg.escrow, abi: escrowAbi, functionName: "getAgreement", args: [id] });
  if (a.client === ZERO_ADDRESS) throw new HttpError(404, "That job is not on-chain yet. It needs to be signed and funded first.");
  if (m >= a.milestoneCount) throw new HttpError(404, `That job has ${a.milestoneCount} milestone${a.milestoneCount === 1 ? "" : "s"}.`);
  const ms = await publicClient.readContract({ address: cfg.escrow, abi: escrowAbi, functionName: "getMilestone", args: [id, BigInt(m)] });
  return { a, ms };
}

/** The typed data a developer signs to submit a commit. The attempt number comes from the chain, so a signature cannot be replayed. */
export async function submissionTypedDataFor(id: Hex, m: number, deliveryInput: unknown) {
  const d = validateDelivery(deliveryInput);
  if (!d.ok) throw new HttpError(400, "The delivery is invalid.", d.errors);
  const { ms } = await currentMilestone(id, m);
  const attempt = BigInt(ms.attempt) + 1n;
  const commit = commitToBytes20(d.delivery.commit);
  const deliveryHash = hashJson(d.delivery);
  return { attempt: attempt.toString(), deliveryHash, typedData: plain(submissionTypedData(cfg.escrow, { agreementId: id, milestone: BigInt(m), attempt, commit, deliveryHash })), delivery: d.delivery };
}

/** Verify the developer's signature and the commit, then submit from the relayer (the developer pays no gas). */
export async function submitWork(id: Hex, m: number, deliveryInput: unknown, signature: Hex) {
  if (!HEX_SIG.test(signature)) throw new HttpError(400, "That does not look like a signature.");
  const d = validateDelivery(deliveryInput);
  if (!d.ok) throw new HttpError(400, "The delivery is invalid.", d.errors);
  const { a, ms } = await currentMilestone(id, m);
  if (ms.state !== STATE.Open && ms.state !== STATE.Failed) throw new HttpError(409, "This milestone is not waiting for a submission.");
  if (BigInt(await chainNow()) > ms.deadline) throw new HttpError(409, "This milestone's deadline has passed.");
  if (ms.attempt >= 5) throw new HttpError(409, "This milestone has used all 5 attempts.");
  const attempt = BigInt(ms.attempt) + 1n;
  const commit = commitToBytes20(d.delivery.commit);
  const deliveryHash = hashJson(d.delivery);
  const ok = await verifyTyped({
    address: a.developer,
    ...submissionTypedData(cfg.escrow, { agreementId: id, milestone: BigInt(m), attempt, commit, deliveryHash }),
    signature,
  });
  if (!ok) throw new HttpError(422, "That signature is not from the developer wallet for this commit and attempt.");
  const gh = parseGithubRepo(d.delivery.repo)!;
  await assertPublicCommit(gh.owner, gh.repo, d.delivery.commit);
  await (await col("deliveries")).updateOne({ _id: deliveryHash.toLowerCase() as any }, { $setOnInsert: { delivery: d.delivery, createdAt: new Date() } }, { upsert: true });
  const txHash = await relay({ address: cfg.escrow, abi: escrowAbi, functionName: "submitWork", args: [id, BigInt(m), commit, deliveryHash, signature] });
  return { txHash, attempt: attempt.toString() };
}

/** A published evidence report plus the checks that tie it to the chain. Unrevealed reports are never served. */
export async function getReport(hash: string) {
  if (!HASH.test(hash)) throw new HttpError(400, "A report hash is a 66-character hex string starting with 0x.");
  const key = hash.toLowerCase();
  const doc = await (await col<any>("reports")).findOne({ _id: key });
  if (!doc || !doc.public) throw new HttpError(404, "No published report has that hash. A report appears once its verifier reveals the verdict.");
  const ev = await (await col<EventRow>("events")).findOne({ name: "VerdictRevealed", agreementId: doc.agreementId, "args.evidenceHash": key });
  const recomputed = hashJson(doc.report);
  return plain({
    hash: key,
    report: doc.report,
    canonical: doc.canonical,
    recomputed,
    hashMatches: recomputed === key,
    revealedOnChain: ev ? { tx: ev.tx, block: ev.block, time: ev.time, verdict: ev.args.verdict, verifierId: ev.args.verifierId, attempt: ev.args.attempt } : null,
  });
}

const FEED = ["AgreementCreated", "WorkSubmitted", "VerdictRevealed", "AttemptTallied", "Paid", "Refunded", "VerdictOverturned", "ShopperFailed", "AuditRevealed", "Vetoed", "Disputed", "Ruled", "MissedReveal"];

export async function recentEvents(limit = 14): Promise<EventRow[]> {
  return (await col<EventRow>("events")).find({ name: { $in: FEED } }).sort({ block: -1, logIndex: -1 }).limit(limit).toArray();
}

export async function stats() {
  const events = await col<EventRow>("events");
  const count = (name: string) => events.countDocuments({ name });
  const [created, revealed, overturned, shopperFails, audits, paidDocs, refundDocs] = await Promise.all([
    count("AgreementCreated"),
    count("VerdictRevealed"),
    count("VerdictOverturned"),
    count("ShopperFailed"),
    count("AuditRevealed"),
    events.find({ name: "Paid" }).project({ "args.amount": 1 }).toArray(),
    events.find({ name: "Refunded" }).project({ "args.amount": 1 }).toArray(),
  ]);
  const sum = (rows: any[]) => rows.reduce((s, d) => s + BigInt(d.args?.amount ?? 0), 0n);
  return plain({ created, revealed, overturned, shopperFails, audits, paid: sum(paidDocs), refunded: sum(refundDocs), verifiers: (await listVerifiers().catch(() => [])).length });
}
