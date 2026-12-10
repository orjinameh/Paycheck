import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TERMS_TYPES, SUBMISSION_TYPES, encodeType } from "../src/eip712";

const sol = readFileSync(fileURLToPath(new URL("../../../contracts/src/PayCheckEscrow.sol", import.meta.url)), "utf8");

test("Terms typed data matches the contract's TERMS_TYPEHASH string", () => {
  assert.ok(sol.includes(`"${encodeType("Terms", TERMS_TYPES.Terms)}"`));
});

test("Submission typed data matches the contract's SUBMISSION_TYPEHASH string", () => {
  assert.ok(sol.includes(`"${encodeType("Submission", SUBMISSION_TYPES.Submission)}"`));
});
