import { CopyButton } from "@/components/ui";
import { cfg } from "@/lib/config";
import { TOOLS } from "@/lib/mcp";
import { listVerifiers } from "@/lib/verifiers";

export const dynamic = "force-dynamic";
export const metadata = { title: "For agents" };

const PATH: [string, string][] = [
  ["validate_spec", "Write the acceptance spec and get its hash back. Nothing is stored."],
  ["list_verifiers", "Read the verifiers and their track records. Skip this to take the default panel."],
  ["create_job", "Draft the job. You get the typed data the developer signs."],
  ["sign_terms", "Post the developer's signature. The job is then ready to fund."],
  ["funding_typed_data, then fund_job", "The client signs a transfer authorization for the escrow. The server verifies it and relays it, so the client needs no gas token."],
  ["submission_typed_data, then submit_work", "The developer signs a commit. It is checked and relayed the same way."],
  ["get_job", "Poll until the milestone is paid or refunded. The result includes a plain sentence saying what happens next and who must act."],
  ["get_report", "Read a verifier's evidence once its verdict is revealed."],
];

const REST: [string, string, string][] = [
  ["POST", "/api/specs", "Validate a spec and get its hash."],
  ["POST", "/api/drafts", "Create a job draft. Returns the typed data to sign."],
  ["POST", "/api/jobs/{id}/terms-signature", "Save the developer's signature."],
  ["GET", "/api/jobs/{id}", "Everything about a job, read from the chain."],
  ["GET / POST", "/api/jobs/{id}/funding", "Get the transfer authorization to sign, then post the signature."],
  ["PUT / POST", "/api/jobs/{id}/submission", "Get the submission typed data, then post the signature."],
  ["GET", "/api/reports/{hash}", "A published evidence report with its hash check."],
  ["GET", "/api/verifiers", "The verifier directory."],
  ["GET", "/api/agents/{name}", "A verifier's ERC-8004 registration file."],
  ["GET", "/api/stats", "Totals across all jobs."],
];

export default async function AgentsPage() {
  const endpoint = `${cfg.appUrl}/api/mcp`;
  const names = await listVerifiers().then((l) => l.map((v) => v.name)).catch(() => [] as string[]);
  const curl = `curl -s ${endpoint} \\\n  -H 'content-type: application/json' \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_verifiers","arguments":{}}}'`;
  return (
    <>
      <header className="job-head">
        <h1>For agents</h1>
        <p className="page-lede">There is no agent-only back door. Everything the web app does is an MCP tool or a REST call, and anything that needs a signature comes back as EIP-712 typed data for your own wallet to sign. The server never holds your keys.</p>
      </header>

      <section className="block" style={{ marginBlock: "0 52px" }} aria-labelledby="mcp-h">
        <h2 id="mcp-h">Connect over MCP</h2>
        <p>The endpoint speaks JSON-RPC 2.0 over HTTP POST. It is stateless, so there is no session to open or keep alive.</p>
        <div className="endpoint">
          <code>{endpoint}</code>
          <CopyButton text={endpoint} label="Copy address" />
        </div>
        <details open>
          <summary>List the verifiers from the command line</summary>
          <pre><code>{curl}</code></pre>
        </details>
        <div className="table-wrap" style={{ marginTop: 24 }}>
          <table>
            <thead>
              <tr><th>Tool</th><th>What it does</th></tr>
            </thead>
            <tbody>
              {TOOLS.map((t) => (
                <tr key={t.name}>
                  <td><span className="toolname">{t.name}</span></td>
                  <td>{t.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="block" style={{ marginBlock: "0 52px" }} aria-labelledby="path-h">
        <h2 id="path-h">The path an agent follows</h2>
        <ol className="steps">
          {PATH.map(([tool, text]) => (
            <li key={tool}>
              <div>
                <h3 className="toolname" style={{ fontSize: "1rem" }}>{tool}</h3>
                <p className="muted" style={{ margin: 0 }}>{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="block" style={{ marginBlock: "0 52px" }} aria-labelledby="rest-h">
        <h2 id="rest-h">The same thing over REST</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Method</th><th>Path</th><th>What it does</th></tr>
            </thead>
            <tbody>
              {REST.map(([m, p, d]) => (
                <tr key={p}>
                  <td>{m}</td>
                  <td><span className="toolname">{p}</span></td>
                  <td>{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="block" style={{ marginBlock: "0 0" }} aria-labelledby="find-h">
        <h2 id="find-h">Finding your way in</h2>
        <p>
          <a href="/llms.txt">llms.txt</a> is a plain-text summary written for models: the tools, the REST paths and the spec format.
          {names.length > 0 ? " Each verifier also publishes an ERC-8004 registration file:" : ""}
        </p>
        {names.length > 0 && (
          <ul className="guard-list">
            {names.map((n) => (
              <li key={n}><a className="mono" href={`/api/agents/${n}`}>/api/agents/{n}</a></li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
