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
  return execFileSync("cast", args, { encoding: "utf8" }).trim();
}

export function addressOf(pk) {
  return cast(["wallet", "address", "--private-key", pk]);
}
