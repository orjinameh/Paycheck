import { config } from "../config";
import { SKIP_FILE, selectFiles, type TreeEntry } from "./select";

const API = "https://api.github.com";

async function gh(path: string): Promise<any> {
  const token = config.github.readToken ?? config.github.dispatchToken;
  const res = await fetch(`${API}${path}`, {
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "paycheck-worker",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`GitHub ${res.status} for ${path.split("?")[0]}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

export interface RepoSnapshot {
  files: { path: string; text: string }[];
  allPaths: string[];
  patches: { path: string; status: string; patch: string }[];
  omitted: string[];
  treeTruncated: boolean;
}

async function pool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

export async function snapshotRepo(owner: string, name: string, commit: string, baseCommit: string): Promise<RepoSnapshot> {
  const tree = await gh(`/repos/${owner}/${name}/git/trees/${commit}?recursive=1`);
  const entries: TreeEntry[] = tree.tree ?? [];

  let changedFiles: { filename: string; status: string; patch?: string }[] = [];
  try {
    const cmp = await gh(`/repos/${owner}/${name}/compare/${baseCommit}...${commit}`);
    changedFiles = cmp.files ?? [];
  } catch {
    // base commit not reachable from this repo: review the tree as a whole
  }
  const changed = new Set(changedFiles.filter((f) => f.status !== "removed").map((f) => f.filename));

  const { picked, omitted } = selectFiles(entries, changed);
  const loaded = await pool(picked, 6, async (e) => {
    const blob = await gh(`/repos/${owner}/${name}/git/blobs/${e.sha}`);
    const text = blob.encoding === "base64" ? Buffer.from(blob.content, "base64").toString("utf8") : String(blob.content);
    return text.includes("\u0000") ? null : { path: e.path, text };
  });

  let patchBytes = 0;
  const patches = changedFiles
    .filter((f) => f.patch && !SKIP_FILE.test(f.filename))
    .map((f) => ({ path: f.filename, status: f.status, patch: f.patch! }))
    .filter((p) => (patchBytes += p.patch.length) <= 40_000);

  return {
    files: loaded.filter((f): f is { path: string; text: string } => f !== null),
    allPaths: entries.filter((e) => e.type === "blob").map((e) => e.path),
    patches,
    omitted,
    treeTruncated: Boolean(tree.truncated),
  };
}
