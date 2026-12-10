#!/usr/bin/env node
// Fails if any deployable PayCheck contract contains an opcode that Aevum's Shanghai EVM lacks.
// Run after `forge build` from the repo root: node scripts/check-shanghai.mjs
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FORBIDDEN = { 0x49: "BLOBHASH", 0x4a: "BLOBBASEFEE", 0x5c: "TLOAD", 0x5d: "TSTORE", 0x5e: "MCOPY" };
const CONTRACTS = [
  ["PayCheckEscrow.sol", "PayCheckEscrow"],
  ["VerifierRegistry.sol", "VerifierRegistry"],
  ["AgentIdentityRegistry.sol", "AgentIdentityRegistry"],
];

function scan(hex) {
  const code = Buffer.from(hex.replace(/^0x/, ""), "hex");
  // drop the CBOR metadata trailer; its length is in the last two bytes
  const metaLen = code.length >= 2 ? code.readUInt16BE(code.length - 2) + 2 : 0;
  const end = metaLen < code.length ? code.length - metaLen : code.length;
  const found = [];
  for (let i = 0; i < end; i++) {
    const op = code[i];
    if (op >= 0x60 && op <= 0x7f) { i += op - 0x5f; continue; }
    if (FORBIDDEN[op]) found.push(`${FORBIDDEN[op]} at byte ${i}`);
  }
  return { size: code.length, found };
}

let failed = false;
for (const [file, name] of CONTRACTS) {
  const artifact = JSON.parse(readFileSync(resolve(root, "contracts/out", file, `${name}.json`), "utf8"));
  for (const kind of ["bytecode", "deployedBytecode"]) {
    const { size, found } = scan(artifact[kind].object);
    if (found.length) { failed = true; console.error(`✗ ${name} ${kind}: ${found.join(", ")}`); }
    else if (kind === "deployedBytecode") {
      const ok = size <= 24576;
      if (!ok) failed = true;
      console.log(`${ok ? "✓" : "✗"} ${name}: ${size} bytes runtime, Shanghai-safe${ok ? "" : " but over the 24,576-byte limit"}`);
    }
  }
}
process.exit(failed ? 1 : 0);
