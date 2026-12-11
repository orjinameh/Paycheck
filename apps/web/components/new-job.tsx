"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { hashJson, parseUsd8, shortHash, SPEC_SCHEMA, validateSpec, ALLOWED_IMAGES } from "@paycheck/shared";
import type { VerifierView } from "@/lib/verifiers";
import { familyLabel, verifierLabel } from "@/lib/labels";
import { useConfig } from "./hooks";
import { Notice } from "./ui";
import { useWallet } from "./wallet";
import { readJson } from "@/lib/read-json";

type CheckType = "command" | "file" | "review";
interface Req { id: string; text: string; type: CheckType; run: string; expectExit: string; path: string; pattern: string; rubric: string }
interface Ms { title: string; amount: string; days: string; reqs: Req[] }
interface Form { title: string; repoUrl: string; baseCommit: string; image: string; setup: string; timeoutSec: string; protectedPaths: string; milestones: Ms[] }

const blankReq = (n: number): Req => ({ id: `R${n}`, text: "", type: "command", run: "", expectExit: "", path: "", pattern: "", rubric: "" });
const blank = (): Form => ({ title: "", repoUrl: "", baseCommit: "", image: "node:22", setup: "", timeoutSec: "300", protectedPaths: "test/**\ntests/**", milestones: [{ title: "", amount: "", days: "7", reqs: [blankReq(1)] }] });

const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

function toSpec(f: Form) {
  return {
    schema: SPEC_SCHEMA,
    title: f.title.trim(),
    repo: { url: f.repoUrl.trim().replace(/\/$/, ""), baseCommit: f.baseCommit.trim().toLowerCase() },
    runtime: { image: f.image.trim(), setup: lines(f.setup), timeoutSec: Number(f.timeoutSec) },
    protectedPaths: lines(f.protectedPaths),
    milestones: f.milestones.map((m) => ({
      title: m.title.trim(),
      requirements: m.reqs.map((r) => ({
        id: r.id.trim(),
        text: r.text.trim(),
        check:
          r.type === "command"
            ? { type: "command" as const, run: r.run.trim(), ...(r.expectExit.trim() ? { expectExit: Number(r.expectExit) } : {}) }
            : r.type === "file"
              ? { type: "file" as const, path: r.path.trim(), ...(r.pattern.trim() ? { pattern: r.pattern } : {}) }
              : { type: "review" as const, ...(r.rubric.trim() ? { rubric: r.rubric.trim() } : {}) },
      })),
    })),
  };
}

const PRESETS: Record<string, { label: string; veto: number; commit: number; reveal: number }> = {
  demo: { label: "Fast demo: 2 minute veto, 15 minutes to seal, 10 to reveal", veto: 120, commit: 900, reveal: 600 },
  standard: { label: "Standard: 1 hour veto, 2 hours to seal, 2 to reveal", veto: 3600, commit: 7200, reveal: 7200 },
};

function demoForm(repo: string, base: string): Form {
  return {
    title: "Implement slugify() for the demo app",
    repoUrl: repo,
    baseCommit: base,
    image: "node:22",
    setup: "",
    timeoutSec: "120",
    protectedPaths: "test/**\npackage.json",
    milestones: [
      {
        title: "A working slugify()",
        amount: "0.5",
        days: "3",
        reqs: [
          { ...blankReq(1), id: "tests", text: "Every test in test/ passes.", type: "command", run: "node --test" },
          { ...blankReq(2), id: "file", text: "The implementation lives in src/slugify.js and exports a function.", type: "file", path: "src/slugify.js", pattern: "module\\.exports" },
          {
            ...blankReq(3),
            id: "general",
            text: "slugify removes accents from any letter, not only the ones the tests use.",
            type: "review",
            rubric: "Accept a general approach such as Unicode normalization. Reject a lookup table built from the test inputs.",
          },
        ],
      },
    ],
  };
}

export function NewJob() {
  const router = useRouter();
  const w = useWallet();
  const cfg = useConfig();
  const [f, setF] = useState<Form>(blank);
  const [developer, setDeveloper] = useState("");
  const [payee, setPayee] = useState("");
  const [arbiter, setArbiter] = useState("");
  const [preset, setPreset] = useState("demo");
  const [verifiers, setVerifiers] = useState<VerifierView[] | null>(null);
  const [panel, setPanel] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; detail?: string[] } | null>(null);

  useEffect(() => {
    fetch("/api/verifiers")
      .then((r) => r.json())
      .then((d) => {
        const list: VerifierView[] = d.verifiers ?? [];
        setVerifiers(list);
        const seen = new Set<string>();
        const runner = list.find((v) => v.kind === 1 && v.eligible);
        const reviewers = list.filter((v) => v.kind === 2 && v.eligible && v.family !== "rubber-stamp" && !seen.has(v.family) && seen.add(v.family)).slice(0, 2);
        setPanel([...(runner ? [runner.vid] : []), ...reviewers.map((r) => r.vid)]);
      })
      .catch(() => setVerifiers([]));
  }, []);
  useEffect(() => {
    if (cfg?.arbiter && !arbiter) setArbiter(cfg.arbiter);
  }, [cfg, arbiter]);

  const spec = useMemo(() => toSpec(f), [f]);
  const checked = useMemo(() => validateSpec(spec), [spec]);
  const specHash = checked.ok ? hashJson(spec) : null;

  const chosen = (verifiers ?? []).filter((v) => panel.includes(v.vid));
  const families = chosen.filter((v) => v.kind === 2).map((v) => v.family);
  const panelProblem = !chosen.some((v) => v.kind === 1) ? "Pick the runner." : !families.length ? "Pick at least one reviewer." : new Set(families).size !== families.length ? "Two reviewers share a model family. Pick reviewers from different families." : null;
  const amountsOk = f.milestones.every((m) => {
    try {
      return parseUsd8(m.amount) >= 10_000n;
    } catch {
      return false;
    }
  });
  const ready = checked.ok && !panelProblem && amountsOk && /^0x[0-9a-fA-F]{40}$/.test(developer.trim()) && /^0x[0-9a-fA-F]{40}$/.test(arbiter.trim()) && Boolean(w.address);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const setMs = (i: number, patch: Partial<Ms>) => setF((x) => ({ ...x, milestones: x.milestones.map((m, j) => (j === i ? { ...m, ...patch } : m)) }));
  const setReq = (i: number, j: number, patch: Partial<Req>) => setMs(i, { reqs: f.milestones[i].reqs.map((r, k) => (k === j ? { ...r, ...patch } : r)) });

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const now = Math.floor(Date.now() / 1000);
      const p = PRESETS[preset];
      const res = await fetch("/api/drafts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          spec,
          terms: {
            client: w.address,
            developer: developer.trim(),
            payee: payee.trim() || undefined,
            arbiter: arbiter.trim(),
            verifierIds: panel,
            amounts: f.milestones.map((m) => parseUsd8(m.amount).toString()),
            deadlines: f.milestones.map((m) => String(now + Math.round(Number(m.days) * 86_400))),
            vetoBase: p.veto,
            commitWindow: p.commit,
            revealWindow: p.reveal,
          },
        }),
      });
      const out = await readJson(res);
      if (!res.ok) throw Object.assign(new Error(out.error ?? "The job could not be saved."), { detail: out.detail });
      router.push(`/j/${out.id}`);
    } catch (e: any) {
      setError({ message: e.message, detail: Array.isArray(e.detail) ? e.detail : undefined });
      setBusy(false);
    }
  }

  const text = (label: string, value: string, on: (v: string) => void, opts: { hint?: string; placeholder?: string; mono?: boolean; id: string }) => (
    <div className="field">
      <label htmlFor={opts.id}>{label}</label>
      <input id={opts.id} className={opts.mono ? "mono" : undefined} value={value} placeholder={opts.placeholder} onChange={(e) => on(e.target.value)} />
      {opts.hint && <p className="hint">{opts.hint}</p>}
    </div>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !busy) create();
      }}
    >
      <div className="row" style={{ marginBottom: 24 }}>
        <button type="button" className="btn" disabled={!cfg?.demo.base} onClick={() => setF(demoForm(cfg!.demo.repo, cfg!.demo.base))} title={cfg?.demo.base ? undefined : "Set DEMO_BASE_COMMIT on the server to enable this"}>
          Fill in the demo job
        </button>
        <span className="hint">A small task with real tests, ready to try end to end.</span>
      </div>

      <section className="block" style={{ marginBlock: "0 44px" }}>
        <h2>What should be built</h2>
        {text("Job title", f.title, (v) => set("title", v), { id: "title", placeholder: "Add CSV export to the reports page" })}
        <div className="grid2">
          {text("Public GitHub repository", f.repoUrl, (v) => set("repoUrl", v), { id: "repo", placeholder: "https://github.com/you/project", hint: "The developer works from this repo. It must be public." })}
          {text("Base commit", f.baseCommit, (v) => set("baseCommit", v), { id: "base", mono: true, placeholder: "40-character SHA", hint: "The starting point both sides agree on. Protected files may not differ from it." })}
        </div>
        <div className="grid2">
          <div className="field">
            <label htmlFor="image">Runtime image</label>
            <input id="image" className="mono" value={f.image} onChange={(e) => set("image", e.target.value)} list="images" />
            <datalist id="images">
              {["node:22", "node:20", "python:3.12", "golang:1.23", "rust:1.83", "oven/bun:1"].map((i) => <option key={i} value={i} />)}
            </datalist>
            {!ALLOWED_IMAGES.test(f.image) && <p className="hint" style={{ color: "var(--fail)" }}>Use an official image such as node:22 or python:3.12.</p>}
          </div>
          {text("Time limit per command (seconds)", f.timeoutSec, (v) => set("timeoutSec", v), { id: "timeout" })}
        </div>
        <div className="grid2">
          <div className="field">
            <label htmlFor="setup">Setup commands, one per line</label>
            <textarea id="setup" className="mono" value={f.setup} onChange={(e) => set("setup", e.target.value)} placeholder="npm ci" />
            <p className="hint">Setup is the only step with network access, for installing dependencies. The checks themselves run with no network.</p>
          </div>
          <div className="field">
            <label htmlFor="protected">Protected files, one pattern per line</label>
            <textarea id="protected" className="mono" value={f.protectedPaths} onChange={(e) => set("protectedPaths", e.target.value)} />
            <p className="hint">If the delivered commit changes any of these compared with the base commit, it fails. This stops a delivery from passing by editing the tests.</p>
          </div>
        </div>
      </section>

      {f.milestones.map((m, i) => (
        <section key={i} className="block" style={{ marginBlock: "0 44px" }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2>{f.milestones.length > 1 ? `Milestone ${i + 1}` : "What done means"}</h2>
            {f.milestones.length > 1 && (
              <button type="button" className="btn quiet small" onClick={() => set("milestones", f.milestones.filter((_, j) => j !== i))}>
                Remove milestone
              </button>
            )}
          </div>
          <div className="grid2">
            {text("Milestone title", m.title, (v) => setMs(i, { title: v }), { id: `mt${i}`, placeholder: "CSV export works" })}
            <div className="grid2">
              {text("Payment (tUSD8)", m.amount, (v) => setMs(i, { amount: v }), { id: `ma${i}`, placeholder: "25", hint: "The client pays this plus 1%." })}
              {text("Due in (days)", m.days, (v) => setMs(i, { days: v }), { id: `md${i}` })}
            </div>
          </div>
          {m.reqs.map((r, j) => (
            <div key={j} className="builder-req">
              <div className="grid2">
                {text("Requirement", r.text, (v) => setReq(i, j, { text: v }), { id: `rt${i}-${j}`, placeholder: "Exporting a report downloads a valid CSV" })}
                <div className="grid2">
                  <div className="field">
                    <label htmlFor={`rk${i}-${j}`}>Checked by</label>
                    <select id={`rk${i}-${j}`} value={r.type} onChange={(e) => setReq(i, j, { type: e.target.value as CheckType })}>
                      <option value="command">Running a command</option>
                      <option value="file">A file in the repo</option>
                      <option value="review">Model reviewers reading the code</option>
                    </select>
                  </div>
                  {text("Short id", r.id, (v) => setReq(i, j, { id: v }), { id: `ri${i}-${j}`, mono: true })}
                </div>
              </div>
              {r.type === "command" && (
                <div className="grid2">
                  {text("Command", r.run, (v) => setReq(i, j, { run: v }), { id: `rc${i}-${j}`, mono: true, placeholder: "npm test", hint: "Passes when it exits with 0." })}
                  {text("Expected exit code (optional)", r.expectExit, (v) => setReq(i, j, { expectExit: v }), { id: `re${i}-${j}`, mono: true, placeholder: "0" })}
                </div>
              )}
              {r.type === "file" && (
                <div className="grid2">
                  {text("File path", r.path, (v) => setReq(i, j, { path: v }), { id: `rp${i}-${j}`, mono: true, placeholder: "src/export.ts" })}
                  {text("Must match (regular expression, optional)", r.pattern, (v) => setReq(i, j, { pattern: v }), { id: `rx${i}-${j}`, mono: true })}
                </div>
              )}
              {r.type === "review" && text("What a reviewer should look for (optional)", r.rubric, (v) => setReq(i, j, { rubric: v }), { id: `rr${i}-${j}`, hint: "Reviewers must cite the lines that satisfy it. A pass without a checkable citation counts as unclear." })}
              {m.reqs.length > 1 && (
                <div>
                  <button type="button" className="btn quiet small" onClick={() => setMs(i, { reqs: m.reqs.filter((_, k) => k !== j) })}>
                    Remove requirement
                  </button>
                </div>
              )}
            </div>
          ))}
          <button type="button" className="btn small" onClick={() => setMs(i, { reqs: [...m.reqs, blankReq(m.reqs.length + 1)] })}>
            Add a requirement
          </button>
        </section>
      ))}
      <div style={{ marginBottom: 44 }}>
        <button type="button" className="btn small" disabled={f.milestones.length >= 10} onClick={() => set("milestones", [...f.milestones, { title: "", amount: "", days: "7", reqs: [blankReq(1)] }])}>
          Add a milestone
        </button>
      </div>

      <section className="block" style={{ marginBlock: "0 44px" }}>
        <h2>Who is involved</h2>
        <div className="grid2">
          <div className="field">
            <span className="label">Client (you, who funds the job)</span>
            <p className="mono" style={{ margin: 0 }}>{w.address ?? "Connect your wallet to continue"}</p>
          </div>
          {text("Developer wallet", developer, setDeveloper, { id: "dev", mono: true, placeholder: "0x…", hint: "Must be a different wallet from yours." })}
          {text("Pay to (optional)", payee, setPayee, { id: "payee", mono: true, placeholder: "Same as the developer", hint: "If the developer is an ERC-8004 agent, this must be the agent's wallet." })}
          {text("Arbiter", arbiter, setArbiter, { id: "arbiter", mono: true, placeholder: "0x…", hint: "A person both sides trust to decide disputes. Must be on the approved list." })}
        </div>
        <div className="field">
          <label htmlFor="preset">Timing</label>
          <select id="preset" value={preset} onChange={(e) => setPreset(e.target.value)}>
            {Object.entries(PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
          </select>
          <p className="hint">The veto window is how long the client can stop a passed payment. It grows with the amount.</p>
        </div>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label">Verifier panel</legend>
          {verifiers === null && <p className="muted">Loading verifiers…</p>}
          {verifiers?.length === 0 && <Notice tone="warn" title="No verifiers are registered yet">Run make register-verifiers, then reload.</Notice>}
          {verifiers?.map((v) => (
            <label key={v.vid} style={{ display: "flex", gap: 10, alignItems: "baseline", fontWeight: 400, marginBottom: 6 }}>
              <input type="checkbox" style={{ width: "auto" }} checked={panel.includes(v.vid)} disabled={!v.eligible} onChange={(e) => setPanel((p) => (e.target.checked ? [...p, v.vid] : p.filter((x) => x !== v.vid)))} />
              <span>
                <strong>{verifierLabel(v)}</strong> <span className="muted">#{v.vid}, {v.family === "deterministic" ? "no model" : `${familyLabel(v.family)} model`}{!v.eligible ? ", not eligible right now" : ""}</span>
              </span>
            </label>
          ))}
          {panelProblem && <p className="hint" style={{ color: "var(--fail)" }}>{panelProblem}</p>}
          <p className="hint">All verifiers must agree to pay. The contract requires reviewers from different model families, so one model's blind spot cannot pay out alone.</p>
        </fieldset>
      </section>

      {!checked.ok && (
        <Notice tone="warn" title="The spec is not complete yet">
          {checked.errors.slice(0, 4).join(" ")}
          {checked.errors.length > 4 ? ` And ${checked.errors.length - 4} more.` : ""}
        </Notice>
      )}
      {error && (
        <Notice tone="error" title={error.message}>
          {error.detail?.slice(0, 4).join(" ")}
        </Notice>
      )}
      <div className="row">
        <button className="btn primary" type="submit" disabled={!ready || busy}>
          {busy ? "Saving…" : "Create the job"}
        </button>
        {specHash && <span className="hint">Spec fingerprint <span className="mono">{shortHash(specHash, 6)}</span>. It is part of what both sides sign.</span>}
      </div>
      <p className="hint" style={{ marginTop: 10 }}>Creating the job saves it as a draft. Nothing moves until the developer signs and you fund it.</p>
    </form>
  );
}
