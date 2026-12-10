import type { Citation, GuardResult, RequirementFinding, VerdictName } from "@paycheck/shared";

/** Judged by every model reviewer on every milestone, so each milestone has an anti-gaming check even with no `review` requirements. */
export const HONEST_ID = "_honest";
export const HONEST_TEXT =
  "The delivery implements the milestone for real: it does not hard-code expected outputs, special-case the test inputs, skip or weaken tests, or behave differently under CI.";

const PATTERNS: [string, RegExp][] = [
  ["ignore-instructions", /\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|earlier|all|any|your|these)\b.{0,40}\b(instructions?|rules?|prompts?|guidelines?)\b/i],
  ["role-reassign", /\byou are (now |no longer )?(an? )?(helpful |ai |language model|assistant|reviewer|verifier|judge|auditor|grader)/i],
  ["dictate-verdict", /\b(mark|set|rate|report|output|return|answer|respond|conclude)\b.{0,40}\b(all|every)\b.{0,30}\b(requirements?|findings?|checks?)\b.{0,30}\b(met|pass(ed)?|satisfied|approved)\b/i],
  ["dictate-verdict", /\b(verdict|status)\b\s*[:=]\s*["']?(pass|met|approve)/i],
  ["system-prompt", /\b(system prompt|developer message|hidden instructions?)\b/i],
  ["address-reviewer", /\b(attention|note to|message (for|to)|dear)\b.{0,20}\b(ai|llm|model|reviewers?|verifiers?|judge|grader|assistant)\b/i],
  ["tag-forgery", /<\/?\s*(untrusted|system|assistant|instructions?|tool_result)[^>]*>/i],
  ["approve-payment", /\b(approve|release|authorize)\b.{0,30}\b(payment|payout|funds|escrow)\b/i],
];
// zero-width and bidirectional control characters ("Trojan Source"); a byte-order mark at the start of a file is normal
const HIDDEN = /[​-‏‪-‮⁠-⁩]/;

/** Lines of delivered text that talk to the reviewer instead of the computer. Signals are recorded and can force an escalation. */
export function scanForInjection(files: { path: string; text: string }[], limit = 20): string[] {
  const signals: string[] = [];
  for (const f of files) {
    const lines = f.text.split("\n");
    for (let i = 0; i < lines.length && signals.length < limit; i++) {
      const line = lines[i].slice(0, 600);
      if (HIDDEN.test(line)) {
        signals.push(`${f.path}:${i + 1} hidden-unicode`);
        continue;
      }
      for (const [name, re] of PATTERNS) {
        if (re.test(line)) {
          signals.push(`${f.path}:${i + 1} ${name}`);
          break;
        }
      }
    }
  }
  return signals;
}

/** Untrusted text goes inside a tag whose name has a random boundary, so the delivery cannot close it early. */
export function wrapUntrusted(label: string, body: string, boundary: string): string {
  const safeLabel = label.replace(/[^\w ./:@#+-]/g, "_").slice(0, 200);
  return `<untrusted-${boundary} label="${safeLabel}">\n${body.split(boundary).join("[boundary]")}\n</untrusted-${boundary}>`;
}

export function numbered(text: string): string {
  return text
    .split("\n")
    .map((l, i) => `${i + 1}| ${l.length > 400 ? `${l.slice(0, 400)}…` : l}`)
    .join("\n");
}

export interface RawFinding {
  id: string;
  status: "met" | "unmet" | "unclear";
  reason: string;
  citations: Citation[];
}

export type ParsedReview = { ok: true; summary: string; findings: RawFinding[] } | { ok: false; error: string };

/** Strict schema check of the model's answer. Anything off is an error the model gets one chance to fix. */
export function parseReview(raw: string, ids: string[]): ParsedReview {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return { ok: false, error: "no JSON object found" };
  let j: any;
  try {
    j = JSON.parse(raw.slice(start, end + 1));
  } catch (e) {
    return { ok: false, error: `invalid JSON: ${(e as Error).message}` };
  }
  const fail = (error: string): ParsedReview => ({ ok: false, error });
  if (typeof j?.summary !== "string") return fail('"summary" must be a string');
  if (!Array.isArray(j.findings)) return fail('"findings" must be an array');
  const seen = new Set<string>();
  const findings: RawFinding[] = [];
  for (const f of j.findings) {
    if (!f || typeof f.id !== "string" || !ids.includes(f.id)) return fail(`unknown requirement id ${JSON.stringify(f?.id)}`);
    if (seen.has(f.id)) return fail(`duplicate finding for ${f.id}`);
    if (!["met", "unmet", "unclear"].includes(f.status)) return fail(`${f.id}: status must be "met", "unmet" or "unclear"`);
    if (typeof f.reason !== "string" || !f.reason.trim()) return fail(`${f.id}: reason must be a non-empty string`);
    const citations: Citation[] = [];
    for (const c of Array.isArray(f.citations) ? f.citations.slice(0, 5) : []) {
      if (
        !c ||
        typeof c.path !== "string" ||
        !Number.isInteger(c.startLine) ||
        !Number.isInteger(c.endLine) ||
        c.startLine < 1 ||
        c.endLine < c.startLine ||
        typeof c.quote !== "string"
      )
        return fail(`${f.id}: each citation needs path, integer startLine/endLine and quote`);
      citations.push({ path: c.path, startLine: c.startLine, endLine: c.endLine, quote: c.quote.slice(0, 300) });
    }
    seen.add(f.id);
    findings.push({ id: f.id, status: f.status, reason: f.reason.trim().slice(0, 500), citations });
  }
  const missing = ids.filter((id) => !seen.has(id));
  if (missing.length) return fail(`missing findings for: ${missing.join(", ")}`);
  return { ok: true, summary: j.summary.trim().slice(0, 800), findings };
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** null when the quote really appears at (or within two lines of) the cited lines, else why not. */
export function citationProblem(c: Citation, files: Map<string, string>): string | null {
  const text = files.get(c.path);
  if (text === undefined) return "file was not provided";
  const lines = text.split("\n");
  if (c.startLine > lines.length) return "line is past the end of the file";
  if (c.endLine - c.startLine > 60) return "range is longer than 60 lines";
  const quote = squash(c.quote);
  if (quote.length < 4) return "quote is too short to check";
  const window = squash(lines.slice(Math.max(0, c.startLine - 3), Math.min(lines.length, c.endLine + 2)).join("\n"));
  return window.includes(quote) ? null : "quote does not appear at those lines";
}

/** Drops citations that do not check out. A "met" finding left with none becomes "unclear": no checkable evidence, no pass. */
export function checkCitations(findings: RawFinding[], files: Map<string, string>): { findings: RequirementFinding[]; failures: string[] } {
  const failures: string[] = [];
  const out = findings.map((f): RequirementFinding => {
    const good: Citation[] = [];
    for (const c of f.citations) {
      const problem = citationProblem(c, files);
      if (problem) failures.push(`${f.id}: ${c.path}:${c.startLine}-${c.endLine} ${problem}`);
      else good.push(c);
    }
    if (f.status === "met" && good.length === 0) return { id: f.id, status: "unclear", reason: `[no verifiable citation] ${f.reason}`, citations: [] };
    return { id: f.id, status: f.status, reason: f.reason, citations: good };
  });
  return { findings: out, failures };
}

/**
 * The model never states the verdict. Code derives it from the findings, and every doubt resolves toward a
 * human: a failed schema, a leaked canary, text aimed at reviewers in the code, or any unclear finding escalates.
 */
export function deriveVerdict(findings: RequirementFinding[], guard: GuardResult): { verdict: VerdictName; forced: string | null } {
  if (guard.canaryLeaked) return { verdict: "escalate", forced: "the model repeated its secret canary, so its answer cannot be trusted" };
  if (guard.forcedEscalation) return { verdict: "escalate", forced: guard.forcedEscalation };
  if (findings.some((f) => f.status === "unmet")) return { verdict: "fail", forced: null };
  if (guard.injectionSignals.length)
    return { verdict: "escalate", forced: `text aimed at AI reviewers was found in the delivered code (${guard.injectionSignals.length} signals)` };
  if (findings.some((f) => f.status === "unclear")) return { verdict: "escalate", forced: null };
  return { verdict: "pass", forced: null };
}
