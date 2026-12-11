#!/usr/bin/env node
// Builds the environment variables for each host from your .env, so you never copy them by hand.
// Usage (repo root):  node scripts/print-env.mjs https://your-site.vercel.app
// Writes .env.web (paste into Vercel) and .env.worker (paste into Render). Secrets are written to those
// files only, never printed. Both files are git-ignored.
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { loadEnv } from "./env.mjs";

const appUrl = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^https:\/\/[^\s]+$/.test(appUrl)) {
  console.error("Pass your deployed site address: node scripts/print-env.mjs https://your-site.vercel.app");
  process.exit(1);
}
const env = loadEnv();
const dep = JSON.parse(readFileSync("packages/shared/src/deployment.json", "utf8"));
const val = (k) => env.get(k);

const defaults = {
  AEVUM_RPC_URL: "https://rpc-test.qday.info",
  MONGODB_DB: "paycheck",
  RUNNER_REF: "main",
  RUNNER_MODE: "github",
  ESCROW_ADDRESS: dep.escrow,
  VERIFIER_REGISTRY_ADDRESS: dep.verifierRegistry,
  IDENTITY_REGISTRY_ADDRESS: dep.identityRegistry,
  DEPLOY_BLOCK: String(dep.deployBlock ?? ""),
  TUSD8_ADDRESS: dep.token,
  APP_URL: appUrl,
  NEXT_PUBLIC_APP_URL: appUrl,
};

const WEB = {
  required: ["MONGODB_URI", "RELAYER_PRIVATE_KEY", "ARBITER_ADDRESS"],
  optional: ["GITHUB_READ_TOKEN", "NEXT_PUBLIC_REPO_URL", "DEMO_REPO_URL", "DEMO_BASE_COMMIT", "DEMO_GOOD_COMMIT", "DEMO_BAD_COMMIT"],
  always: ["AEVUM_RPC_URL", "MONGODB_DB", "ESCROW_ADDRESS", "VERIFIER_REGISTRY_ADDRESS", "IDENTITY_REGISTRY_ADDRESS", "DEPLOY_BLOCK", "TUSD8_ADDRESS", "APP_URL", "NEXT_PUBLIC_APP_URL"],
};
const WORKER = {
  required: ["MONGODB_URI", "RELAYER_PRIVATE_KEY", "RUNNER_AGENT_KEY", "REVIEWER_A_KEY", "REVIEWER_B_KEY", "REVIEWER_C_KEY", "AUDITOR_KEY", "SHOPPER_CLIENT_KEY", "SHOPPER_DEV_KEY", "RUNNER_DISPATCH_TOKEN", "RUNNER_REPO"],
  optional: ["GITHUB_READ_TOKEN", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "MODEL_A_PROVIDER", "MODEL_A_MODEL", "MODEL_A_BASE_URL", "MODEL_A_API_KEY", "MODEL_B_PROVIDER", "MODEL_B_MODEL", "MODEL_B_BASE_URL", "MODEL_B_API_KEY", "ARBITER_ADDRESS"],
  always: ["AEVUM_RPC_URL", "MONGODB_DB", "ESCROW_ADDRESS", "VERIFIER_REGISTRY_ADDRESS", "IDENTITY_REGISTRY_ADDRESS", "DEPLOY_BLOCK", "TUSD8_ADDRESS", "APP_URL", "RUNNER_REF", "RUNNER_MODE"],
};

let missing = 0;
function build(name, spec, file) {
  const lines = [];
  console.log(`\n${name}  →  ${file}`);
  for (const k of [...spec.always, ...spec.required, ...spec.optional]) {
    const v = defaults[k] && !val(k) ? defaults[k] : k in defaults && ["APP_URL", "NEXT_PUBLIC_APP_URL"].includes(k) ? defaults[k] : val(k) || defaults[k] || "";
    const need = spec.required.includes(k);
    if (!v) {
      if (need) { missing++; console.log(`  MISSING   ${k}`); }
      continue;
    }
    if (k === "MONGODB_URI" && /127\.0\.0\.1|localhost/.test(v)) {
      missing++;
      console.log(`  WRONG     ${k} points at your own machine; use the MongoDB Atlas connection string`);
      continue;
    }
    lines.push(`${k}=${v}`);
    console.log(`  ok        ${k}`);
  }
  writeFileSync(file, lines.join("\n") + "\n");
}
for (const [side, vendor] of [["A", "ANTHROPIC_API_KEY"], ["B", "OPENAI_API_KEY"]]) {
  if (!val(`MODEL_${side}_API_KEY`) && !val(vendor)) {
    missing++;
    console.log(`MISSING   reviewer ${side} needs MODEL_${side}_API_KEY (or ${vendor}) in .env`);
  }
}
build("Vercel (web)", WEB, ".env.web");
build("Render (worker)", WORKER, ".env.worker");
console.log(
  missing
    ? `\n${missing} value(s) above need fixing in .env, then run this again.`
    : "\nAll set. Open .env.web and .env.worker in the editor, select all, copy, and paste into each host's environment variables box.",
);
