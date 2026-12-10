import { MongoClient, type Db, type Collection, type Document } from "mongodb";
import { config } from "./config";

/** Collections shared with the web app (apps/web/lib/db.ts uses the same names). */
export interface EventDoc {
  _id: string; // txHash:logIndex
  name: string;
  address: string;
  args: Record<string, unknown>;
  agreementId?: string;
  milestone?: number;
  block: number;
  logIndex: number;
  tx: string;
  time: number;
  /** false until the worker has reacted to the event (queued its jobs); retried on the next pass if that failed */
  reacted?: boolean;
  reactTries?: number;
  reactError?: string;
}

export interface JobDoc {
  _id: string;
  kind: "verify" | "reveal" | "audit";
  payload: Record<string, any>;
  status: "pending" | "running" | "done" | "failed";
  runAt: Date;
  leaseUntil?: Date;
  tries: number;
  lastError?: string;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SealDoc {
  _id: string; // id:m:attempt:vid
  agreementId: string;
  milestone: number;
  attempt: number;
  verifierId: number;
  role: string;
  verdict: number;
  evidenceHash: string;
  salt: string; // secret until reveal
  sealHash: string;
  status: "sealed" | "committed" | "revealed" | "expired";
  commitTx?: string;
  revealTx?: string;
  createdAt: Date;
}

export interface ReportDoc {
  _id: string; // evidenceHash
  report: Record<string, any>;
  canonical: string;
  agreementId: string;
  milestone: number;
  attempt: number;
  verifierId: number;
  public: boolean; // published when the verdict is revealed
  createdAt: Date;
}

export interface ShopperDoc {
  _id: string; // agreement id
  good: boolean;
  salt: string; // secret until the audit reveal
  repo: string;
  commit: string;
  revealed: boolean;
  revealTx?: string;
  createdAt: Date;
}

let client: MongoClient | null = null;
let database: Db | null = null;

export async function connectDb(): Promise<Db> {
  if (database) return database;
  client = new MongoClient(config.mongoUri);
  await client.connect();
  database = client.db(config.mongoDb);
  await Promise.all([
    database.collection("events").createIndex({ agreementId: 1, block: 1 }),
    database.collection("events").createIndex({ name: 1, block: -1 }),
    database.collection("jobs").createIndex({ status: 1, runAt: 1 }),
    database.collection("reports").createIndex({ agreementId: 1, milestone: 1, attempt: 1 }),
    database.collection("seals").createIndex({ agreementId: 1, milestone: 1, attempt: 1 }),
  ]);
  return database;
}

export async function closeDb() {
  await client?.close();
  client = null;
  database = null;
}

function c<T extends Document>(name: string): Collection<T> {
  if (!database) throw new Error("database not connected");
  return database.collection<T>(name);
}

export const col = {
  events: () => c<EventDoc>("events"),
  jobs: () => c<JobDoc>("jobs"),
  seals: () => c<SealDoc>("seals"),
  reports: () => c<ReportDoc>("reports"),
  shoppers: () => c<ShopperDoc>("shoppers"),
  specs: () => c<{ _id: string; spec: any; canonical: string; createdAt: Date }>("specs"),
  deliveries: () => c<{ _id: string; delivery: any; createdAt: Date }>("deliveries"),
  agreements: () => c<{ _id: string; [k: string]: any }>("agreements"),
  state: () => c<{ _id: string; [k: string]: any }>("state"),
  /** Milestones that are funded and not yet paid or refunded; the keeper sweeps these. */
  active: () => c<{ _id: string; agreementId: string; milestone: number; updatedAt: Date }>("active"),
};
