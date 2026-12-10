import { existsSync } from "node:fs";

// One .env at the repository root serves the web app and the worker. Variables already set (Vercel, CI) win.
const rootEnv = new URL("../../.env", import.meta.url);
if (existsSync(rootEnv) && typeof process.loadEnvFile === "function") process.loadEnvFile(rootEnv);

/** @type {import('next').NextConfig} */
export default {
  transpilePackages: ["@paycheck/shared"],
  serverExternalPackages: ["mongodb"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};
