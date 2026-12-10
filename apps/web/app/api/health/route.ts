import { cfg } from "@/lib/config";
import { publicClient, relayerAddress } from "@/lib/chain";
import { db } from "@/lib/db";
import { route } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const [block, database] = await Promise.all([
    publicClient.getBlockNumber().then(String).catch(() => null),
    db().then(async (d) => (await d.collection("state").findOne({ _id: "indexer" as any }))?.at ?? "no indexer yet").catch(() => null),
  ]);
  return { ok: Boolean(block), chainBlock: block, database: database === null ? "unreachable" : "ok", indexerLastRun: database, relayer: relayerAddress() ?? "not configured", escrow: cfg.escrow };
});
