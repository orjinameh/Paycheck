import { config } from "../config";
import { runLocally } from "./local";
import { runOnGithub } from "./github";
import type { RunnerInput, RunnerReport } from "./types";

export type { RunnerInput, RunnerReport } from "./types";

export const runChecks = (input: RunnerInput): Promise<RunnerReport> => (config.runnerMode === "local" ? runLocally(input) : runOnGithub(input));
