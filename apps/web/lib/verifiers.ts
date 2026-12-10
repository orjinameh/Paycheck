import { familyName, identityAbi, registryAbi } from "@paycheck/shared";
import { publicClient } from "./chain";
import { cfg } from "./config";

export interface VerifierView {
  vid: number;
  agentId: string;
  name: string;
  uri: string;
  kind: number;
  family: string;
  owner: string;
  voteKey: string;
  revoked: boolean;
  eligible: boolean;
  free: string;
  locked: string;
  unbonding: string;
  earned: string;
  slashed: string;
  verdicts: number;
  missedReveals: number;
  overturned: number;
  shopperFails: number;
  /** share of sealed verdicts that were not missed, overturned or caught in an audit; null until there is a track record */
  reliability: number | null;
}

/** Every registered verifier, straight from the registry contract. */
export async function listVerifiers(): Promise<VerifierView[]> {
  const count = Number(await publicClient.readContract({ address: cfg.registry, abi: registryAbi, functionName: "verifierCount" }));
  if (!count) return [];
  const vids = Array.from({ length: count }, (_, i) => i + 1);
  const registry = { address: cfg.registry, abi: registryAbi } as const;
  const [infos, panel] = await Promise.all([
    publicClient.multicall({ allowFailure: false, contracts: vids.map((vid) => ({ ...registry, functionName: "getVerifier", args: [vid] }) as const) }),
    publicClient.multicall({ allowFailure: false, contracts: vids.map((vid) => ({ ...registry, functionName: "panelInfo", args: [vid] }) as const) }),
  ]);
  const uris = await publicClient.multicall({
    allowFailure: true,
    contracts: infos.map((i) => ({ address: cfg.identity, abi: identityAbi, functionName: "tokenURI", args: [i.agentId] }) as const),
  });
  return infos.map((v, i) => {
    const uri = uris[i].status === "success" ? String(uris[i].result) : "";
    const name = /\/api\/agents\/([\w-]+)\/?$/.exec(uri)?.[1] ?? `verifier-${vids[i]}`;
    const bad = v.missedReveals + v.overturned + v.shopperFails;
    return {
      vid: vids[i],
      agentId: v.agentId.toString(),
      name,
      uri,
      kind: v.kind,
      family: familyName(v.family),
      owner: v.owner,
      voteKey: v.voteKey,
      revoked: v.revoked,
      eligible: panel[i][4],
      free: v.free.toString(),
      locked: v.locked.toString(),
      unbonding: v.unbonding.toString(),
      earned: v.earned.toString(),
      slashed: v.slashed.toString(),
      verdicts: v.verdicts,
      missedReveals: v.missedReveals,
      overturned: v.overturned,
      shopperFails: v.shopperFails,
      reliability: v.verdicts > 0 ? Math.max(0, (v.verdicts - bad) / v.verdicts) : null,
    };
  });
}
