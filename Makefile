# PayCheck task runner. Run from the repo root.
-include .env
export

RPC ?= $(if $(AEVUM_RPC_URL),$(AEVUM_RPC_URL),https://rpc-test.qday.info)

.PHONY: contracts-install build test-contracts keys fund-keys deploy register-verifiers shanghai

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
