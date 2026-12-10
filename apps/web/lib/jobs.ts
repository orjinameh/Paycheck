import type { Hex } from "viem";
import { escrowAbi, STATE, ZERO_ADDRESS, fundingTotal, termsToJson, type AcceptanceSpec, type TermsJson } from "@paycheck/shared";
import { publicClient, chainNow } from "./chain";
import { cfg } from "./config";
import { col, type EventRow } from "./db";
import { plain } from "./http";
import { listVerifiers, type VerifierView } from "./verifiers";

export interface VoteView {
  slot: number;
  vid: number;
  committed: boolean;
  verdict: number;
  evidenceHash: Hex;
  lock: string;
  settled: boolean;
  reportPublic: boolean;
}

export interface MilestoneView {
  index: number;
  amount: string;
  fee: string;
  deadline: number;
  state: number;
  attempt: number;
  commit: string;
  deliveryHash: Hex;
  commits: number;
  reveals: number;
  tallied: boolean;
  lastGreen: boolean;
  disputed: boolean;
  commitDeadline: number;
  revealDeadline: number;
  vetoUntil: number;
  reviewUntil: number;
  failedAt: number;
  votes: VoteView[];
}

export interface JobView {
  id: Hex;
  onChain: boolean;
  /** latest block time; deadlines are judged by this, not by the browser clock */
  now: number;
  offline: { database: boolean; indexer: boolean };
  draft: { terms: TermsJson; devSigned: boolean; status: string; createdAt: string } | null;
  agreement: {
    client: string;
    developer: string;
    payee: string;
    arbiter: string;
    specHash: Hex;
    devAgentId: string;
    vetoBase: number;
    commitWindow: number;
    revealWindow: number;
    aiFrozen: boolean;
    panel: number[];
  } | null;
  spec: AcceptanceSpec | null;
  milestones: MilestoneView[];
  verifiers: Record<number, VerifierView>;
  events: EventRow[];
  total: string;
}

const escrow = () => ({ address: cfg.escrow, abi: escrowAbi }) as const;

/** Everything the job page needs: chain state first, then what the indexer and database add. */
export async function getJob(id: Hex): Promise<JobView> {
  const key = id.toLowerCase() as Hex;
  const [a, now] = await Promise.all([publicClient.readContract({ ...escrow(), functionName: "getAgreement", args: [key] }), chainNow()]);
  const onChain = a.client !== ZERO_ADDRESS;
  let offlineDb = false;

  const safe = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch {
      offlineDb = true;
      return fallback;
    }
  };

  const draftDoc = await safe(async () => (await col<any>("drafts")).findOne({ _id: key }), null);
  const terms: TermsJson | null = draftDoc?.terms ?? null;
  const specHash = (onChain ? a.specHash : terms?.specHash)?.toLowerCase();
  const specDoc = specHash ? await safe(async () => (await col<any>("specs")).findOne({ _id: specHash }), null) : null;

  const panel = onChain ? a.verifierIds.slice(0, a.verifierCount).map(Number) : (terms?.verifierIds ?? []).map(Number);
  const all = await listVerifiers().catch(() => [] as VerifierView[]);
  const verifiers = Object.fromEntries(all.filter((v) => panel.includes(v.vid)).map((v) => [v.vid, v]));

  let milestones: MilestoneView[] = [];
  if (onChain) {
    const n = a.milestoneCount;
    const raw = await publicClient.multicall({
      allowFailure: false,
      contracts: Array.from({ length: n }, (_, m) => ({ ...escrow(), functionName: "getMilestone", args: [key, BigInt(m)] }) as const),
    });
    const voteCalls = raw.flatMap((ms, m) =>
      ms.attempt > 0 ? panel.map((_, slot) => ({ m, slot, call: { ...escrow(), functionName: "getVote", args: [key, BigInt(m), BigInt(ms.attempt), BigInt(slot)] } as const })) : [],
    );
    const votes = voteCalls.length ? await publicClient.multicall({ allowFailure: false, contracts: voteCalls.map((v) => v.call) }) : [];
    const revealed = votes.filter((v) => v.verdict !== 0).map((v) => v.evidenceHash.toLowerCase());
    const publicReports = new Set(
      revealed.length ? (await safe(async () => (await col<any>("reports")).find({ _id: { $in: revealed }, public: true }).project({ _id: 1 }).toArray(), [] as any[])).map((r: any) => r._id) : [],
    );
    milestones = raw.map((ms, m) => ({
      index: m,
      amount: ms.amount.toString(),
      fee: ms.fee.toString(),
      deadline: Number(ms.deadline),
      state: ms.state,
      attempt: ms.attempt,
      commit: ms.commit,
      deliveryHash: ms.deliveryHash,
      commits: ms.commits,
      reveals: ms.reveals,
      tallied: ms.tallied,
      lastGreen: ms.lastGreen,
      disputed: ms.disputed,
      commitDeadline: Number(ms.commitDeadline),
      revealDeadline: Number(ms.revealDeadline),
      vetoUntil: Number(ms.vetoUntil),
      reviewUntil: Number(ms.reviewUntil),
      failedAt: Number(ms.failedAt),
      votes: voteCalls
        .map((vc, i) => ({ vc, v: votes[i] }))
        .filter((x) => x.vc.m === m)
        .map(({ vc, v }) => ({
          slot: vc.slot,
          vid: panel[vc.slot],
          committed: v.committed,
          verdict: v.verdict,
          evidenceHash: v.evidenceHash,
          lock: v.lock.toString(),
          settled: v.settled,
          reportPublic: v.verdict !== 0 && publicReports.has(v.evidenceHash.toLowerCase()),
        })),
    }));
  }

  const events = await safe(async () => (await col<EventRow>("events")).find({ agreementId: key }).sort({ block: 1, logIndex: 1 }).limit(600).toArray(), [] as EventRow[]);
  const cursor = await safe(async () => (await col<any>("state")).findOne({ _id: "indexer" }), null);
  const indexerStale = !cursor?.at || Date.now() - new Date(cursor.at).getTime() > 120_000;

  const total = onChain ? milestones.reduce((s, ms) => s + BigInt(ms.amount) + BigInt(ms.fee), 0n) : terms ? fundingTotal(terms.amounts.map(BigInt)) : 0n;

  return plain({
    id: key,
    onChain,
    now,
    offline: { database: offlineDb, indexer: indexerStale },
    draft: draftDoc ? { terms: draftDoc.terms, devSigned: Boolean(draftDoc.devSig), status: draftDoc.status, createdAt: draftDoc.createdAt } : null,
    agreement: onChain
      ? {
          client: a.client,
          developer: a.developer,
          payee: a.payee,
          arbiter: a.arbiter,
          specHash: a.specHash,
          devAgentId: a.devAgentId,
          vetoBase: Number(a.vetoBase),
          commitWindow: Number(a.commitWindow),
          revealWindow: Number(a.revealWindow),
          aiFrozen: a.aiFrozen,
          panel,
        }
      : null,
    spec: specDoc?.spec ?? null,
    milestones,
    verifiers,
    events,
    total,
  }) as JobView;
}

export const isFinal = (state: number) => state === STATE.Paid || state === STATE.Refunded;
export { termsToJson };
