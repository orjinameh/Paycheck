import { deployment, type Deployment } from "@paycheck/shared";
import type { Address, Hex } from "viem";

const env = process.env;
const key = (name: string): Hex | undefined => {
  const v = env[name]?.trim();
  return v && /^0x[0-9a-fA-F]{64}$/.test(v) ? (v as Hex) : undefined;
};
const addr = (name: string, fallback: Address): Address => (env[name]?.trim() as Address) || fallback;

export type ModelProvider = "anthropic" | "openai" | "rubber-stamp" | "offline";

export interface ModelConfig {
  provider: ModelProvider;
  model: string;
  apiKey?: string;
  baseUrl: string;
}

const d: Deployment = deployment;

export const config = {
  rpcUrl: env.AEVUM_RPC_URL || "https://rpc-test.qday.info",
  mongoUri: env.MONGODB_URI || "mongodb://127.0.0.1:27017",
  mongoDb: env.MONGODB_DB || "paycheck",
  appUrl: (env.APP_URL || "http://localhost:3000").replace(/\/$/, ""),

  escrow: addr("ESCROW_ADDRESS", d.escrow),
  registry: addr("VERIFIER_REGISTRY_ADDRESS", d.verifierRegistry),
  identity: addr("IDENTITY_REGISTRY_ADDRESS", d.identityRegistry),
  token: addr("TUSD8_ADDRESS", d.token),
  deployBlock: BigInt(env.DEPLOY_BLOCK || d.deployBlock || 0),

  keys: {
    runner: key("RUNNER_AGENT_KEY"),
    reviewerA: key("REVIEWER_A_KEY"),
    reviewerB: key("REVIEWER_B_KEY"),
    reviewerC: key("REVIEWER_C_KEY"),
    auditor: key("AUDITOR_KEY"),
    shopperClient: key("SHOPPER_CLIENT_KEY"),
    shopperDev: key("SHOPPER_DEV_KEY"),
    keeper: key("KEEPER_PRIVATE_KEY") ?? key("RELAYER_PRIVATE_KEY"),
  },

  github: {
    readToken: env.GITHUB_READ_TOKEN || undefined,
    dispatchToken: env.RUNNER_DISPATCH_TOKEN || undefined,
    runnerRepo: env.RUNNER_REPO || "", // owner/repo that holds .github/workflows/verify.yml
    workflow: env.RUNNER_WORKFLOW || "verify.yml",
    ref: env.RUNNER_REF || "main",
  },
  /** github: run checks in GitHub Actions (isolated). local: run the same harness in Docker here (development only). */
  runnerMode: (env.RUNNER_MODE || "github") as "github" | "local",

  models: {
    reviewerA: {
      provider: (env.MODEL_A_PROVIDER || "anthropic") as ModelProvider,
      model: env.MODEL_A_MODEL || "claude-sonnet-5-5",
      apiKey: env.MODEL_A_API_KEY || env.ANTHROPIC_API_KEY,
      baseUrl: env.MODEL_A_BASE_URL || "https://api.anthropic.com/v1",
    },
    reviewerB: {
      provider: (env.MODEL_B_PROVIDER || "openai") as ModelProvider,
      model: env.MODEL_B_MODEL || "gpt-5-mini",
      apiKey: env.MODEL_B_API_KEY || env.OPENAI_API_KEY,
      baseUrl: env.MODEL_B_BASE_URL || "https://api.openai.com/v1",
    },
    reviewerC: { provider: "rubber-stamp", model: "none", baseUrl: "" },
  } satisfies Record<string, ModelConfig>,

  pollMs: Number(env.WORKER_POLL_MS || 4000),
  keeperMs: Number(env.KEEPER_INTERVAL_MS || 20000),
  concurrency: Number(env.WORKER_CONCURRENCY || 4),
  arbiter: (env.ARBITER_ADDRESS || "") as Address,
};

export type Role = "runner" | "reviewerA" | "reviewerB" | "reviewerC";
export const ROLES: Role[] = ["runner", "reviewerA", "reviewerB", "reviewerC"];

/** Why this role cannot vote right now, or null when it is ready. A role that cannot vote stays silent rather than guess. */
export function roleProblem(role: Role): string | null {
  if (role === "runner") {
    if (config.runnerMode === "local") return null;
    return config.github.dispatchToken && config.github.runnerRepo ? null : "set RUNNER_DISPATCH_TOKEN and RUNNER_REPO (or RUNNER_MODE=local for development)";
  }
  const m = config.models[role];
  if (m.provider === "rubber-stamp") return null;
  return m.apiKey ? null : `set ${role === "reviewerA" ? "MODEL_A_API_KEY (or ANTHROPIC_API_KEY)" : "MODEL_B_API_KEY (or OPENAI_API_KEY)"}`;
}
