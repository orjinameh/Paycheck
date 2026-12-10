// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice The part of an ERC-8004 Identity Registry that PayCheck reads.
/// @dev Agents are ERC-721 tokens. The agent wallet is where payments for the agent go.
interface IIdentityRegistry {
    function ownerOf(uint256 agentId) external view returns (address);
    function getAgentWallet(uint256 agentId) external view returns (address);
}
