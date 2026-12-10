// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

/// @title AgentIdentityRegistry
/// @notice A small ERC-8004 style identity registry. Each agent is an ERC-721 token whose URI points at
///         its agent card. The agent wallet is the address that gets paid for the agent's work: it starts
///         as the owner, changes only with a signature from the new wallet, and is cleared whenever the
///         agent token changes hands, so a sold or stolen identity cannot quietly redirect payments.
/// @dev PayCheck only needs `ownerOf` and `getAgentWallet`, so any ERC-8004 deployment that has those two
///      functions can replace this one (see IDENTITY_REGISTRY_ADDRESS in the deploy script).
contract AgentIdentityRegistry is ERC721, EIP712 {
    bytes32 public constant SET_AGENT_WALLET_TYPEHASH =
        keccak256("SetAgentWallet(uint256 agentId,address newWallet,uint256 deadline)");

    bytes32 private constant AGENT_WALLET_KEY = keccak256("agentWallet");

    uint256 private _nextId = 1;
    mapping(uint256 agentId => string uri) private _uris;
    mapping(uint256 agentId => address wallet) private _wallets;
    mapping(uint256 agentId => mapping(string key => bytes value)) private _metadata;

    event Registered(uint256 indexed agentId, string agentURI, address indexed owner);
    event URIUpdated(uint256 indexed agentId, string newURI, address indexed updatedBy);
    event MetadataSet(
        uint256 indexed agentId, string indexed indexedMetadataKey, string metadataKey, bytes metadataValue
    );
    event AgentWalletSet(uint256 indexed agentId, address indexed wallet);

    error NotAgentController(uint256 agentId);
    error SignatureExpired();
    error InvalidWalletSignature();
    error ReservedKey();
    error ZeroWallet();

    constructor() ERC721("PayCheck Agent Identity", "AGENT") EIP712("AgentIdentityRegistry", "1") {}

    /// @notice Register a new agent. The caller owns it and is its first agent wallet.
    function register(string calldata agentURI) external returns (uint256 agentId) {
        agentId = _nextId++;
        _mint(msg.sender, agentId);
        _uris[agentId] = agentURI;
        _wallets[agentId] = msg.sender;
        emit Registered(agentId, agentURI, msg.sender);
        emit AgentWalletSet(agentId, msg.sender);
    }

    function setAgentURI(uint256 agentId, string calldata newURI) external {
        _checkController(agentId);
        _uris[agentId] = newURI;
        emit URIUpdated(agentId, newURI, msg.sender);
    }

    function setMetadata(uint256 agentId, string calldata metadataKey, bytes calldata metadataValue) external {
        _checkController(agentId);
        if (keccak256(bytes(metadataKey)) == AGENT_WALLET_KEY) revert ReservedKey();
        _metadata[agentId][metadataKey] = metadataValue;
        emit MetadataSet(agentId, metadataKey, metadataKey, metadataValue);
    }

    function getMetadata(uint256 agentId, string calldata metadataKey) external view returns (bytes memory) {
        if (keccak256(bytes(metadataKey)) == AGENT_WALLET_KEY) return abi.encode(_wallets[agentId]);
        return _metadata[agentId][metadataKey];
    }

    /// @notice Point the agent's payments at `newWallet`. The new wallet must sign, so nobody can be
    ///         named as a payee without agreeing to it.
    function setAgentWallet(uint256 agentId, address newWallet, uint256 deadline, bytes calldata signature)
        external
    {
        _checkController(agentId);
        if (newWallet == address(0)) revert ZeroWallet();
        if (block.timestamp > deadline) revert SignatureExpired();
        bytes32 digest = walletDigest(agentId, newWallet, deadline);
        if (!SignatureChecker.isValidSignatureNow(newWallet, digest, signature)) revert InvalidWalletSignature();
        _wallets[agentId] = newWallet;
        emit AgentWalletSet(agentId, newWallet);
    }

    function unsetAgentWallet(uint256 agentId) external {
        _checkController(agentId);
        delete _wallets[agentId];
        emit AgentWalletSet(agentId, address(0));
    }

    function getAgentWallet(uint256 agentId) external view returns (address) {
        _requireOwned(agentId);
        return _wallets[agentId];
    }

    function walletDigest(uint256 agentId, address newWallet, uint256 deadline) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(SET_AGENT_WALLET_TYPEHASH, agentId, newWallet, deadline)));
    }

    function tokenURI(uint256 agentId) public view override returns (string memory) {
        _requireOwned(agentId);
        return _uris[agentId];
    }

    function totalAgents() external view returns (uint256) {
        return _nextId - 1;
    }

    /// @dev Clear the agent wallet on every transfer between two holders.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = super._update(to, tokenId, auth);
        if (from != address(0) && to != address(0) && from != to && _wallets[tokenId] != address(0)) {
            delete _wallets[tokenId];
            emit AgentWalletSet(tokenId, address(0));
        }
    }

    function _checkController(uint256 agentId) internal view {
        address owner = _requireOwned(agentId);
        if (!_isAuthorized(owner, msg.sender, agentId)) revert NotAgentController(agentId);
    }
}
