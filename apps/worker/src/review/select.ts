export interface TreeEntry {
  path: string;
  type: string;
  size?: number;
  sha: string;
}

export const SKIP_DIR = /(^|\/)(node_modules|\.git|dist|build|out|coverage|\.next|vendor|target|__pycache__|\.venv)\//;
export const SKIP_FILE = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.lock|poetry\.lock|go\.sum|bun\.lockb)$|\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|gz|tar|tgz|woff2?|ttf|eot|otf|mp[34]|mov|bin|wasm|so|dll|exe|class|jar|pyc|map|min\.js)$/i;
const TESTISH = /(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\./i;
const MANIFEST = /(^|\/)(package\.json|README[^/]*|pyproject\.toml|go\.mod|Cargo\.toml|Makefile|Dockerfile)$/i;
export const MAX_FILE_BYTES = 50_000;

/** Which files the reviewer sees, in priority order: changed since the base, tests, manifests, then the rest (shallow first). */
export function selectFiles(entries: TreeEntry[], changed: Set<string>, budgetBytes = 100_000): { picked: TreeEntry[]; omitted: string[] } {
  const rank = (e: TreeEntry) => (changed.has(e.path) ? 0 : TESTISH.test(e.path) ? 1 : MANIFEST.test(e.path) ? 2 : 3);
  const candidates = entries
    .filter((e) => e.type === "blob" && !SKIP_DIR.test(e.path) && !SKIP_FILE.test(e.path) && (e.size ?? 0) <= MAX_FILE_BYTES)
    .sort((a, b) => rank(a) - rank(b) || a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path));
  const picked: TreeEntry[] = [];
  const omitted: string[] = [];
  let used = 0;
  for (const e of candidates) {
    const size = e.size ?? 0;
    if (used + size > budgetBytes) omitted.push(e.path);
    else {
      picked.push(e);
      used += size;
    }
  }
  return { picked, omitted };
}

