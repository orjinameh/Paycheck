import { HttpError } from "./http";
import { cfg } from "./config";

/** The delivered commit must exist in a public repository, because the runner and reviewers read it without credentials. */
export async function assertPublicCommit(owner: string, repo: string, sha: string): Promise<void> {
  const headers: Record<string, string> = { accept: "application/vnd.github+json", "user-agent": "paycheck-web", ...(cfg.githubToken ? { authorization: `Bearer ${cfg.githubToken}` } : {}) };
  const info = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers, signal: AbortSignal.timeout(15_000) });
  if (info.status === 404) throw new HttpError(422, `GitHub says ${owner}/${repo} does not exist or is private. The repository must be public.`);
  if (!info.ok) throw new HttpError(502, `GitHub returned ${info.status} while checking the repository. Try again in a minute.`);
  if ((await info.json()).private) throw new HttpError(422, "The repository is private. The runner and reviewers can only read public repositories.");
  const commit = await fetch(`https://api.github.com/repos/${owner}/${repo}/commits/${sha}`, { headers, signal: AbortSignal.timeout(15_000) });
  if (commit.status === 404 || commit.status === 422) throw new HttpError(422, `Commit ${sha.slice(0, 7)} was not found in ${owner}/${repo}. Push it first.`);
  if (!commit.ok) throw new HttpError(502, `GitHub returned ${commit.status} while looking up the commit. Try again in a minute.`);
}
