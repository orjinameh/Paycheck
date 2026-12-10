import { handleRpc } from "@/lib/mcp";
import { limit, reply, stringify } from "@/lib/http";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-allow-headers": "content-type, mcp-protocol-version, mcp-session-id, authorization",
};

export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });

/** This server keeps no session and sends no server-initiated messages, so there is no event stream to open. */
export const GET = () => reply({ error: "This MCP server uses plain POST requests. Send JSON-RPC to this URL." }, 405, { ...CORS, allow: "POST" });

/** MCP over streamable HTTP, stateless: one JSON-RPC message (or a batch) in, one JSON response out. */
export async function POST(req: Request) {
  try {
    limit(req, "mcp", 120);
    const msg = JSON.parse(await req.text());
    const out = Array.isArray(msg) ? (await Promise.all(msg.map(handleRpc))).filter((x) => x !== null) : await handleRpc(msg);
    if (out === null || (Array.isArray(out) && out.length === 0)) return new Response(null, { status: 202, headers: CORS });
    return new Response(stringify(out), { headers: { ...CORS, "content-type": "application/json" } });
  } catch (e) {
    const status = (e as { status?: number }).status === 429 ? 429 : 400;
    return new Response(stringify({ jsonrpc: "2.0", id: null, error: { code: status === 429 ? -32000 : -32700, message: status === 429 ? "Too many requests" : "Parse error" } }), { status, headers: { ...CORS, "content-type": "application/json" } });
  }
}
