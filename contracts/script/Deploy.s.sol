// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PayCheckEscrow} from "../src/PayCheckEscrow.sol";
import {VerifierRegistry} from "../src/VerifierRegistry.sol";
import {AgentIdentityRegistry} from "../src/identity/AgentIdentityRegistry.sol";
import {IIdentityRegistry} from "../src/interfaces/IIdentityRegistry.sol";

/// @notice Deploys PayCheck on Aevum testnet (chain 44005).
///
///   forge script script/Deploy.s.sol --rpc-url aevum --broadcast --legacy
///
/// Env:
///   DEPLOYER_PRIVATE_KEY        operator; owns verifier identities in RegisterVerifiers
///   TUSD8_ADDRESS               optional, defaults to tUSD8 on Aevum
///   REUSE_IDENTITY_REGISTRY     optional ERC-8004 registry to reuse; deploys AgentIdentityRegistry if unset
///   ARBITER_ADDRESS             optional, approved as an arbiter
///   AUDITOR_KEY                 optional, its address may reveal planted-job answers
///   FEE_RECIPIENT               optional, defaults to the deployer
///   MIN_REVIEWER_BOND           optional, default 0.5 tUSD8 (500000)
///   UNBOND_DELAY                optional seconds, default 1 day
///
/// Then run `node scripts/sync-deployment.mjs` from the repo root to write deployments/aevum.json.
contract Deploy is Script {
    address internal constant TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;

    function run() external {
        uint256 pk = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer = vm.addr(pk);
        address token = vm.envOr("TUSD8_ADDRESS", TUSD8);
        address identity = vm.envOr("REUSE_IDENTITY_REGISTRY", address(0));
        address arbiter = vm.envOr("ARBITER_ADDRESS", address(0));
        uint256 auditorKey = vm.envOr("AUDITOR_KEY", uint256(0));
        address auditor = auditorKey == 0 ? address(0) : vm.addr(auditorKey);
        address feeRecipient = vm.envOr("FEE_RECIPIENT", deployer);
        uint256 minBond = vm.envOr("MIN_REVIEWER_BOND", uint256(500_000));
        uint256 unbondDelay = vm.envOr("UNBOND_DELAY", uint256(1 days));

        vm.startBroadcast(pk);
        if (identity == address(0)) identity = address(new AgentIdentityRegistry());
        VerifierRegistry registry = new VerifierRegistry(
            IERC20(token), IIdentityRegistry(identity), deployer, uint128(minBond), uint64(unbondDelay)
        );
        PayCheckEscrow escrow = new PayCheckEscrow(IERC20(token), registry, IIdentityRegistry(identity), deployer);
        registry.setEscrow(address(escrow));
        if (arbiter != address(0)) escrow.setArbiter(arbiter, true);
        if (auditor != address(0)) escrow.setAuditor(auditor);
        if (feeRecipient != deployer) escrow.setFeeRecipient(feeRecipient);
        vm.stopBroadcast();

        console2.log("chainId           ", block.chainid);
        console2.log("token             ", token);
        console2.log("identityRegistry  ", identity);
        console2.log("verifierRegistry  ", address(registry));
        console2.log("escrow            ", address(escrow));
        console2.log("operator          ", deployer);
    }
}
