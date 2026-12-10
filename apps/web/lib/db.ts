import { MongoClient, type Collection, type Db, type Document } from "mongodb";
import { cfg } from "./config";
import { HttpError } from "./http";

const g = globalThis as unknown as { __paycheckDb?: Promise<Db> };

export function db(): Promise<Db> {
  if (!cfg.mongoUri) throw new HttpError(503, "The database is not configured. Set MONGODB_URI.");
  g.__paycheckDb ??= new MongoClient(cfg.mongoUri, { serverSelectionTimeoutMS: 6000 }).connect().then((c) => c.db(cfg.mongoDb));
  return g.__paycheckDb.catch((e) => {
    g.__paycheckDb = undefined;
    throw new HttpError(503, "The database is unreachable.", String(e?.message ?? e));
  });
}

/**
 * Collections the web app may touch. It never reads `seals` or `shoppers`: those hold salts and audit answers
 * that must stay secret until they are revealed on-chain.
 */
export async function col<T extends Document = Document>(name: "drafts" | "specs" | "deliveries" | "events" | "reports" | "state" | "active"): Promise<Collection<T>> {
  return (await db()).collection<T>(name);
}

export interface EventRow {
  _id: string;
  name: string;
  args: Record<string, any>;
  agreementId?: string;
  milestone?: number;
  block: number;
  logIndex?: number;
  tx: string;
  time: number;
}
