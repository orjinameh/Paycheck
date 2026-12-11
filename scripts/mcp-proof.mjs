#!/usr/bin/env node
// Calls the live MCP endpoint the way an agent would and writes the real requests and responses to docs/MCP_PROOF.md.
// Usage (repo root): node scripts/mcp-proof.mjs https://paycheck-swart.vercel.app [0xJobId]
import { readFileSync, writeFileSync } from "node:fs";

const base = (process.argv[2] ?? "").replace(/\/$/, "");
const jobId = process.argv[3];
if (!/^https:\/\//.test(base)) {
  console.error("Usage: node scripts/mcp-proof.mjs https://your-site.vercel.app [0xJobId]");
  process.exit(1);
}
const url = `${base}/api/mcp`;
let n = 0;
const out = [];
const trim = (s, max = 3500) => (s.length > max ? s.slice(0, max) + "\n… (trimmed)" : s);

async function call(title, method, params) {
  const body = { jsonrpc: "2.0", id: ++n, method, ...(params ? { params } : {}) };
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
  const text = await res.text();
  let pretty = text;
  try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch {}
  out.push(`### ${title}`, "", "Request:", "```json", JSON.stringify(body, null, 2), "```", "", `Response (HTTP ${res.status}):`, "```json", trim(pretty), "```", "");
  let failed = !res.ok;
  try {
    const j = JSON.parse(text);
    failed = failed || Boolean(j.error) || Boolean(j.result?.isError);
  } catch { failed = true; }
  console.log(`${failed ? "FAIL" : "ok  "} ${title} (HTTP ${res.status})`);
  if (failed) process.exitCode = 1;
  return text;
}

const spec = JSON.parse(readFileSync("demo/demo-spec.json", "utf8"));
await call("Handshake: initialize", "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "proof-script", version: "1" } });
await call("Discover the tools", "tools/list");
await call("Read the registered verifiers, their model families and track records", "tools/call", { name: "list_verifiers", arguments: {} });
await call("Check the demo acceptance spec and get its hash", "tools/call", { name: "validate_spec", arguments: { spec } });
if (jobId) await call("Read a real job: state, verdicts and what happens next", "tools/call", { name: "get_job", arguments: { jobId } });

writeFileSync(
  "docs/MCP_PROOF.md",
  ["# MCP proof", "", `Real calls to the live endpoint \`${url}\`, made by \`node scripts/mcp-proof.mjs\` at ${new Date().toISOString()}. Nothing here is edited by hand. The server is stateless and never holds keys: tools that need a signature return the typed data and the agent signs it with its own wallet.`, "", ...out].join("\n"),
);
console.log("Wrote docs/MCP_PROOF.md");
