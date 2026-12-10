import { deployment, type Deployment } from "@paycheck/shared";
import type { Address, Hex } from "viem";

const env = process.env;
const d: Deployment = deployment;
const addr = (name: string, fallback: Address): Address => (env[name]?.trim() as Address) || fallback;

export const cfg = {
  rpcUrl: env.AEVUM_RPC_URL || "https://rpc-test.qday.info",
  mongoUri: env.MONGODB_URI || "",
  mongoDb: env.MONGODB_DB || "paycheck",
  appUrl: (env.NEXT_PUBLIC_APP_URL || env.APP_URL || "http://localhost:3000").replace(/\/$/, ""),
  escrow: addr("ESCROW_ADDRESS", d.escrow),
  registry: addr("VERIFIER_REGISTRY_ADDRESS", d.verifierRegistry),
  identity: addr("IDENTITY_REGISTRY_ADDRESS", d.identityRegistry),
  token: addr("TUSD8_ADDRESS", d.token),
  relayerKey: /^0x[0-9a-fA-F]{64}$/.test(env.RELAYER_PRIVATE_KEY ?? "") ? (env.RELAYER_PRIVATE_KEY as Hex) : undefined,
  githubToken: env.GITHUB_READ_TOKEN || undefined,
  arbiter: (env.ARBITER_ADDRESS || "") as Address | "",
  demo: {
    repo: env.DEMO_REPO_URL || "https://github.com/orjinameh/paycheck-demo-app",
    base: env.DEMO_BASE_COMMIT || "db4798c571d579b9dc88a5c836949bf785b4d053",
    good: env.DEMO_GOOD_COMMIT || "ea312c70d6b1bfd09fb8498cc97526a20ffcda1b",
    bad: env.DEMO_BAD_COMMIT || "7be8a1375a657518210001ad4785a0347b5e79e4",
  },
};

export const MAX_TOTAL = 100_000_000n; // 100 tUSD8 per job on the testnet
export const MIN_AMOUNT = 10_000n; // 0.01 tUSD8
export const MIN_WINDOW = 60;
export const MAX_WINDOW = 7 * 86_400;
export const FEE_BPS = 100n;
