import { hashJson, parseUsd8, validateSpec, STATE_LABEL, VERDICT_LABEL } from "@paycheck/shared";
import type { Hex } from "viem";
import { createDraft, fundJob, fundingTypedDataFor, getReport, parseJobId, saveTermsSignature, submissionTypedDataFor, submitWork } from "./actions";
import { cfg } from "./config";
import { HttpError, plain } from "./http";
import { getJob } from "./jobs";
import { nextStep } from "./next";
import { verifierLabel } from "./labels";
import { listVerifiers } from "./verifiers";

export const PROTOCOL = "2025-03-26";

interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (args: any) => Promise<unknown>;
}

const str = (description: string) => ({ type: "string", description });
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const JOB = str("The job id: 0x followed by 64 hex characters.");
const SIG = str("65-byte EIP-712 signature as 0x hex.");
const DELIVERY = {
  type: "object",
  description: "What is being delivered: a public GitHub repo and the exact 40-character commit SHA.",
  properties: { schema: { const: "paycheck.delivery/v1" }, repo: str("https://github.com/owner/repo"), commit: str("40-character lowercase commit SHA"), note: str("optional, up to 1000 characters") },
  required: ["schema", "repo", "commit"],
};

/** A compact status an agent can act on. */
export async function summarizeJob(id: Hex) {
  const j = await getJob(id);
  const milestones = j.milestones.map((ms) => ({
    milestone: ms.index,
    state: STATE_LABEL[ms.state],
    amount: ms.amount,
    deadline: new Date(ms.deadline * 1000).toISOString(),
    attempt: ms.attempt,
    commit: ms.attempt ? ms.commit : null,
    verdicts: ms.votes.map((v) => ({ verifier: verifierLabel(j.verifiers[v.vid] ?? { kind: 0, family: "?" }), sealed: v.committed, verdict: v.verdict ? VERDICT_LABEL[v.verdict] : null, report: v.reportPublic ? `${cfg.appUrl}/r/${v.evidenceHash}` : null })),
    next: nextStep(ms, j.now),
  }));
  return {
    jobId: j.id,
    url: `${cfg.appUrl}/j/${j.id}`,
    onChain: j.onChain,
    parties: j.agreement ? { client: j.agreement.client, developer: j.agreement.developer, payee: j.agreement.payee, arbiter: j.agreement.arbiter } : j.draft ? { client: j.draft.terms.client, developer: j.draft.terms.developer, payee: j.draft.terms.payee, arbiter: j.draft.terms.arbiter } : null,
    draft: j.draft ? { developerSigned: j.draft.devSigned, status: j.draft.status, next: j.draft.devSigned ? "The client signs the funding authorization (funding_typed_data, then fund_job)." : "The developer signs the terms (typed_data in create_job, then sign_terms)." } : null,
    total: j.total,
    milestones,
  };
}

export const TOOLS: Tool[] = [
  {
    name: "validate_spec",
    description: "Check an executable acceptance spec (paycheck.spec/v1) and return its hash. Nothing is stored.",
    inputSchema: obj({ spec: { type: "object", description: "The acceptance spec." } }, ["spec"]),
    run: async ({ spec }) => {
      const v = validateSpec(spec);
      return v.ok ? { ok: true, specHash: hashJson(v.spec) } : { ok: false, errors: v.errors };
    },
  },
  {
    name: "list_verifiers",
    description: "The registered verifiers: kind, model family, bond, and track record (missed reveals, overturned verdicts, secret-shopper failures). Pick a panel from these.",
    inputSchema: obj({}),
    run: async () => ({ verifiers: await listVerifiers() }),
  },
  {
    name: "create_job",
    description:
      "Draft a job: an acceptance spec plus payment terms for one or more milestones. Returns the job id and the EIP-712 typed data the developer must sign. Amounts are tUSD8 decimals; the client pays the amounts plus a 1% fee. The client and developer must be different wallets.",
    inputSchema: obj(
      {
        spec: { type: "object", description: "The acceptance spec (see validate_spec)." },
        client: str("Wallet that funds the job."),
        developer: str("Wallet that signs the terms and submits work."),
        payee: str("Wallet that is paid. Defaults to the developer."),
        arbiter: str("Approved arbiter wallet. Defaults to the server's arbiter."),
        amounts: { type: "array", items: { type: "string" }, description: 'One tUSD8 amount per milestone, e.g. ["25", "10.50"].' },
        deadlineDays: { type: "array", items: { type: "number" }, description: "Days from now until each milestone's deadline. Defaults to 7 each." },
        verifierIds: { type: "array", items: { type: "integer" }, description: "Panel verifier ids. Defaults to the runner plus two reviewers from different families." },
        vetoMinutes: { type: "number", description: "Base veto window for the client. Default 60." },
        commitMinutes: { type: "number", description: "How long verifiers have to seal verdicts. Default 60." },
        revealMinutes: { type: "number", description: "How long verifiers have to reveal them. Default 60." },
        devAgentId: { type: "integer", description: "Optional ERC-8004 agent id of the developer; the payee must then be the agent's wallet." },
      },
      ["spec", "client", "developer", "amounts"],
    ),
    run: async (a) => {
      const now = Math.floor(Date.now() / 1000);
      const amounts = (a.amounts as string[]).map((x) => parseUsd8(String(x)).toString());
      const days: number[] = a.deadlineDays ?? amounts.map(() => 7);
      return createDraft({
        spec: a.spec,
        terms: {
          client: a.client,
          developer: a.developer,
          payee: a.payee,
          arbiter: a.arbiter,
          amounts,
          deadlines: days.map((d) => String(now + Math.round(d * 86_400))),
          verifierIds: a.verifierIds,
          vetoBase: (a.vetoMinutes ?? 60) * 60,
          commitWindow: (a.commitMinutes ?? 60) * 60,
          revealWindow: (a.revealMinutes ?? 60) * 60,
          devAgentId: a.devAgentId,
        },
      });
    },
  },
  {
    name: "sign_terms",
    description: "Send the developer's signature over the job terms (the typed data from create_job).",
    inputSchema: obj({ jobId: JOB, signature: SIG }, ["jobId", "signature"]),
    run: async (a) => saveTermsSignature(parseJobId(a.jobId), a.signature),
  },
  {
    name: "funding_typed_data",
    description: "The EIP-3009 typed data the client signs to fund the job (receiveWithAuthorization to the escrow). The nonce is the job id.",
    inputSchema: obj({ jobId: JOB, validBefore: { type: "integer", description: "Unix seconds the authorization is valid until. Default: one hour from now." } }, ["jobId"]),
    run: async (a) => fundingTypedDataFor(parseJobId(a.jobId), a.validBefore),
  },
  {
    name: "fund_job",
    description: "Send the client's funding signature. The server creates the job on-chain and pays the gas. Needs the developer's signed terms first.",
    inputSchema: obj({ jobId: JOB, signature: SIG, validBefore: { type: "integer", description: "The validBefore used in the typed data you signed." } }, ["jobId", "signature", "validBefore"]),
    run: async (a) => fundJob(parseJobId(a.jobId), { signature: a.signature, validBefore: a.validBefore }),
  },
  {
    name: "get_job",
    description: "Status of a job: each milestone's state, the verdicts so far, and what has to happen next and who can do it.",
    inputSchema: obj({ jobId: JOB }, ["jobId"]),
    run: async (a) => summarizeJob(parseJobId(a.jobId)),
  },
  {
    name: "submission_typed_data",
    description: "The EIP-712 typed data the developer signs to submit a commit for a milestone. The attempt number comes from the chain.",
    inputSchema: obj({ jobId: JOB, milestone: { type: "integer", minimum: 0 }, delivery: DELIVERY }, ["jobId", "milestone", "delivery"]),
    run: async (a) => submissionTypedDataFor(parseJobId(a.jobId), a.milestone, a.delivery),
  },
  {
    name: "submit_work",
    description: "Send the signed submission. The server checks the commit exists in a public repo and submits on-chain; the developer pays no gas. Verification starts automatically.",
    inputSchema: obj({ jobId: JOB, milestone: { type: "integer", minimum: 0 }, delivery: DELIVERY, signature: SIG }, ["jobId", "milestone", "delivery", "signature"]),
    run: async (a) => submitWork(parseJobId(a.jobId), a.milestone, a.delivery, a.signature),
  },
  {
    name: "get_report",
    description: "A verifier's published evidence report (checks, cited findings, guard results) with proof it matches the hash revealed on-chain. Only revealed reports exist.",
    inputSchema: obj({ hash: str("The evidence hash from a revealed verdict.") }, ["hash"]),
    run: async (a) => getReport(a.hash),
  },
];

const INSTRUCTIONS =
  "PayCheck is an escrow on the Aevum testnet that pays developers only when independent verifiers agree a commit meets a signed, executable acceptance spec. " +
  "Typical developer-agent flow: get_job, submission_typed_data, sign locally with your wallet, submit_work. Typical client-agent flow: validate_spec, create_job, give the developer the job link or typed data, funding_typed_data, sign, fund_job. " +
  "You always sign with your own wallet; this server never holds your keys.";

export async function handleRpc(msg: any): Promise<unknown | null> {
  const id = msg?.id;
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id, result });
  const fail = (code: number, message: string, data?: unknown) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message, data } });
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return fail(-32600, "Invalid request");
  if (id === undefined) return null; // a notification: no reply
  switch (msg.method) {
    case "initialize":
      return ok({ protocolVersion: PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: { name: "paycheck", title: "PayCheck", version: "0.1.0" }, instructions: INSTRUCTIONS });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS.map(({ run: _run, ...t }) => t) });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === msg.params?.name);
      if (!tool) return fail(-32602, `Unknown tool: ${msg.params?.name}`);
      try {
        const out = await tool.run(msg.params?.arguments ?? {});
        return ok({ content: [{ type: "text", text: JSON.stringify(plain(out), null, 2) }] });
      } catch (e) {
        const text = e instanceof HttpError ? { error: e.message, detail: e.detail } : { error: "Unexpected error. Try again." };
        if (!(e instanceof HttpError)) console.error(e);
        return ok({ isError: true, content: [{ type: "text", text: JSON.stringify(text) }] });
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}
