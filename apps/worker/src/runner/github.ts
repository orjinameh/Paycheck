import { config } from "../config";
import { unzip } from "./zip";
import { reduceSpec, type RunnerInput, type RunnerReport } from "./types";

const API = "https://api.github.com";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function gh(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${config.github.dispatchToken}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "paycheck-worker",
      ...(init.headers ?? {}),
    },
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
}

/**
 * Dispatch verify.yml in the runner repo for this commit, wait for it, and read report.json from its artifact.
 * The checks run on GitHub's machines with Docker --network none; nothing from the delivery runs on this server.
 */
export async function runOnGithub(input: RunnerInput, timeoutMs = 25 * 60_000): Promise<RunnerReport> {
  const { runnerRepo, workflow, ref } = config.github;
  if (!config.github.dispatchToken || !runnerRepo) throw new Error("RUNNER_DISPATCH_TOKEN and RUNNER_REPO are required");
  const specB64 = Buffer.from(JSON.stringify(reduceSpec(input.spec, input.milestone))).toString("base64");
  if (specB64.length > 60_000) throw new Error("the acceptance spec is too large to dispatch to the runner");

  const res = await gh(`/repos/${runnerRepo}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref, inputs: { job_id: input.jobId, repo: input.repo, commit: input.commit, milestone: "0", spec_b64: specB64 } }),
  });
  if (res.status !== 204) throw new Error(`dispatch failed: ${res.status} ${(await res.text()).slice(0, 300)}`);

  const deadline = Date.now() + timeoutMs;
  let run: { id: number; status: string; conclusion: string | null; html_url: string } | undefined;
  while (Date.now() < deadline) {
    await sleep(run ? 10_000 : 4_000);
    const list = await gh(`/repos/${runnerRepo}/actions/workflows/${workflow}/runs?event=workflow_dispatch&per_page=30`);
    if (!list.ok) continue;
    const runs: any[] = (await list.json()).workflow_runs ?? [];
    run = runs.find((r) => String(r.name ?? r.display_title ?? "").includes(input.jobId));
    if (run?.status === "completed") break;
  }
  if (!run || run.status !== "completed") throw new Error(`the runner did not finish in time (${run?.html_url ?? "run not found"})`);

  const arts = await gh(`/repos/${runnerRepo}/actions/runs/${run.id}/artifacts`);
  const art = ((await arts.json()).artifacts ?? []).find((a: any) => a.name === "paycheck-report" && !a.expired);
  if (!art) return failSafe(input, run.html_url, `the workflow finished with "${run.conclusion}" and produced no report`);

  let zip = await gh(`/repos/${runnerRepo}/actions/artifacts/${art.id}/zip`);
  if (zip.status >= 300 && zip.status < 400) zip = await fetch(zip.headers.get("location")!, { signal: AbortSignal.timeout(60_000) }); // blob storage: no auth header
  if (!zip.ok) throw new Error(`could not download the report: ${zip.status}`);
  const file = unzip(Buffer.from(await zip.arrayBuffer())).get("report.json");
  if (!file) return failSafe(input, run.html_url, "the artifact has no report.json");
  const report = JSON.parse(file.toString("utf8")) as RunnerReport;
  return { ...report, runUrl: report.runUrl ?? run.html_url };
}

/** No report means the checks did not run. That is never a pass and never a fail: escalate to a human. */
function failSafe(input: RunnerInput, runUrl: string, why: string): RunnerReport {
  const now = new Date().toISOString();
  return {
    schema: "paycheck.runner/v1",
    repo: input.repo,
    commit: input.commit,
    baseCommit: input.spec.repo.baseCommit,
    image: null,
    checks: [{ id: "runner", type: "integrity", status: "error", detail: `${why} (${runUrl})` }],
    verdict: "escalate",
    runUrl,
    startedAt: now,
    finishedAt: now,
  };
}
