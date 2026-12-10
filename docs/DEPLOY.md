# Deployment

The web app runs on Vercel, the worker on any host that can keep a Node process running, the database on MongoDB Atlas, and the checks on GitHub Actions.

## Order of operations

1. **Keys and funds.** Fund one wallet (`DEPLOYER_PRIVATE_KEY`) from the QDay faucet with tQDAY and tUSD8. `make keys` fills in the server keys and `make fund-keys` sends them gas and the shopper client some tUSD8. Keys are written to `.env` and never printed.
2. **Contracts.** `make deploy` builds, checks the bytecode for Shanghai-only opcodes, deploys, and writes `deployments/aevum.json` and `packages/shared/src/deployment.json`. Commit both so the web app and worker know the addresses. `make register-verifiers` registers and bonds the panel.
3. **Demo repository.** `node scripts/build-demo-app.mjs ../paycheck-demo-app`, create an empty public GitHub repo with that name, then push `main solution hardcoded tamper` as the script prints.
4. **Runner repository.** The repo that holds `.github/workflows/verify.yml` (usually this one) must be public so Actions minutes are free. Create a fine-grained token on it with **Actions: read and write** (`RUNNER_DISPATCH_TOKEN`). Create a second, read-only token for the GitHub API (`GITHUB_READ_TOKEN`) to raise rate limits.
5. **Database.** Create a free MongoDB Atlas cluster and put its connection string in `MONGODB_URI`. Allow network access from anywhere (Vercel's addresses vary) and use a database user restricted to the `paycheck` database.
6. **Web.** Import the repository on Vercel, set the **Root Directory** to `apps/web` and keep "Include source files outside of the Root Directory" on, then add the variables below and deploy.
7. **Worker.** Run it where it can stay up (see below). If you set `APP_URL` for the registration script, agent cards point at your deployed site.

## Variables

| Variable | Used by | Meaning |
| --- | --- | --- |
| `AEVUM_RPC_URL` | all | Defaults to `https://rpc-test.qday.info` |
| `TUSD8_ADDRESS` | all | Defaults to the Aevum tUSgit push -u origin main solution hardcoded tamperD8 |
| `MONGODB_URI`, `MONGODB_DB` | web, worker | Shared database. `MONGODB_DB` defaults to `paycheck` |
| `APP_URL`, `NEXT_PUBLIC_APP_URL` | web | Public address of the site, used in the agent endpoint and the metadata |
| `NEXT_PUBLIC_REPO_URL` | web | Optional. Shows a source link in the footer |
| `RELAYER_PRIVATE_KEY` | web | Pays gas for funding and submissions. Needs a little tQDAY |
| `ARBITER_ADDRESS` | web | Pre-fills the arbiter in the create form. Must be approved on-chain |
| `GITHUB_READ_TOKEN` | web, worker | Read-only token for public repositories |
| `DEMO_REPO_URL`, `DEMO_BASE_COMMIT`, `DEMO_GOOD_COMMIT`, `DEMO_BAD_COMMIT` | web | Optional overrides. The defaults match `scripts/build-demo-app.mjs` |
| `RUNNER_AGENT_KEY`, `REVIEWER_A_KEY`, `REVIEWER_B_KEY`, `REVIEWER_C_KEY` | worker | Vote keys of the verifiers |
| `AUDITOR_KEY`, `SHOPPER_CLIENT_KEY`, `SHOPPER_DEV_KEY` | worker | The auditor and the parties of secret-shopper jobs |
| `RUNNER_MODE`, `RUNNER_REPO`, `RUNNER_REF`, `RUNNER_DISPATCH_TOKEN` | worker | Where the checks run. `local` runs the harness in Docker for development |
| `ANTHROPIC_API_KEY`, `MODEL_A_MODEL` | worker | Reviewer A |
| `OPENAI_API_KEY`, `MODEL_B_MODEL`, `MODEL_B_BASE_URL` | worker | Reviewer B. Any OpenAI-compatible endpoint works |
| `ESCROW_ADDRESS`, `VERIFIER_REGISTRY_ADDRESS`, `IDENTITY_REGISTRY_ADDRESS`, `DEPLOY_BLOCK` | all | Optional. They default to `deployment.json` |

Only the web variables go on Vercel. Never put a worker key there.

## Running the worker

Locally, `make worker`. In a container, from the repository root:

```bash
docker build -f apps/worker/Dockerfile -t paycheck-worker .
docker run -d --restart unless-stopped --env-file .env paycheck-worker
```

The same image runs on Fly.io, Railway, Render (as a background worker) or any VPS. It opens no port. The indexer's last run is written to the database and the web app's `/api/health` reports it, so a stopped worker shows up as a stale indexer instead of failing silently. When it comes back it replays events from its stored cursor. Verdict windows keep running on-chain while it is down, though, so a long outage means missed seals and the job goes to the arbiter.

## Before you submit

- [ ] The README links (live app, video) are filled in
- [ ] `deployments/aevum.json` and `packages/shared/src/deployment.json` are committed
- [ ] The demo repository is public and its four branches are pushed
- [ ] `/api/health` on the live site shows the chain, the database and a recent indexer run
- [ ] One full job has been paid on the live deployment, and its link is in the video
- [ ] The CI badge is green
