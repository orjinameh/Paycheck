// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {IIdentityRegistry} from "./interfaces/IIdentityRegistry.sol";

/// @title VerifierRegistry
/// @notice Holds the bonds of the agents that judge PayCheck milestones.
///         Every verifier is an ERC-8004 agent with a separate vote key. A reviewer locks part of its bond
///         for each verdict it seals, and the escrow releases or slashes that lock under the rules in
///         PayCheckEscrow. Nobody else can move bonded money: not the operator, not the escrow outside
///         `settleLock`, and not the owner while a verdict is open.
contract VerifierRegistry {
    using SafeERC20 for IERC20;

    enum Kind {
        None,
        Runner, // deterministic checks; seals verdicts but locks no bond
        Reviewer // model reviewer; locks bond on every verdict
    }

    enum SettleReason {
        Released,
        MissedReveal,
        Overturned,
        ShopperBurn
    }

    struct Verifier {
        uint256 agentId;
        address owner;
        address voteKey;
        bytes32 family; // model family, e.g. "anthropic" or "openai"; reviewers on one panel must differ
        Kind kind;
        bool revoked;
        uint32 lockCount; // verdicts still open
        uint64 unbondAt;
        uint128 free;
        uint128 locked;
        uint128 unbonding;
        uint128 earned;
        uint128 slashed;
        uint32 verdicts;
        uint32 missedReveals;
        uint32 overturned;
        uint32 shopperFails;
    }

    uint64 public constant MAX_UNBOND_DELAY = 30 days;

    IERC20 public immutable token;
    IIdentityRegistry public immutable identity;

    address public operator;
    address public escrow;
    uint128 public minReviewerBond;
    uint64 public unbondDelay;
    uint32 public verifierCount;

    mapping(uint32 vid => Verifier) private _verifiers;
    mapping(address voteKey => uint32 vid) public vidByKey;
    mapping(uint256 agentId => uint32 vid) public vidByAgent;

    event VerifierRegistered(
        uint32 indexed vid, uint256 indexed agentId, address indexed owner, address voteKey, Kind kind, bytes32 family
    );
    event Bonded(uint32 indexed vid, address indexed from, uint256 amount);
    event UnbondRequested(uint32 indexed vid, uint256 amount, uint64 availableAt);
    event UnbondCancelled(uint32 indexed vid, uint256 amount);
    event Withdrawn(uint32 indexed vid, address indexed to, uint256 amount);
    event VoteKeyChanged(uint32 indexed vid, address oldKey, address newKey);
    event RevokedSet(uint32 indexed vid, bool revoked);
    event Locked(uint32 indexed vid, uint256 amount);
    event LockSettled(uint32 indexed vid, uint256 lockAmount, uint256 slashAmount, SettleReason reason);
    event BondSlashed(uint32 indexed vid, uint256 amount, address indexed to, SettleReason reason);
    event FeeCredited(uint32 indexed vid, uint256 amount);
    event EscrowSet(address escrow);
    event OperatorSet(address operator);
    event MinReviewerBondSet(uint128 amount);
    event UnbondDelaySet(uint64 delay);

    error NotOperator();
    error NotOwner();
    error NotEscrow();
    error EscrowAlreadySet();
    error NotAgentOwner();
    error AgentAlreadyRegistered();
    error VoteKeyTaken();
    error ZeroAddress();
    error ZeroAmount();
    error BadKind();
    error MissingFamily();
    error UnknownVerifier();
    error InsufficientBond();
    error BondLocked();
    error UnbondPending(uint64 availableAt);
    error NothingToWithdraw();
    error DelayTooLong();

    modifier onlyOperator() {
        if (msg.sender != operator) revert NotOperator();
        _;
    }

    modifier onlyEscrow() {
        if (msg.sender != escrow) revert NotEscrow();
        _;
    }

    constructor(
        IERC20 token_,
        IIdentityRegistry identity_,
        address operator_,
        uint128 minReviewerBond_,
        uint64 unbondDelay_
    ) {
        if (address(token_) == address(0) || address(identity_) == address(0) || operator_ == address(0)) {
            revert ZeroAddress();
        }
        if (unbondDelay_ > MAX_UNBOND_DELAY) revert DelayTooLong();
        token = token_;
        identity = identity_;
        operator = operator_;
        minReviewerBond = minReviewerBond_;
        unbondDelay = unbondDelay_;
    }

    // ───────────────────────── verifier owner ─────────────────────────

    /// @notice Register an ERC-8004 agent you own as a verifier. `voteKey` signs commit and reveal
    ///         transactions, so the key that holds the bond never has to sit on a server.
    function register(uint256 agentId, address voteKey, Kind kind, bytes32 family) external returns (uint32 vid) {
        if (identity.ownerOf(agentId) != msg.sender) revert NotAgentOwner();
        if (vidByAgent[agentId] != 0) revert AgentAlreadyRegistered();
        if (voteKey == address(0)) revert ZeroAddress();
        if (vidByKey[voteKey] != 0) revert VoteKeyTaken();
        if (kind == Kind.None) revert BadKind();
        if (family == bytes32(0)) revert MissingFamily();
        vid = ++verifierCount;
        Verifier storage v = _verifiers[vid];
        v.agentId = agentId;
        v.owner = msg.sender;
        v.voteKey = voteKey;
        v.family = family;
        v.kind = kind;
        vidByKey[voteKey] = vid;
        vidByAgent[agentId] = vid;
        emit VerifierRegistered(vid, agentId, msg.sender, voteKey, kind, family);
    }

    /// @notice Add to a verifier's bond. Anyone may top up any verifier.
    function bond(uint32 vid, uint256 amount) external {
        Verifier storage v = _get(vid);
        if (amount == 0) revert ZeroAmount();
        v.free += SafeCast.toUint128(amount);
        token.safeTransferFrom(msg.sender, address(this), amount);
        emit Bonded(vid, msg.sender, amount);
    }

    function requestUnbond(uint32 vid, uint256 amount) external {
        Verifier storage v = _owned(vid);
        if (amount == 0) revert ZeroAmount();
        uint128 a = SafeCast.toUint128(amount);
        if (v.free < a) revert InsufficientBond();
        v.free -= a;
        v.unbonding += a;
        v.unbondAt = uint64(block.timestamp) + unbondDelay;
        emit UnbondRequested(vid, amount, v.unbondAt);
    }

    function cancelUnbond(uint32 vid) external {
        Verifier storage v = _owned(vid);
        uint128 a = v.unbonding;
        if (a == 0) revert NothingToWithdraw();
        v.unbonding = 0;
        v.free += a;
        emit UnbondCancelled(vid, a);
    }

    /// @notice Withdraw unbonded funds after the delay, once no verdict of this verifier is still open.
    function withdraw(uint32 vid, address to) external {
        Verifier storage v = _owned(vid);
        if (to == address(0)) revert ZeroAddress();
        uint128 a = v.unbonding;
        if (a == 0) revert NothingToWithdraw();
        if (block.timestamp < v.unbondAt) revert UnbondPending(v.unbondAt);
        if (v.lockCount != 0) revert BondLocked();
        v.unbonding = 0;
        token.safeTransfer(to, a);
        emit Withdrawn(vid, to, a);
    }

    function setVoteKey(uint32 vid, address newKey) external {
        Verifier storage v = _owned(vid);
        if (newKey == address(0)) revert ZeroAddress();
        if (vidByKey[newKey] != 0) revert VoteKeyTaken();
        address old = v.voteKey;
        delete vidByKey[old];
        vidByKey[newKey] = vid;
        v.voteKey = newKey;
        emit VoteKeyChanged(vid, old, newKey);
    }

    /// @notice Kill switch for one verifier. The owner can pull its own agent; only the operator can
    ///         reinstate. A revoked verifier cannot commit or reveal, so its open verdicts go to a human.
    function setRevoked(uint32 vid, bool revoked) external {
        Verifier storage v = _get(vid);
        bool ownerPulling = msg.sender == v.owner && revoked;
        if (msg.sender != operator && !ownerPulling) revert NotOperator();
        v.revoked = revoked;
        emit RevokedSet(vid, revoked);
    }

    // ───────────────────────── escrow hooks ─────────────────────────

    /// @notice Lock part of the bond behind a sealed verdict. Runners lock zero but still count as open.
    function lock(uint32 vid, uint256 amount) external onlyEscrow {
        Verifier storage v = _get(vid);
        uint128 a = SafeCast.toUint128(amount);
        if (v.free < a) revert InsufficientBond();
        v.free -= a;
        v.locked += a;
        v.lockCount += 1;
        v.verdicts += 1;
        emit Locked(vid, amount);
    }

    /// @notice Close one open verdict: return the lock, minus `slashAmount`, which goes to `slashTo`.
    function settleLock(uint32 vid, uint256 lockAmount, uint256 slashAmount, address slashTo, SettleReason reason)
        external
        onlyEscrow
    {
        Verifier storage v = _get(vid);
        uint128 l = SafeCast.toUint128(lockAmount);
        uint128 s = SafeCast.toUint128(slashAmount);
        v.locked -= l;
        v.lockCount -= 1;
        v.free += l - s;
        if (reason == SettleReason.MissedReveal) v.missedReveals += 1;
        else if (reason == SettleReason.Overturned) v.overturned += 1;
        else if (reason == SettleReason.ShopperBurn) v.shopperFails += 1;
        emit LockSettled(vid, lockAmount, slashAmount, reason);
        if (s != 0) {
            if (slashTo == address(0)) revert ZeroAddress();
            v.slashed += s;
            token.safeTransfer(slashTo, s);
            emit BondSlashed(vid, slashAmount, slashTo, reason);
        }
    }

    /// @notice Add an earned fee to the verifier's bond. The escrow transfers the tokens first.
    function credit(uint32 vid, uint256 amount) external onlyEscrow {
        Verifier storage v = _get(vid);
        uint128 a = SafeCast.toUint128(amount);
        v.free += a;
        v.earned += a;
        emit FeeCredited(vid, amount);
    }

    // ───────────────────────── operator ─────────────────────────

    function setEscrow(address escrow_) external onlyOperator {
        if (escrow != address(0)) revert EscrowAlreadySet();
        if (escrow_ == address(0)) revert ZeroAddress();
        escrow = escrow_;
        emit EscrowSet(escrow_);
    }

    function setOperator(address operator_) external onlyOperator {
        if (operator_ == address(0)) revert ZeroAddress();
        operator = operator_;
        emit OperatorSet(operator_);
    }

    function setMinReviewerBond(uint128 amount) external onlyOperator {
        minReviewerBond = amount;
        emit MinReviewerBondSet(amount);
    }

    function setUnbondDelay(uint64 delay) external onlyOperator {
        if (delay > MAX_UNBOND_DELAY) revert DelayTooLong();
        unbondDelay = delay;
        emit UnbondDelaySet(delay);
    }

    // ───────────────────────── views ─────────────────────────

    function getVerifier(uint32 vid) external view returns (Verifier memory) {
        return _verifiers[vid];
    }

    /// @notice Resolve a vote key. Returns vid 0 for unknown keys.
    function voter(address key) external view returns (uint32 vid, Kind kind, bool revoked) {
        vid = vidByKey[key];
        Verifier storage v = _verifiers[vid];
        return (vid, v.kind, v.revoked);
    }

    /// @notice What the escrow checks when a verifier is named on a new agreement.
    function panelInfo(uint32 vid)
        external
        view
        returns (address owner, address voteKey, Kind kind, bytes32 family, bool eligible)
    {
        Verifier storage v = _verifiers[vid];
        owner = v.owner;
        voteKey = v.voteKey;
        kind = v.kind;
        family = v.family;
        eligible = kind != Kind.None && !v.revoked && (kind == Kind.Runner || v.free >= minReviewerBond);
    }

    // ───────────────────────── internal ─────────────────────────

    function _get(uint32 vid) internal view returns (Verifier storage v) {
        v = _verifiers[vid];
        if (v.kind == Kind.None) revert UnknownVerifier();
    }

    function _owned(uint32 vid) internal view returns (Verifier storage v) {
        v = _get(vid);
        if (msg.sender != v.owner) revert NotOwner();
    }
}
