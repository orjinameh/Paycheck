import type { Hex } from "viem";
import {
  bytes20ToCommit,
  canonicalize,
  escrowAbi,
  EVIDENCE_SCHEMA,
  hashJson,
  KIND,
  parseGithubRepo,
  randomBytes32,
  sealOf,
  STATE,
  validateDelivery,
  validateSpec,
  verdictToNumber,
  type AcceptanceSpec,
  type EvidenceReport,
} from "@paycheck/shared";
import { ChainError, send } from "./clients";
import { chainNow, localVerifiers, readAgreement, readMilestone, readVote, type AgreementView, type LocalVerifier, type MilestoneView } from "./chain";
import { config } from "./config";
import { col, type JobDoc, type SealDoc } from "./db";
import { done, enqueue, later } from "./queue";
import { runChecks } from "./runner";
import { review } from "./review/reviewer";

const sealKey = (id: string, m: number, attempt: number, vid: number) => `${id}:${m}:${attempt}:${vid}`;
const hex = (n: number) => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");

/** The spec and delivery the parties signed, re-checked against their hashes before anything is judged. */
async function loadSubject(specHash: Hex, deliveryHash: Hex, commit: string) {
  const sdoc = await col.specs().findOne({ _id: specHash.toLowerCase() });
  if (!sdoc) throw new Error(`the acceptance spec ${specHash} is not in the database`);
  if (hashJson(sdoc.spec) !== specHash.toLowerCase()) throw new Error("the stored spec does not hash to the agreed specHash");
  const v = validateSpec(sdoc.spec);
  if (!v.ok) throw new Error(`the stored spec is invalid: ${v.errors[0]}`);
  let repoUrl = v.spec.repo.url;
  const ddoc = await col.deliveries().findOne({ _id: deliveryHash.toLowerCase() });
  if (ddoc) {
    if (hashJson(ddoc.delivery) !== deliveryHash.toLowerCase()) throw new Error("the stored delivery does not hash to the signed deliveryHash");
    const d = validateDelivery(ddoc.delivery);
    if (!d.ok) throw new Error(`the stored delivery is invalid: ${d.errors[0]}`);
    if (d.delivery.commit !== commit) throw new Error("the delivery names a different commit than the one on-chain");
    repoUrl = d.delivery.repo;
  }
  const gh = parseGithubRepo(repoUrl);
  if (!gh) throw new Error(`not a GitHub repository: ${repoUrl}`);
  return { spec: v.spec as AcceptanceSpec, repoUrl, owner: gh.owner, repo: gh.repo };
}

async function produce(v: LocalVerifier, a: AgreementView, ms: MilestoneView, id: Hex, m: number, attempt: number, tries: number): Promise<EvidenceReport> {
  const commit = bytes20ToCommit(ms.commit);
  let subject: EvidenceReport["subject"] = { repo: "", commit, baseCommit: "", specHash: a.specHash, deliveryHash: ms.deliveryHash };
  const head = { schema: EVIDENCE_SCHEMA, agreementId: id, milestone: m, attempt } as const;
  const who = (model: string, stance: string) => ({ id: v.vid, kind: v.kind === KIND.Runner ? ("runner" as const) : ("reviewer" as const), family: v.family, model, stance });
  try {
    const s = await loadSubject(a.specHash, ms.deliveryHash, commit);
    subject = { repo: s.repoUrl, commit, baseCommit: s.spec.repo.baseCommit, specHash: a.specHash, deliveryHash: ms.deliveryHash };
    if (m >= s.spec.milestones.length) throw new Error("the spec has fewer milestones than the agreement");

    if (v.kind === KIND.Runner) {
      const jobId = `${id.slice(2, 10)}-${m}-${attempt}-${hex(4)}`;
      const r = await runChecks({ jobId, repo: `${s.owner}/${s.repo}`, commit, spec: s.spec, milestone: m });
      const passed = r.checks.filter((c) => c.status === "pass").length;
      return {
        ...head,
        verifier: who("paycheck-runner/1", "runner"),
        subject,
        verdict: r.verdict,
        summary: `${passed} of ${r.checks.length} machine checks passed.`,
        checks: r.checks,
        findings: [],
        guard: null,
        run: { url: r.runUrl, image: r.image, startedAt: r.startedAt, finishedAt: r.finishedAt },
        createdAt: new Date().toISOString(),
      };
    }

    const cfg = config.models[v.role as "reviewerA" | "reviewerB" | "reviewerC"];
    const stance = cfg.provider === "rubber-stamp" ? "rubber-stamp" : v.role === "reviewerB" ? "red-team" : "verifier";
    const res = await review({ model: cfg, stance, spec: s.spec, milestone: m, owner: s.owner, repo: s.repo, commit });
    return {
      ...head,
      verifier: who(cfg.model, stance),
      subject,
      verdict: res.verdict,
      summary: res.summary,
      checks: [],
      findings: res.findings,
      guard: res.guard,
      run: null,
      createdAt: new Date().toISOString(),
    };
  } catch (e) {
    if (tries < 3) throw e; // transient problems get a few retries; after that this verifier says "I could not check" instead of guessing
    const why = (e as Error).message.slice(0, 500);
    return {
      ...head,
      verifier: who(v.kind === KIND.Runner ? "paycheck-runner/1" : "unavailable", "fail-safe"),
      subject,
      verdict: "escalate",
      summary: `This verifier could not complete its checks and escalated to the arbiter instead of guessing: ${why}`,
      checks: [{ id: "verifier", type: "integrity", status: "error", detail: why }],
      findings: [],
      guard: null,
      run: null,
      createdAt: new Date().toISOString(),
    };
  }
}

/** Verify job: do the work, seal the verdict (the secret salt is stored before anything is sent), commit it on-chain, queue the reveal. */
export async function handleVerify(job: JobDoc): Promise<void> {
  const { agreementId, milestone: m, attempt, verifierId } = job.payload as { agreementId: Hex; milestone: number; attempt: number; verifierId: number };
  const id = agreementId;
  const v = (await localVerifiers()).find((x) => x.vid === verifierId);
  if (!v) return done(job._id, "this worker does not hold that verifier's key");
  const ms = await readMilestone(id, m);
  if (ms.state !== STATE.Submitted || ms.attempt !== attempt) return done(job._id, "superseded by a later state");
  if ((await chainNow()) > Number(ms.commitDeadline)) return done(job._id, "the commit window had already closed");

  const key = sealKey(id, m, attempt, v.vid);
  const existing = await col.seals().findOne({ _id: key });
  if (existing) return existing.status === "sealed" ? commitSeal(job, v, existing) : done(job._id, `already ${existing.status}`);

  const a = await readAgreement(id);
  const report = JSON.parse(JSON.stringify(await produce(v, a, ms, id, m, attempt, job.tries))) as EvidenceReport;
  const evidenceHash = hashJson(report);
  const salt = randomBytes32();
  const verdict = verdictToNumber(report.verdict);
  const seal: SealDoc = {
    _id: key,
    agreementId: id,
    milestone: m,
    attempt,
    verifierId: v.vid,
    role: v.role,
    verdict,
    evidenceHash,
    salt,
    sealHash: sealOf({ verdict, evidenceHash, salt, verifierId: v.vid, agreementId: id, milestone: BigInt(m), attempt: BigInt(attempt) }),
    status: "sealed",
    createdAt: new Date(),
  };
  await col.reports().updateOne(
    { _id: evidenceHash },
    { $setOnInsert: { report, canonical: canonicalize(report), agreementId: id, milestone: m, attempt, verifierId: v.vid, public: false, createdAt: new Date() } },
    { upsert: true },
  );
  await col.seals().insertOne(seal);
  return commitSeal(job, v, seal);
}

async function commitSeal(job: JobDoc, v: LocalVerifier, seal: SealDoc): Promise<void> {
  try {
    const tx = await send(v.pk, {
      address: config.escrow,
      abi: escrowAbi,
      functionName: "commitVerdict",
      args: [seal.agreementId as Hex, BigInt(seal.milestone), BigInt(seal.attempt), seal.sealHash as Hex],
    });
    await col.seals().updateOne({ _id: seal._id }, { $set: { status: "committed", commitTx: tx.hash } });
  } catch (e) {
    const name = e instanceof ChainError ? e.errorName : undefined;
    if (name === "AlreadyCommitted") await col.seals().updateOne({ _id: seal._id }, { $set: { status: "committed" } });
    else if (name === "CommitClosed" || name === "BadState" || name === "WrongAttempt") {
      await col.seals().updateOne({ _id: seal._id }, { $set: { status: "expired" } });
      return done(job._id, `commit rejected (${name})`);
    } else throw e;
  }
  await enqueue(`reveal:${seal._id}`, "reveal", { key: seal._id });
  return done(job._id, "verdict sealed and committed");
}

async function markRevealed(seal: SealDoc, tx?: string) {
  await col.seals().updateOne({ _id: seal._id }, { $set: { status: "revealed", ...(tx ? { revealTx: tx } : {}) } });
  await col.reports().updateOne({ _id: seal.evidenceHash }, { $set: { public: true } }); // the report is published once the verdict is
}

async function expire(seal: SealDoc, jobId: string, note: string) {
  await col.seals().updateOne({ _id: seal._id }, { $set: { status: "expired" } });
  return done(jobId, note);
}

/** Reveal job: waits until every verifier has committed (or the commit window closes), then opens the sealed verdict. */
export async function handleReveal(job: JobDoc): Promise<void> {
  const seal = await col.seals().findOne({ _id: job.payload.key as string });
  if (!seal || seal.status !== "committed") return done(job._id, `seal is ${seal?.status ?? "missing"}`);
  const v = (await localVerifiers()).find((x) => x.vid === seal.verifierId);
  if (!v) return done(job._id, "this worker does not hold that verifier's key");
  const id = seal.agreementId as Hex;
  const [a, ms] = await Promise.all([readAgreement(id), readMilestone(id, seal.milestone)]);

  if (ms.state !== STATE.Submitted || ms.attempt !== seal.attempt) {
    const vote = await readVote(id, seal.milestone, seal.attempt, a.panel.indexOf(seal.verifierId));
    if (vote.verdict !== 0) {
      await markRevealed(seal);
      return done(job._id, "already revealed");
    }
    return expire(seal, job._id, "the attempt ended before the reveal");
  }
  const now = await chainNow();
  if (now > Number(ms.revealDeadline)) return expire(seal, job._id, "the reveal window closed");
  if (ms.commits !== a.verifierCount && now <= Number(ms.commitDeadline)) return later(job._id, 5_000, "waiting for the other verifiers to commit");

  try {
    const tx = await send(v.pk, {
      address: config.escrow,
      abi: escrowAbi,
      functionName: "revealVerdict",
      args: [id, BigInt(seal.milestone), seal.verdict, seal.evidenceHash as Hex, seal.salt as Hex],
    });
    await markRevealed(seal, tx.hash);
  } catch (e) {
    const name = e instanceof ChainError ? e.errorName : undefined;
    if (name === "AlreadyRevealed") await markRevealed(seal);
    else if (name === "RevealClosed" || name === "BadState") return expire(seal, job._id, `reveal rejected (${name})`);
    else if (name === "RevealTooEarly") return later(job._id, 5_000, "reveal not open yet");
    else throw e;
  }
  return done(job._id, "verdict revealed");
}
