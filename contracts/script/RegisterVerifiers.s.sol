// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {VerifierRegistry} from "../src/VerifierRegistry.sol";
import {AgentIdentityRegistry} from "../src/identity/AgentIdentityRegistry.sol";

/// @notice Registers the verifier panel as ERC-8004 agents and bonds the reviewers.
///
///   forge script script/RegisterVerifiers.s.sol --rpc-url aevum --broadcast --legacy
///
/// Env:
///   DEPLOYER_PRIVATE_KEY         owns the identities and pays the bonds (needs tUSD8)
///   VERIFIER_REGISTRY_ADDRESS
///   RUNNER_AGENT_KEY, REVIEWER_A_KEY, REVIEWER_B_KEY   vote keys (only their addresses are used here)
///   REVIEWER_C_KEY               optional: the rubber-stamp reviewer used to show audits working
///   REVIEWER_A_FAMILY, REVIEWER_B_FAMILY               default "anthropic" and "openai"
///   REVIEWER_BOND                default 0.5 tUSD8 (500000) per reviewer
///   APP_URL                      where agent cards are served, default http://localhost:3000
///
/// Re-running is safe: vote keys that are already registered are skipped.
contract RegisterVerifiers is Script {
    VerifierRegistry internal registry;
    AgentIdentityRegistry internal identity;
    IERC20 internal token;
    uint256 internal bondAmount;
    string internal appUrl;

    function run() external {
        uint256 pk = vm.envUint("DEPLOYER_PRIVATE_KEY");
        registry = VerifierRegistry(vm.envAddress("VERIFIER_REGISTRY_ADDRESS"));
        identity = AgentIdentityRegistry(address(registry.identity()));
        token = registry.token();
        bondAmount = vm.envOr("REVIEWER_BOND", uint256(500_000));
        appUrl = vm.envOr("APP_URL", string("http://localhost:3000"));

        address runnerKey = vm.addr(vm.envUint("RUNNER_AGENT_KEY"));
        address reviewerAKey = vm.addr(vm.envUint("REVIEWER_A_KEY"));
        address reviewerBKey = vm.addr(vm.envUint("REVIEWER_B_KEY"));
        uint256 reviewerCPk = vm.envOr("REVIEWER_C_KEY", uint256(0));
        string memory familyA = vm.envOr("REVIEWER_A_FAMILY", string("anthropic"));
        string memory familyB = vm.envOr("REVIEWER_B_FAMILY", string("openai"));

        vm.startBroadcast(pk);
        _add("runner", runnerKey, VerifierRegistry.Kind.Runner, "deterministic", 0);
        _add("reviewer-a", reviewerAKey, VerifierRegistry.Kind.Reviewer, familyA, bondAmount);
        _add("reviewer-b", reviewerBKey, VerifierRegistry.Kind.Reviewer, familyB, bondAmount);
        if (reviewerCPk != 0) {
            _add("rubber-stamp", vm.addr(reviewerCPk), VerifierRegistry.Kind.Reviewer, "rubber-stamp", bondAmount);
        }
        vm.stopBroadcast();
    }

    function _add(
        string memory name,
        address voteKey,
        VerifierRegistry.Kind kind,
        string memory family,
        uint256 bondValue
    ) internal {
        uint32 existing = registry.vidByKey(voteKey);
        if (existing != 0) {
            console2.log("already registered", name, uint256(existing));
            return;
        }
        uint256 agentId = identity.register(string.concat(appUrl, "/api/agents/", name));
        uint32 vid = registry.register(agentId, voteKey, kind, bytes32(bytes(family)));
        if (bondValue != 0) {
            token.approve(address(registry), bondValue);
            registry.bond(vid, bondValue);
        }
        console2.log(name, "verifier id", uint256(vid));
        console2.log("  agent id", agentId);
    }
}
