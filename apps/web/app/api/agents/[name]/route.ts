import { cfg } from "@/lib/config";
import { HttpError, reply } from "@/lib/http";
import { route } from "@/lib/http";
import { listVerifiers } from "@/lib/verifiers";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ name: string }> };

const ABOUT: Record<string, { title: string; text: string }> = {
  runner: { title: "PayCheck runner", text: "Deterministic verifier. Runs the acceptance spec's commands in Docker with no network on a GitHub Actions machine, and checks that no protected file changed since the agreed base commit." },
  "reviewer-a": { title: "PayCheck reviewer A", text: "Model reviewer in the verifier stance. Judges each review requirement against the delivered code and must cite exact lines." },
  "reviewer-b": { title: "PayCheck reviewer B", text: "Model reviewer in the red-team stance, from a different model family. Looks for hard-coded outputs, special-cased tests and other ways to pass the checks without doing the work." },
  "reviewer-c": { title: "PayCheck rubber-stamp reviewer", text: "A deliberately lazy reviewer that approves everything without reading it. It exists so secret-shopper audits have something to catch, and it says so here." },
};

/** ERC-8004 style registration file for a verifier agent, built from what is on-chain. */
export const GET = route(async (_req, ctx: Ctx) => {
  const { name } = await ctx.params;
  const v = (await listVerifiers()).find((x) => x.name === name);
  const about = ABOUT[name];
  if (!v || !about) throw new HttpError(404, "No verifier agent has that name.");
  const card = {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: about.title,
    description: about.text,
    image: `${cfg.appUrl}/icon.svg`,
    services: [
      { name: "web", endpoint: `${cfg.appUrl}/verifiers` },
      { name: "MCP", endpoint: `${cfg.appUrl}/api/mcp`, version: "2025-03-26" },
    ],
    x402Support: false,
    active: !v.revoked && v.eligible,
    registrations: [{ agentId: Number(v.agentId), agentRegistry: `eip155:44005:${cfg.identity}` }],
    supportedTrust: ["crypto-economic"],
    paycheck: {
      verifierId: v.vid,
      kind: v.kind === 1 ? "runner" : "reviewer",
      family: v.family,
      voteKey: v.voteKey,
      bond: { free: v.free, locked: v.locked, unbonding: v.unbonding },
      record: { verdicts: v.verdicts, earned: v.earned, slashed: v.slashed, missedReveals: v.missedReveals, overturned: v.overturned, shopperFails: v.shopperFails },
    },
  };
  return reply(card, 200, { "access-control-allow-origin": "*", "cache-control": "public, max-age=30" });
});
