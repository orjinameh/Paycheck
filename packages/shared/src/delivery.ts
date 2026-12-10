import { parseGithubRepo } from "./spec";

/**
 * What a developer hands in with each submission. Its keccak256 (canonical JSON) is the deliveryHash the
 * developer signs; the commit is also stored on-chain, so the manifest cannot point anywhere else.
 */
export const DELIVERY_SCHEMA = "paycheck.delivery/v1" as const;

export interface DeliveryManifest {
  schema: typeof DELIVERY_SCHEMA;
  /** Where the commit lives: the spec's repo or a public fork of it. */
  repo: string;
  commit: string;
  note?: string;
}

export function validateDelivery(input: unknown): { ok: true; delivery: DeliveryManifest } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const d = input as DeliveryManifest;
  if (!d || typeof d !== "object") return { ok: false, errors: ["delivery must be an object"] };
  if (d.schema !== DELIVERY_SCHEMA) errors.push(`schema: must be "${DELIVERY_SCHEMA}"`);
  if (typeof d.repo !== "string" || !parseGithubRepo(d.repo)) errors.push("repo: must be https://github.com/owner/repo");
  if (typeof d.commit !== "string" || !/^[0-9a-f]{40}$/.test(d.commit)) errors.push("commit: 40-character lowercase commit SHA");
  if (d.note !== undefined && (typeof d.note !== "string" || d.note.length > 1000)) errors.push("note: up to 1000 characters");
  const extra = Object.keys(d).filter((k) => !["schema", "repo", "commit", "note"].includes(k));
  if (extra.length) errors.push(`unknown fields: ${extra.join(", ")}`);
  return errors.length ? { ok: false, errors } : { ok: true, delivery: d };
}
