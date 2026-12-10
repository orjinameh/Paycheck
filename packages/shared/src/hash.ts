import { encodeAbiParameters, keccak256, parseAbiParameters, toBytes, toHex, type Address, type Hex } from "viem";
import { canonicalize } from "./canonical";

/** keccak256 of the canonical JSON. Used for specHash, deliveryHash and evidenceHash. */
export function hashJson(value: unknown): Hex {
  return keccak256(toBytes(canonicalize(value)));
}

export const AUDIT_TAG: Hex = keccak256(toBytes("PayCheck.audit.v1"));

/** Same as PayCheckEscrow.sealOf: keccak256(abi.encode(verdict, evidenceHash, salt, verifierId, id, m, attempt)). */
export function sealOf(args: {
  verdict: number;
  evidenceHash: Hex;
  salt: Hex;
  verifierId: number;
  agreementId: Hex;
  milestone: bigint;
  attempt: bigint;
}): Hex {
  return keccak256(
    encodeAbiParameters(parseAbiParameters("uint8, bytes32, bytes32, uint32, bytes32, uint256, uint256"), [
      args.verdict,
      args.evidenceHash,
      args.salt,
      args.verifierId,
      args.agreementId,
      args.milestone,
      args.attempt,
    ]),
  );
}

/** Same as PayCheckEscrow.auditCommitmentOf. Real jobs use a random value with no known preimage. */
export function auditCommitmentOf(client: Address, good: boolean, salt: Hex): Hex {
  return keccak256(encodeAbiParameters(parseAbiParameters("bytes32, address, bool, bytes32"), [AUDIT_TAG, client, good, salt]));
}

export function randomBytes32(): Hex {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return toHex(bytes);
}

/** A git commit SHA as the bytes20 the contract stores. */
export function commitToBytes20(sha: string): Hex {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("commit must be a 40-character lowercase hex SHA");
  return `0x${sha}`;
}

export function bytes20ToCommit(b: Hex): string {
  return b.slice(2).toLowerCase();
}
