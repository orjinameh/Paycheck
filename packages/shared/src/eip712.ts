import { hashTypedData, type Address, type Hex } from "viem";
import { aevum } from "./chain";

/** Must match TERMS_TYPEHASH in PayCheckEscrow.sol field for field (a test checks this). */
export const TERMS_TYPES = {
  Terms: [
    { name: "client", type: "address" },
    { name: "developer", type: "address" },
    { name: "payee", type: "address" },
    { name: "arbiter", type: "address" },
    { name: "specHash", type: "bytes32" },
    { name: "auditCommitment", type: "bytes32" },
    { name: "devAgentId", type: "uint256" },
    { name: "verifierIds", type: "uint32[]" },
    { name: "amounts", type: "uint256[]" },
    { name: "deadlines", type: "uint64[]" },
    { name: "vetoBase", type: "uint64" },
    { name: "commitWindow", type: "uint64" },
    { name: "revealWindow", type: "uint64" },
    { name: "salt", type: "bytes32" },
  ],
} as const;

export const SUBMISSION_TYPES = {
  Submission: [
    { name: "agreementId", type: "bytes32" },
    { name: "milestone", type: "uint256" },
    { name: "attempt", type: "uint256" },
    { name: "commit", type: "bytes20" },
    { name: "deliveryHash", type: "bytes32" },
  ],
} as const;

/** EIP-3009 as signed for tUSD8 (FiatToken). */
export const RECEIVE_WITH_AUTHORIZATION_TYPES = {
  ReceiveWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

export interface Terms {
  client: Address;
  developer: Address;
  payee: Address;
  arbiter: Address;
  specHash: Hex;
  auditCommitment: Hex;
  devAgentId: bigint;
  verifierIds: number[];
  amounts: bigint[];
  deadlines: bigint[];
  vetoBase: bigint;
  commitWindow: bigint;
  revealWindow: bigint;
  salt: Hex;
}

/** Terms with bigints as decimal strings, for JSON APIs and MongoDB. */
export type TermsJson = Omit<Terms, "devAgentId" | "amounts" | "deadlines" | "vetoBase" | "commitWindow" | "revealWindow"> & {
  devAgentId: string;
  amounts: string[];
  deadlines: string[];
  vetoBase: string;
  commitWindow: string;
  revealWindow: string;
};

export function termsToJson(t: Terms): TermsJson {
  return {
    ...t,
    devAgentId: t.devAgentId.toString(),
    amounts: t.amounts.map(String),
    deadlines: t.deadlines.map(String),
    vetoBase: t.vetoBase.toString(),
    commitWindow: t.commitWindow.toString(),
    revealWindow: t.revealWindow.toString(),
  };
}

export function termsFromJson(j: TermsJson): Terms {
  return {
    client: j.client,
    developer: j.developer,
    payee: j.payee,
    arbiter: j.arbiter,
    specHash: j.specHash,
    auditCommitment: j.auditCommitment,
    devAgentId: BigInt(j.devAgentId),
    verifierIds: j.verifierIds.map(Number),
    amounts: j.amounts.map(BigInt),
    deadlines: j.deadlines.map(BigInt),
    vetoBase: BigInt(j.vetoBase),
    commitWindow: BigInt(j.commitWindow),
    revealWindow: BigInt(j.revealWindow),
    salt: j.salt,
  };
}

export function escrowDomain(escrow: Address, chainId: number = aevum.id) {
  return { name: "PayCheck", version: "1", chainId, verifyingContract: escrow } as const;
}

export function usd8Domain(token: Address, chainId: number = aevum.id, name = "tUSD8", version = "2") {
  return { name, version, chainId, verifyingContract: token } as const;
}

/** The agreement id: the EIP-712 digest of the Terms under the escrow's domain. */
export function agreementIdOf(terms: Terms, escrow: Address, chainId: number = aevum.id): Hex {
  return hashTypedData({ domain: escrowDomain(escrow, chainId), types: TERMS_TYPES, primaryType: "Terms", message: terms });
}

export function termsTypedData(terms: Terms, escrow: Address, chainId: number = aevum.id) {
  return { domain: escrowDomain(escrow, chainId), types: TERMS_TYPES, primaryType: "Terms" as const, message: terms };
}

export function submissionTypedData(
  escrow: Address,
  message: { agreementId: Hex; milestone: bigint; attempt: bigint; commit: Hex; deliveryHash: Hex },
  chainId: number = aevum.id,
) {
  return { domain: escrowDomain(escrow, chainId), types: SUBMISSION_TYPES, primaryType: "Submission" as const, message };
}

/** Client funding: nonce is the agreement id, so the signature also pins the exact Terms. */
export function fundingTypedData(
  token: Address,
  message: { from: Address; to: Address; value: bigint; validAfter: bigint; validBefore: bigint; nonce: Hex },
  chainId: number = aevum.id,
  domainName = "tUSD8",
  domainVersion = "2",
) {
  return {
    domain: usd8Domain(token, chainId, domainName, domainVersion),
    types: RECEIVE_WITH_AUTHORIZATION_TYPES,
    primaryType: "ReceiveWithAuthorization" as const,
    message,
  };
}

/** "Name(type field,...)" for a flat struct, as EIP-712 encodeType builds it. */
export function encodeType(name: string, fields: readonly { name: string; type: string }[]): string {
  return `${name}(${fields.map((f) => `${f.type} ${f.name}`).join(",")})`;
}

/** Total the client funds: every amount plus the 1% fee, rounded down per milestone like the contract. */
export function fundingTotal(amounts: readonly bigint[]): bigint {
  return amounts.reduce((sum, a) => sum + a + (a * 100n) / 10_000n, 0n);
}
