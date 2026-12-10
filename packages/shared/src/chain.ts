import { defineChain, type Address } from "viem";
import deployed from "./deployment.json";

/** Aevum testnet: Shanghai EVM, legacy (type 0) transactions, eth_getLogs capped at 1,000 blocks. */
export const aevum = defineChain({
  id: 44005,
  name: "Aevum Testnet",
  nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc-test.qday.info"] } },
  blockExplorers: { default: { name: "Aevum Explorer", url: "https://explorer-test.qday.info" } },
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } },
  testnet: true,
});

export const EXPLORER = "https://explorer-test.qday.info";
export const LOG_BLOCK_RANGE = 1000n;
export const USD8_DECIMALS = 6;
export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as const;

export interface Deployment {
  network: string;
  chainId: number;
  escrow: Address;
  verifierRegistry: Address;
  identityRegistry: Address;
  token: Address;
  operator: Address;
  deployBlock: number;
  sourceCommit: string;
  deployedAt: string;
}

/** Addresses written by scripts/sync-deployment.mjs. Server code may override them with env vars. */
export const deployment: Deployment = deployed as Deployment;

export function isDeployed(d: Deployment = deployment): boolean {
  return d.escrow !== ZERO_ADDRESS;
}

export const explorerTx = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const explorerAddress = (address: string) => `${EXPLORER}/address/${address}`;
