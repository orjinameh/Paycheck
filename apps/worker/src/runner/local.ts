import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { reduceSpec, type RunnerInput, type RunnerReport } from "./types";

const run = promisify(execFile);
const harness = fileURLToPath(new URL("../../../../runner/harness.mjs", import.meta.url));

/** Development only (RUNNER_MODE=local): the same harness, in Docker on this machine. Production uses GitHub Actions so delivered code never runs next to the keys. */
export async function runLocally(input: RunnerInput): Promise<RunnerReport> {
  const dir = await mkdtemp(join(tmpdir(), "paycheck-"));
  try {
    const target = join(dir, "target");
    await run("git", ["clone", "--quiet", `https://github.com/${input.repo}.git`, target], { timeout: 180_000 });
    await run("git", ["-C", target, "checkout", "--quiet", input.commit], { timeout: 60_000 });
    await writeFile(join(dir, "spec.json"), JSON.stringify(reduceSpec(input.spec, input.milestone)));
    await run(
      "node",
      [harness, "--spec", join(dir, "spec.json"), "--milestone", "0", "--target", target, "--out", join(dir, "report.json"), "--expect", input.commit],
      { timeout: 25 * 60_000, maxBuffer: 32 * 1024 * 1024 },
    );
    return JSON.parse(await readFile(join(dir, "report.json"), "utf8")) as RunnerReport;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
