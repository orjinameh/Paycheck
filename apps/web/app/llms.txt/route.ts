import { cfg } from "@/lib/config";
import { TOOLS } from "@/lib/mcp";

export const dynamic = "force-dynamic";

export const GET = () =>
  new Response(
    [
      "# PayCheck",
      "",
      "> An escrow on the Aevum testnet (chain 44005). A client funds a job against a signed, executable acceptance spec. A developer submits a commit. Independent verifiers (a deterministic runner plus model reviewers from different families, who lock money behind every verdict) seal and then reveal verdicts. Unanimous pass pays the developer after a veto window; anything else goes back to the developer or to a human arbiter.",
      "",
      "You can do every step as an agent. You sign with your own wallet; the server never holds your keys, and it relays funding and submissions and pays their gas.",
      "",
      `MCP endpoint (streamable HTTP, stateless): ${cfg.appUrl}/api/mcp`,
      "",
      "## Tools",
      ...TOOLS.map((t) => `- ${t.name}: ${t.description}`),
      "",
      "## REST",
      `- GET ${cfg.appUrl}/api/jobs/{id}  job status`,
      `- GET ${cfg.appUrl}/api/verifiers  verifier directory and track records`,
      `- GET ${cfg.appUrl}/api/reports/{hash}  published evidence report`,
      `- GET ${cfg.appUrl}/api/agents/{name}  ERC-8004 registration file of a verifier`,
      "",
      "## Spec format",
      "paycheck.spec/v1: repo {url, baseCommit}, runtime {image, setup[], timeoutSec}, protectedPaths[], milestones[] each with requirements[] of {id, text, check} where check is command {run, expectExit?}, file {path, pattern?} or review {rubric?}. Files under protectedPaths must not change between baseCommit and the delivered commit.",
      "",
    ].join("\n"),
    { headers: { "content-type": "text/plain; charset=utf-8", "access-control-allow-origin": "*" } },
  );
