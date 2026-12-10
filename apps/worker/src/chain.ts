import type { Address, Hex } from "viem";
import { escrowAbi, registryAbi, familyName, KIND } from "@paycheck/shared";
import { publicClient, addressOf } from "./clients";
import { config, ROLES, roleProblem, type Role } from "./config";

export type AgreementView = Awaited<ReturnType<typeof readAgreement>>;
export type MilestoneView = Awaited<ReturnType<typeof readMilestone>>;

export async function readAgreement(id: Hex) {
  const a = await publicClient.readContract({ address: config.escrow, abi: escrowAbi, functionName: "getAgreement", args: [id] });
  return { ...a, panel: a.verifierIds.slice(0, a.verifierCount).map(Number) };
}

export async function readMilestone(id: Hex, m: number) {
  return publicClient.readContract({ address: config.escrow, abi: escrowAbi, functionName: "getMilestone", args: [id, BigInt(m)] });
}

export async function readVote(id: Hex, m: number, attempt: number, slot: number) {
  return publicClient.readContract({
    address: config.escrow,
    abi: escrowAbi,
    functionName: "getVote",
    args: [id, BigInt(m), BigInt(attempt), BigInt(slot)],
  });
}

export interface LocalVerifier {
  role: Role;
  pk: Hex;
  address: Address;
  vid: number;
  kind: number;
  family: string;
}

let cached: LocalVerifier[] | null = null;
let cachedAt = 0;

/** The verifier keys this worker holds, resolved to their on-chain verifier ids. */
export async function localVerifiers(refresh = false): Promise<LocalVerifier[]> {
  if (cached && !refresh && Date.now() - cachedAt < 60_000) return cached;
  const out: LocalVerifier[] = [];
  for (const role of ROLES) {
    const pk = config.keys[role];
    if (!pk) continue;
    const problem = roleProblem(role);
    if (problem) {
      console.warn(`[verifiers] ${role} will not vote: ${problem}`);
      continue;
    }
    const address = addressOf(pk);
    const [vid, kind, revoked] = await publicClient.readContract({
      address: config.registry,
      abi: registryAbi,
      functionName: "voter",
      args: [address],
    });
    if (vid === 0) {
      console.warn(`[verifiers] ${role} key ${address} is not registered; run make register-verifiers`);
      continue;
    }
    if (revoked) console.warn(`[verifiers] ${role} (#${vid}) is revoked and will not vote`);
    const v = await publicClient.readContract({ address: config.registry, abi: registryAbi, functionName: "getVerifier", args: [vid] });
    out.push({ role, pk, address, vid, kind, family: familyName(v.family) });
  }
  if (!out.some((v) => v.kind === KIND.Runner)) console.warn("[verifiers] no runner key registered");
  cached = out;
  cachedAt = Date.now();
  return out;
}

/** Make viem results JSON-safe for MongoDB: bigint → decimal string. */
export function jsonSafe<T>(value: T): any {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(jsonSafe);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, jsonSafe(v)]));
  }
  return value;
}

export const nowSec = () => Math.floor(Date.now() / 1000);

/** The latest block's timestamp. Deadlines are judged by block time, not this machine's clock. */
export async function chainNow(): Promise<number> {
  return Number((await publicClient.getBlock({ blockTag: "latest" })).timestamp);
}
