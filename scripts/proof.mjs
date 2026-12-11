#!/usr/bin/env node
// Builds docs/PROOF.md from the chain itself: every funding, submission, verdict, ruling, payout and refund the
// escrow has emitted, grouped by job, each with its explorer link. Nothing is typed by hand.
// Usage (repo root): node scripts/proof.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { cast } from "./env.mjs";

const dep = JSON.parse(readFileSync("packages/shared/src/deployment.json", "utf8"));
const RPC = process.env.AEVUM_RPC_URL || "https://rpc-test.qday.info";
const EXPLORER = "https://explorer-test.qday.info";
const APP = process.env.APP_URL || "https://paycheck-swart.vercel.app";

const SIGS = {
  MilestoneFunded: "MilestoneFunded(bytes32,uint256,uint256,uint64)",
  WorkSubmitted: "WorkSubmitted(bytes32,uint256,uint256,bytes20,bytes32,uint8)",
  VerdictCommitted: "VerdictCommitted(bytes32,uint256,uint256,uint32,uint256)",
  VerdictRevealed: "VerdictRevealed(bytes32,uint256,uint256,uint32,uint8,bytes32)",
  AttemptTallied: "AttemptTallied(bytes32,uint256,uint256,uint8,uint64)",
  Vetoed: "Vetoed(bytes32,uint256,uint64)",
  ClientAccepted: "ClientAccepted(bytes32,uint256)",
  Ruled: "Ruled(bytes32,uint256,uint8)",
  VerdictOverturned: "VerdictOverturned(bytes32,uint256,uint32,uint256,address)",
  ShopperFailed: "ShopperFailed(bytes32,uint256,uint32,uint256)",
  AuditRevealed: "AuditRevealed(bytes32,uint256,bool)",
  Paid: "Paid(bytes32,uint256,address,uint256)",
  Refunded: "Refunded(bytes32,uint256,address,uint256)",
  FeeSettled: "FeeSettled(bytes32,uint256,uint256,uint256,uint256)",
};
const STATE = ["None", "Open", "Submitted", "Passed", "Failed", "Review", "Paid", "Refunded"];
const VERDICT = ["None", "Pass", "Fail", "Escalate"];
const RULING = ["None", "Pay", "Refund", "Reopen"];
const VERIFIER = { 1: "Runner", 2: "Reviewer A (DeepSeek)", 3: "Reviewer B (Moonshot)", 4: "Reviewer C (rubber-stamp)" };

const rpc = async (method, params) => {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(25_000) });
      const j = await r.json();
      if (j.error) throw new Error(j.error.message);
      return j.result;
    } catch (e) {
      if (i === 3) throw e;
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
};

const w = (data, i) => BigInt("0x" + data.slice(2 + i * 64, 2 + (i + 1) * 64));
const usd = (v) => (Number(v) / 1e6).toFixed(3).replace(/0+$/, "").replace(/\.$/, ".0") + " tUSD8";
const short = (h) => `${h.slice(0, 10)}…${h.slice(-6)}`;

export function describe(name, topics, data) {
  const vid = topics[3] ? Number(BigInt(topics[3])) : undefined;
  const who = (n) => VERIFIER[n] ?? `Verifier #${n}`;
  switch (name) {
    case "MilestoneFunded": return `Funded ${usd(w(data, 0))} into escrow`;
    case "WorkSubmitted": return `Attempt ${w(data, 0)} submitted, commit ${data.slice(2 + 64, 2 + 64 + 14)}…`;
    case "VerdictCommitted": return `${who(Number(BigInt(topics[3])))} sealed a verdict, ${usd(w(data, 1))} of its bond locked behind it`;
    case "VerdictRevealed": return `${who(vid)} revealed: **${VERDICT[Number(w(data, 1))]}**`;
    case "AttemptTallied": return `Panel tally for attempt ${w(data, 0)}: **${STATE[Number(w(data, 1))]}**`;
    case "Vetoed": return "Client vetoed the pass";
    case "ClientAccepted": return "Client accepted early";
    case "Ruled": return `Arbiter ruled: **${RULING[Number(w(data, 0))]}**`;
    case "VerdictOverturned": return `${who(vid)}'s verdict overturned, ${usd(w(data, 0))} slashed`;
    case "ShopperFailed": return `${who(vid)} failed a secret-shopper audit, ${usd(w(data, 0))} burned`;
    case "AuditRevealed": return `Auditor revealed the planted work was **${w(data, 0) ? "good" : "bad"}**, the answer it committed to in advance`;
    case "Paid": return `**Paid ${usd(w(data, 0))} to the developer**`;
    case "Refunded": return `**Refunded ${usd(w(data, 0))} to the client**`;
    case "FeeSettled": return `Fee settled, ${usd(w(data, 0))} to the operator and ${usd(w(data, 1))} shared by ${w(data, 2)} matching verifier(s)`;
    default: return name;
  }
}

async function main() {
  const topic0 = Object.fromEntries(Object.entries(SIGS).map(([n, s]) => [cast(["keccak", s]), n]));
  const latest = parseInt(await rpc("eth_blockNumber", []), 16);
  const from = Number(dep.deployBlock);
  const logs = [];
  for (let a = from; a <= latest; a += 900) {
    const b = Math.min(a + 899, latest);
    const part = await rpc("eth_getLogs", [{ address: dep.escrow, fromBlock: "0x" + a.toString(16), toBlock: "0x" + b.toString(16), topics: [Object.keys(topic0)] }]);
    logs.push(...part);
  }
  logs.sort((x, y) => parseInt(x.blockNumber, 16) - parseInt(y.blockNumber, 16) || parseInt(x.logIndex, 16) - parseInt(y.logIndex, 16));

  const byJob = new Map();
  for (const l of logs) {
    const name = topic0[l.topics[0]];
    const id = l.topics[1];
    if (!byJob.has(id)) byJob.set(id, []);
    byJob.get(id).push({ name, block: parseInt(l.blockNumber, 16), tx: l.transactionHash, text: describe(name, l.topics, l.data) });
  }

  const count = (n) => logs.filter((l) => topic0[l.topics[0]] === n).length;
  const out = [];
  out.push("# On-chain proof", "");
  out.push("Generated from the escrow's own event log by `node scripts/proof.mjs`. Every row links to its transaction on the Aevum testnet explorer. Nothing here is typed by hand.", "");
  out.push(`Generated at block ${latest} on ${new Date().toISOString()}.`, "");
  out.push("## Deployed contracts (Aevum testnet, chain 44005)", "");
  out.push("| Contract | Address |", "| --- | --- |");
  for (const [label, a] of [["PayCheckEscrow", dep.escrow], ["VerifierRegistry", dep.verifierRegistry], ["AgentIdentityRegistry (ERC-8004 style)", dep.identityRegistry], ["tUSD8 (EIP-3009)", dep.token]])
    out.push(`| ${label} | [\`${a}\`](${EXPLORER}/address/${a}) |`);
  out.push("", `Deployed at block ${dep.deployBlock}. Source: \`${dep.sourceCommit ?? "see deployments/aevum.json"}\`.`, "");
  out.push("## Totals", "");
  out.push(`- Jobs on this deployment: **${byJob.size}**`, `- Milestones funded: **${count("MilestoneFunded")}**`, `- Submissions: **${count("WorkSubmitted")}**`, `- Verdicts sealed: **${count("VerdictCommitted")}**, revealed: **${count("VerdictRevealed")}**`, `- Payouts: **${count("Paid")}**, refunds: **${count("Refunded")}**, arbiter rulings: **${count("Ruled")}**`, "");
  out.push("## What was run live and what the tests cover", "");
  out.push("Everything in the Jobs section below ran on the Aevum testnet. The behaviours in the second table depend on days-long clocks or on a party acting, so they are exercised by the Foundry test suite in `contracts/test` and have not been repeated live.", "");
  out.push("| Behaviour | How it is shown |", "| --- | --- |");
  for (const [b, how] of [
    ["Funding, submission, sealed and revealed verdicts", "Live, see Jobs"],
    ["A split panel cannot pay and goes to the arbiter", "Live, see Jobs"],
    ["Arbiter pays after an escalation", "Live, see Jobs"],
    ["Unanimous pass waits out the veto window, then anyone releases", "Live, see Jobs; also `test_UnanimousPass_WaitsOutVeto_ThenAnyoneReleases`"],
    ["Client veto, then refund, slashes the wrong pass to the client", "Test: `test_VetoThenRefund_SlashesWrongPassesToClient`"],
    ["A veto after the window is rejected; the window is bounded", "Tests: `test_VetoAfterWindow_Reverts`, `testFuzz_VetoWindowIsBounded`"],
    ["Arbiter silent for 72 hours: a vetoed pass pays, an escalation reopens", "Tests: `test_VetoedPass_ArbiterSilent_TimeoutPays`, `test_Escalate_ArbiterSilent_TimeoutReopens`"],
    ["Failed milestone disputed, then paid, slashes the wrong fail to the payee", "Test: `test_FailDisputedThenPaid_SlashesWrongFailToPayee`"],
    ["Client accepts a failed milestone early, nobody is slashed", "Test: `test_Accept_PaysAFailedMilestone_WithoutSlashing`"],
    ["Refund after a missed deadline, with the fee returned", "Tests: `test_Reclaim_OpenPastDeadline_RefundsEverything`, `test_Reclaim_FailedPastDeadlineAndDisputeWindow`"],
    ["Client freezes AI verdicts: everything goes to the arbiter", "Test: `test_FreezeAI_RoutesEverythingToTheArbiter`"],
    ["Secret-shopper audit burns a reviewer that passed planted bad work", "Test: `test_SecretShopper_BurnsTheReviewerThatPassedPlantedBadWork`"],
    ["Two reviewers from the same model family are rejected", "Test: `test_Create_RevertsWhenTwoReviewersShareAFamily`"],
    ["An arbiter removed from the allowlist cannot rule", "Test: `test_ArbiterRemovedFromAllowlist_CannotRule`"],
  ]) out.push(`| ${b} | ${how} |`);
  out.push("", "Run them yourself with `make test-contracts`.", "");
  out.push("## Jobs", "");
  let n = 0;
  for (const [id, rows] of byJob) {
    n++;
    out.push(`### Job ${n}: [\`${short(id)}\`](${APP}/j/${id})`, "");
    out.push("| Block | What happened | Transaction |", "| --- | --- | --- |");
    for (const r of rows) out.push(`| ${r.block} | ${r.text} | [${short(r.tx)}](${EXPLORER}/tx/${r.tx}) |`);
    out.push("");
  }
  if (!byJob.size) out.push("No jobs have run on this deployment yet.", "");
  writeFileSync("docs/PROOF.md", out.join("\n"));
  console.log(`Wrote docs/PROOF.md: ${byJob.size} job(s), ${logs.length} events, ${count("Paid")} payout(s), ${count("Refunded")} refund(s).`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
