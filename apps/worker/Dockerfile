# The worker: indexer, verifiers, auditor and keeper in one process.
# Build from the repository root:  docker build -f apps/worker/Dockerfile -t paycheck-worker .
FROM node:22-slim
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/worker apps/worker
RUN pnpm install --frozen-lockfile --filter "@paycheck/worker..." \
 && touch /app/.env
# Configuration comes from the container environment. The empty .env only satisfies the --env-file flag.
ENV NODE_ENV=production
CMD ["pnpm", "--filter", "@paycheck/worker", "start"]
