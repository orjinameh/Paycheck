# PayCheck task runner. Run from the repo root.
-include .env
export

RPC ?= $(if $(AEVUM_RPC_URL),$(AEVUM_RPC_URL),https://rpc-test.qday.info)

.PHONY: install contracts-install build test-contracts test keys fund-keys deploy register-verifiers shanghai worker status

install:
	pnpm install

contracts-install:
	cd contracts && forge install OpenZeppelin/openzeppelin-contracts@v5.1.0 foundry-rs/forge-std@v1.9.6

build:
	cd contracts && forge build --sizes
	node scripts/check-shanghai.mjs

test-contracts:
	cd contracts && forge test -vv

shanghai:
	node scripts/check-shanghai.mjs

keys:
	node scripts/gen-keys.mjs

fund-keys:
	node scripts/fund-keys.mjs

deploy: build
	cd contracts && forge script script/Deploy.s.sol --rpc-url $(RPC) --broadcast --legacy --slow
	node scripts/sync-deployment.mjs

register-verifiers:
	cd contracts && VERIFIER_REGISTRY_ADDRESS=$$(node -p "require('../deployments/aevum.json').verifierRegistry") \
		forge script script/RegisterVerifiers.s.sol --rpc-url $(RPC) --broadcast --legacy --slow

test:
	pnpm -r test
	node --test runner/test/*.test.mjs

worker:
	pnpm --filter @paycheck/worker start

status:
	pnpm --filter @paycheck/worker status
