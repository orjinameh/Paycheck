// Tiny .env reader/writer shared by the setup scripts (no dependencies).
import { readFileSync, writeFileSync, existsSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

export const SERVER_KEYS = [
  "RELAYER_PRIVATE_KEY",
  "RUNNER_AGENT_KEY",
  "REVIEWER_A_KEY",
  "REVIEWER_B_KEY",
  "REVIEWER_C_KEY",
  "AUDITOR_KEY",
  "SHOPPER_CLIENT_KEY",
  "SHOPPER_DEV_KEY",
];

export function loadEnv(path = ".env") {
  if (!existsSync(path)) copyFileSync(".env.example", path);
  let text = readFileSync(path, "utf8");
  return {
    get(key) {
      const m = text.match(new RegExp(`^${key}=(.*)$`, "m"));
      return m ? m[1].replace(/\s+#.*$/, "").trim() : process.env[key] ?? "";
    },
    set(key, value) {
      const re = new RegExp(`^#?\\s*${key}=.*$`, "m");
      text = re.test(text) ? text.replace(re, `${key}=${value}`) : `${text.trimEnd()}\n${key}=${value}\n`;
    },
    save() {
      writeFileSync(path, text);
    },
  };
}

export const isKey = (v) => /^0x[0-9a-fA-F]{64}$/.test(v ?? "");

export function cast(args) {
  // The key stays on the command line (cast reads it there), so errors must never be passed on as they come:
  // Node would print the full command. Catch, strip any key, and rethrow a short message.
  try {
    return execFileSync("cast", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (e) {
    const text = String(e.stderr || "").replace(/0x[0-9a-fA-F]{64}/g, "0x…redacted");
    const err = new Error(`cast ${args[0]} failed: ${text.trim().split("\n").slice(0, 3).join(" ")}`);
    err.stack = err.message;
    throw err;
  }
}

export function addressOf(pk) {
  return cast(["wallet", "address", "--private-key", pk]);
}
