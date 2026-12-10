import { aevum, isDeployed, deployment } from "@paycheck/shared";
import { cfg } from "@/lib/config";
import { route } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Everything the browser needs to talk to the contracts. Nothing secret. */
export const GET = route(async () => ({
  chainId: aevum.id,
  deployed: isDeployed({ ...deployment, escrow: cfg.escrow }),
  escrow: cfg.escrow,
  registry: cfg.registry,
  identity: cfg.identity,
  token: cfg.token,
  arbiter: cfg.arbiter || null,
  gasless: Boolean(cfg.relayerKey),
  demo: cfg.demo,
}));
