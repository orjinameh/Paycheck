// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IIdentityRegistry} from "./interfaces/IIdentityRegistry.sol";
import {IERC3009} from "./interfaces/IERC3009.sol";
import {VerifierRegistry} from "./VerifierRegistry.sol";

/// @title PayCheckEscrow
/// @notice Milestone escrow in tUSD8 that pays for verified work.
///
///         A client and a developer sign the same Terms: an executable acceptance spec (by hash), the
///         milestones, and a panel of verifiers. When the developer submits a commit, every verifier seals
///         a verdict (commit-reveal) and each model reviewer locks 10% of the milestone behind its verdict.
///         A unanimous pass opens a veto window, after which anyone can release the payment. Anything
///         short of unanimity goes to the developer's fix loop or to an approved human arbiter.
///
///         Verifiers are accountable: an arbiter who overturns a verdict sends the wrong verifier's lock to
///         the side it hurt, and planted test jobs ("secret shoppers", committed in advance by the auditor)
///         burn the lock of any reviewer that gets one wrong.
///
///         The operator can approve arbiters, set the auditor and fee recipient, and pause new agreements.
///         It can never move escrowed or bonded funds, and there is no proxy.
contract PayCheckEscrow is EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ───────────────────────── types ─────────────────────────

    enum State {
        None,
        Open, // funded, waiting for work
        Submitted, // verifiers are sealing and revealing verdicts
        Passed, // unanimous pass; client can veto until vetoUntil
        Failed, // developer can fix and resubmit, or dispute
        Review, // waiting for the arbiter (72h)
        Paid,
        Refunded
    }

    enum Verdict {
        None,
        Pass,
        Fail,
        Escalate
    }

    enum Ruling {
        None,
        Pay,
        Refund,
        Reopen
    }

    enum SlashMode {
        None,
        Arbiter,
        Audit
    }

    /// @notice What both parties sign. Its EIP-712 digest is the agreement id.
    struct Terms {
        address client;
        address developer;
        address payee;
        address arbiter;
        bytes32 specHash; // keccak256 of the canonical acceptance spec JSON
        bytes32 auditCommitment; // random for real jobs; auditCommitmentOf(...) for planted ones
        uint256 devAgentId; // ERC-8004 agent of the developer, 0 for none
        uint32[] verifierIds;
        uint256[] amounts;
        uint64[] deadlines;
        uint64 vetoBase;
        uint64 commitWindow;
        uint64 revealWindow;
        bytes32 salt;
    }

    /// @notice EIP-3009 authorization from the client. validBefore == 0 means "client pays directly".
    struct FundAuth {
        uint256 validAfter;
        uint256 validBefore;
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

    struct Agreement {
        address client;
        address developer;
        address payee;
        address arbiter;
        bytes32 specHash;
        bytes32 auditCommitment;
        uint256 devAgentId;
        uint64 vetoBase;
        uint64 commitWindow;
        uint64 revealWindow;
        uint8 milestoneCount;
        uint8 verifierCount;
        bool aiFrozen;
        uint32[4] verifierIds;
    }

    struct Milestone {
        uint128 amount;
        uint128 fee;
        uint64 deadline;
        uint64 commitDeadline;
        uint64 revealDeadline;
        uint64 vetoUntil;
        uint64 reviewUntil;
        uint64 failedAt;
        State state;
        uint8 attempt;
        uint8 commits;
        uint8 reveals;
        bool tallied;
        bool lastGreen;
        bool disputed;
        bytes20 commit;
        bytes32 deliveryHash;
    }

    struct Vote {
        bytes32 sealHash;
        bytes32 evidenceHash;
        uint128 lock;
        Verdict verdict;
        bool committed;
        bool settled;
    }

    struct Record {
        uint64 paid;
        uint64 refunded;
        uint128 paidValue;
    }

    // ───────────────────────── constants ─────────────────────────

    uint256 public constant BPS = 10_000;
    uint256 public constant FEE_BPS = 100; // 1%, funded on top of each milestone
    uint256 public constant OPERATOR_SHARE_BPS = 2_000; // 20% of the fee; 80% to verifiers who matched
    uint256 public constant LOCK_BPS = 1_000; // a reviewer locks 10% of the milestone per verdict
    uint256 public constant MISSED_REVEAL_PENALTY_BPS = 5_000; // half the lock goes to the payee
    uint256 public constant MAX_MILESTONES = 10;
    uint256 public constant MAX_VERIFIERS = 4;
    uint256 public constant MAX_ATTEMPTS = 5;
    uint256 public constant MIN_AMOUNT = 10_000; // 0.01 tUSD8
    uint256 public constant MAX_TOTAL = 100e6; // testnet guardrail: 100 tUSD8 per agreement
    uint64 public constant MIN_WINDOW = 1 minutes;
    uint64 public constant MAX_WINDOW = 7 days;
    uint64 public constant REVIEW_WINDOW = 72 hours;
    uint64 public constant DISPUTE_WINDOW = 3 days;
    uint64 public constant MAX_DEADLINE = 365 days;
    address public constant BURN = 0x000000000000000000000000000000000000dEaD;
    bytes32 public constant AUDIT_TAG = keccak256("PayCheck.audit.v1");

    bytes32 public constant TERMS_TYPEHASH = keccak256(
        "Terms(address client,address developer,address payee,address arbiter,bytes32 specHash,bytes32 auditCommitment,uint256 devAgentId,uint32[] verifierIds,uint256[] amounts,uint64[] deadlines,uint64 vetoBase,uint64 commitWindow,uint64 revealWindow,bytes32 salt)"
    );
    bytes32 public constant SUBMISSION_TYPEHASH = keccak256(
        "Submission(bytes32 agreementId,uint256 milestone,uint256 attempt,bytes20 commit,bytes32 deliveryHash)"
    );

    // ───────────────────────── storage ─────────────────────────

    IERC20 public immutable token;
    VerifierRegistry public immutable registry;
    IIdentityRegistry public immutable identity;

    address public operator;
    address public auditor;
    address public feeRecipient;
    bool public paused;
    uint256 public agreementCount;

    mapping(address arbiter => bool) public approvedArbiter;
    mapping(bytes32 id => Agreement) private _agreements;
    mapping(bytes32 id => mapping(uint256 m => Milestone)) private _milestones;
    mapping(bytes32 id => mapping(uint256 m => mapping(uint256 attempt => mapping(uint256 slot => Vote)))) private
        _votes;
    mapping(address developer => Record) public developerRecord;
    mapping(uint256 agentId => Record) public agentRecord;

    // ───────────────────────── events ─────────────────────────

    event AgreementCreated(
        bytes32 indexed id,
        address indexed client,
        address indexed developer,
        address payee,
        address arbiter,
        bytes32 specHash,
        uint256 devAgentId,
        uint256 total
    );
    event MilestoneFunded(bytes32 indexed id, uint256 indexed milestone, uint256 amount, uint64 deadline);
    event WorkSubmitted(
        bytes32 indexed id,
        uint256 indexed milestone,
        uint256 attempt,
        bytes20 commit,
        bytes32 deliveryHash,
        State state
    );
    event VerdictCommitted(
        bytes32 indexed id, uint256 indexed milestone, uint256 attempt, uint32 indexed verifierId, uint256 lockAmount
    );
    event VerdictRevealed(
        bytes32 indexed id,
        uint256 indexed milestone,
        uint256 attempt,
        uint32 indexed verifierId,
        Verdict verdict,
        bytes32 evidenceHash
    );
    event AttemptTallied(bytes32 indexed id, uint256 indexed milestone, uint256 attempt, State state, uint64 windowEnd);
    event Vetoed(bytes32 indexed id, uint256 indexed milestone, uint64 reviewUntil);
    event Disputed(bytes32 indexed id, uint256 indexed milestone, uint64 reviewUntil);
    event ClientAccepted(bytes32 indexed id, uint256 indexed milestone);
    event Ruled(bytes32 indexed id, uint256 indexed milestone, Ruling ruling);
    event TimeoutSettled(bytes32 indexed id, uint256 indexed milestone, bool paid);
    event AuditRevealed(bytes32 indexed id, uint256 indexed milestone, bool good);
    event VerdictOverturned(
        bytes32 indexed id, uint256 indexed milestone, uint32 indexed verifierId, uint256 amount, address to
    );
    event ShopperFailed(bytes32 indexed id, uint256 indexed milestone, uint32 indexed verifierId, uint256 burned);
    event MissedReveal(bytes32 indexed id, uint256 indexed milestone, uint32 indexed verifierId, uint256 penalty);
    event Paid(bytes32 indexed id, uint256 indexed milestone, address indexed payee, uint256 amount);
    event Refunded(bytes32 indexed id, uint256 indexed milestone, address indexed client, uint256 amount);
    event FeeSettled(
        bytes32 indexed id, uint256 indexed milestone, uint256 operatorCut, uint256 verifierPool, uint256 sharedBy
    );
    event PayeeHold(bytes32 indexed id, uint256 indexed milestone, address expected, address current);
    event AIFrozen(bytes32 indexed id);
    event AuditorSet(address auditor);
    event ArbiterApproved(address indexed arbiter, bool approved);
    event FeeRecipientSet(address feeRecipient);
    event PausedSet(bool paused);
    event OperatorSet(address operator);

    // ───────────────────────── errors ─────────────────────────

    error NotOperator();
    error NotClient();
    error NotDeveloper();
    error NotArbiter();
    error NotAuditor();
    error NotVerifier();
    error NotPanelVerifier();
    error RevokedVerifier();
    error NewAgreementsPaused();
    error AgreementExists();
    error UnknownAgreement();
    error UnknownMilestone();
    error ZeroAddress();
    error PartiesNotDistinct();
    error ArbiterNotApproved();
    error PayeeNotAgentWallet();
    error NotAgentController();
    error BadWindow();
    error BadMilestones();
    error BadDeadline();
    error BadAmount();
    error TotalTooLarge();
    error BadPanel();
    error VerifierNotEligible(uint32 verifierId);
    error ConflictedVerifier(uint32 verifierId);
    error SameFamily(uint32 verifierId);
    error BadSignature();
    error FundingMismatch();
    error BadState(State state);
    error DeadlinePassed();
    error DeadlineNotPassed();
    error TooManyAttempts();
    error EmptyCommit();
    error WrongAttempt();
    error CommitClosed();
    error EmptySeal();
    error AlreadyCommitted();
    error RevealTooEarly();
    error RevealClosed();
    error NotCommitted();
    error AlreadyRevealed();
    error SealMismatch();
    error BadVerdict();
    error BadRuling();
    error VetoWindowClosed();
    error VetoWindowOpen(uint64 until);
    error ReviewWindowOpen(uint64 until);
    error ReviewWindowClosed();
    error DisputeWindowClosed();
    error AlreadyDisputed();
    error AlreadyFrozen();
    error BadAuditProof();
    error TooEarly(uint256 at);

    modifier onlyOperator() {
        if (msg.sender != operator) revert NotOperator();
        _;
    }

    constructor(IERC20 token_, VerifierRegistry registry_, IIdentityRegistry identity_, address operator_)
        EIP712("PayCheck", "1")
    {
        if (
            address(token_) == address(0) || address(registry_) == address(0) || address(identity_) == address(0)
                || operator_ == address(0)
        ) revert ZeroAddress();
        token = token_;
        registry = registry_;
        identity = identity_;
        operator = operator_;
        feeRecipient = operator_;
    }

    // ───────────────────────── agreement ─────────────────────────

    /// @notice Lock the funds for every milestone and start the agreement.
    /// @param t       the Terms both parties signed
    /// @param devSig  developer's EIP-712 signature over the Terms (EOA or ERC-1271); unused if the
    ///                developer sends the transaction
    /// @param auth    client's EIP-3009 ReceiveWithAuthorization with nonce = agreement id, so one
    ///                signature both consents to the Terms and funds them, and anyone can relay it.
    ///                With auth.validBefore == 0 the client must send the transaction and have approved
    ///                the escrow for the total.
    function createAgreement(Terms calldata t, bytes calldata devSig, FundAuth calldata auth)
        external
        nonReentrant
        returns (bytes32 id)
    {
        if (paused) revert NewAgreementsPaused();
        id = hashTerms(t);
        if (_agreements[id].client != address(0)) revert AgreementExists();
        _checkParties(t);
        _checkMilestones(t);
        _checkPanel(t);
        if (msg.sender != t.developer && !SignatureChecker.isValidSignatureNow(t.developer, id, devSig)) {
            revert BadSignature();
        }
        _storeAgreement(id, t);
        uint256 total = _storeMilestones(id, t);
        _collect(t.client, id, total, auth);
        unchecked {
            ++agreementCount;
        }
        emit AgreementCreated(id, t.client, t.developer, t.payee, t.arbiter, t.specHash, t.devAgentId, total);
    }

    // ───────────────────────── work ─────────────────────────

    /// @notice Submit a commit for verification. Relayable with the developer's Submission signature.
    function submitWork(bytes32 id, uint256 m, bytes20 commitSha, bytes32 deliveryHash, bytes calldata devSig)
        external
        nonReentrant
    {
        Agreement storage a = _agreement(id);
        Milestone storage ms = _milestone(id, a, m);
        if (ms.state != State.Open && ms.state != State.Failed) revert BadState(ms.state);
        if (block.timestamp > ms.deadline) revert DeadlinePassed();
        if (ms.attempt >= MAX_ATTEMPTS) revert TooManyAttempts();
        if (commitSha == bytes20(0)) revert EmptyCommit();
        uint256 attempt = uint256(ms.attempt) + 1;
        if (msg.sender != a.developer) {
            bytes32 digest = submissionDigest(id, m, attempt, commitSha, deliveryHash);
            if (!SignatureChecker.isValidSignatureNow(a.developer, digest, devSig)) revert BadSignature();
        }
        // a resubmission frees whatever the previous attempt still had locked, without slashing
        _settleLocks(id, a, m, ms, Verdict.None, SlashMode.None);
        _startAttempt(a, ms, attempt, commitSha, deliveryHash);
        emit WorkSubmitted(id, m, attempt, commitSha, deliveryHash, ms.state);
    }

    // ───────────────────────── verifiers ─────────────────────────

    /// @notice Seal a verdict: sealHash = sealOf(verdict, evidenceHash, salt, verifierId, id, m, attempt).
    ///         Reviewers lock LOCK_BPS of the milestone behind it.
    function commitVerdict(bytes32 id, uint256 m, uint256 attempt, bytes32 sealHash) external nonReentrant {
        Agreement storage a = _agreement(id);
        Milestone storage ms = _milestone(id, a, m);
        if (ms.state != State.Submitted) revert BadState(ms.state);
        if (attempt != ms.attempt) revert WrongAttempt();
        if (block.timestamp > ms.commitDeadline) revert CommitClosed();
        if (sealHash == bytes32(0)) revert EmptySeal();
        (uint32 vid, uint256 slot, bool isReviewer) = _panelSlot(a);
        Vote storage v = _votes[id][m][attempt][slot];
        if (v.committed) revert AlreadyCommitted();
        uint256 lockAmount = isReviewer ? uint256(ms.amount) * LOCK_BPS / BPS : 0;
        v.committed = true;
        v.sealHash = sealHash;
        v.lock = uint128(lockAmount);
        ms.commits += 1;
        registry.lock(vid, lockAmount);
        emit VerdictCommitted(id, m, attempt, vid, lockAmount);
    }

    /// @notice Open a sealed verdict. Reveals start once every verifier has committed or the commit
    ///         window has closed, so nobody can copy a verdict they have already seen.
    function revealVerdict(bytes32 id, uint256 m, Verdict verdict, bytes32 evidenceHash, bytes32 salt)
        external
        nonReentrant
    {
        if (verdict == Verdict.None) revert BadVerdict();
        Agreement storage a = _agreement(id);
        Milestone storage ms = _milestone(id, a, m);
        _checkRevealOpen(a, ms);
        uint256 attempt = ms.attempt;
        (uint32 vid, uint256 slot,) = _panelSlot(a);
        bytes32 expected = sealOf(verdict, evidenceHash, salt, vid, id, m, attempt);
        Vote storage v = _votes[id][m][attempt][slot];
        if (!v.committed) revert NotCommitted();
        if (v.verdict != Verdict.None) revert AlreadyRevealed();
        if (v.sealHash != expected) revert SealMismatch();
        v.verdict = verdict;
        v.evidenceHash = evidenceHash;
        ms.reveals += 1;
        emit VerdictRevealed(id, m, attempt, vid, verdict, evidenceHash);
        if (_allRevealed(a, ms)) _tally(id, a, m, ms);
    }

    /// @notice Count the verdicts once the reveal window has closed (or everyone who committed revealed).
    function finalizeAttempt(bytes32 id, uint256 m) external nonReentrant {
        Agreement storage a = _agreement(id);
        Milestone storage ms = _milestone(id, a, m);
        if (ms.state != State.Submitted) revert BadState(ms.state);
        if (block.timestamp <= ms.revealDeadline && !_allRevealed(a, ms)) revert TooEarly(ms.revealDeadline);
        _tally(id, a, m, ms);
    }

    // ───────────────────────── client ─────────────────────────

    /// @notice Stop a unanimous pass inside the veto window and send it to the arbiter.
    function veto(bytes32 id, uint256 m) external {
        Agreement storage a = _agreement(id);
        if (msg.sender != a.client) revert NotClient();
        Milestone storage ms = _milestone(id, a, m);
        if (ms.state != State.Passed) revert BadState(ms.state);
        if (block.timestamp > ms.vetoUntil) revert VetoWindowClosed();
        _openReview(ms);
        emit Vetoed(id, m, ms.reviewUntil);
    }

    /// @notice Pay now, whatever the verifiers said. Never slashes anyone, so a client and developer
    ///         acting together cannot use it to drain verifier bonds.
    function accept(bytes32 id, uint256 m) external nonReentrant {
        Agreement storage a = _agreement(id);
        if (msg.sender != a.client) revert NotClient();
        Milestone storage ms = _milestone(id, a, m);
        State s = ms.state;
        if (s != State.Submitted && s != State.Passed && s != State.Failed && s != State.Review) revert BadState(s);
        emit ClientAccepted(id, m);
        if (_holdPayee(id, a, m, ms)) return;
        _settleLocks(id, a, m, ms, Verdict.None, SlashMode.None);
        _pay(id, a, m, ms);
    }

    /// @notice Kill switch: from now on no AI verdict can move this agreement's money. Milestones being
    ///         verified or waiting out a veto window go to the arbiter, and new submissions go straight there.
    function freezeAI(bytes32 id) external {
        Agreement storage a = _agreement(id);
        if (msg.sender != a.client) revert NotClient();
        if (a.aiFrozen) revert AlreadyFrozen();
        a.aiFrozen = true;
        uint256 n = a.milestoneCount;
        for (uint256 m; m < n; ++m) {
            Milestone storage ms = _milestones[id][m];
            if (ms.state == State.Submitted || ms.state == State.Passed) _openReview(ms);
        }
        emit AIFrozen(id);
    }

    // ───────────────────────── developer ─────────────────────────

    /// @notice Ask the arbiter to look at a failed attempt (once per attempt, within DISPUTE_WINDOW).
    function dispute(bytes32 id, uint256 m) external {
        Agreement storage a = _agreement(id);
        if (msg.sender != a.developer) revert NotDeveloper();
        Milestone storage ms = _milestone(id, a, m);
        if (ms.state != State.Failed) revert BadState(ms.state);
        if (block.timestamp > uint256(ms.failedAt) + DISPUTE_WINDOW) revert DisputeWindowClosed();
        if (ms.disputed) revert AlreadyDisputed();
        ms.disputed = true;
        _openReview(ms);
        emit Disputed(id, m, ms.reviewUntil);
    }

    // ───────────────────────── arbiter ─────────────────────────

    /// @notice Decide a milestone in Review. Revealed reviewer verdicts that disagree with the ruling are
    ///         slashed: a wrong Pass pays the client, a wrong Fail pays the payee. Escalate is never slashed.
    function rule(bytes32 id, uint256 m, Ruling ruling) external nonReentrant {
        Agreement storage a = _agreement(id);
        if (msg.sender != a.arbiter) revert NotArbiter();
        if (!approvedArbiter[msg.sender]) revert ArbiterNotApproved();
        Milestone storage ms = _milestone(id, a, m);
        if (ms.state != State.Review) revert BadState(ms.state);
        if (block.timestamp > ms.reviewUntil) revert ReviewWindowClosed();
        if (ruling == Ruling.None) revert BadRuling();
        Verdict truth = ruling == Ruling.Pay ? Verdict.Pass : Verdict.Fail;
        _settleLocks(id, a, m, ms, truth, ms.tallied ? SlashMode.Arbiter : SlashMode.None);
        emit Ruled(id, m, ruling);
        if (ruling == Ruling.Pay) {
            _pay(id, a, m, ms);
        } else if (ruling == Ruling.Refund) {
            _refund(id, a, m, ms, true);
        } else {
            _reopen(ms);
        }
    }

    // ───────────────────────── auditor ─────────────────────────

    /// @notice Reveal the answer to a planted job. Reviewers whose revealed verdict was wrong lose their
    ///         whole lock to the burn address, with no arbiter involved. Then the job settles.
    function revealAudit(bytes32 id, uint256 m, bool good, bytes32 salt) external nonReentrant {
        if (msg.sender != auditor) revert NotAuditor();
        Agreement storage a = _agreement(id);
        if (auditCommitmentOf(a.client, good, salt) != a.auditCommitment) revert BadAuditProof();
        Milestone storage ms = _milestone(id, a, m);
        State s = ms.state;
        if (!ms.tallied || (s != State.Passed && s != State.Failed && s != State.Review)) revert BadState(s);
        _settleLocks(id, a, m, ms, good ? Verdict.Pass : Verdict.Fail, SlashMode.Audit);
        emit AuditRevealed(id, m, good);
        if (good) _pay(id, a, m, ms);
        else _refund(id, a, m, ms, true);
    }

    // ───────────────────────── anyone ─────────────────────────

    /// @notice Pay a unanimous pass once the veto window is over.
    function release(bytes32 id, uint256 m) external nonReentrant {
        Agreement storage a = _agreement(id);
        Milestone storage ms = _milestone(id, a, m);
        if (ms.state != State.Passed) revert BadState(ms.state);
        if (block.timestamp <= ms.vetoUntil) revert VetoWindowOpen(ms.vetoUntil);
        if (_holdPayee(id, a, m, ms)) return;
        _settleLocks(id, a, m, ms, Verdict.None, SlashMode.None);
        _pay(id, a, m, ms);
    }

    /// @notice If the arbiter stays silent for REVIEW_WINDOW, the last unanimous pass stands; otherwise
    ///         the milestone reopens. Nobody is slashed.
    function settleTimeout(bytes32 id, uint256 m) external nonReentrant {
        Agreement storage a = _agreement(id);
        Milestone storage ms = _milestone(id, a, m);
        if (ms.state != State.Review) revert BadState(ms.state);
        if (block.timestamp <= ms.reviewUntil) revert ReviewWindowOpen(ms.reviewUntil);
        _settleLocks(id, a, m, ms, Verdict.None, SlashMode.None);
        bool paid = ms.lastGreen;
        emit TimeoutSettled(id, m, paid);
        if (paid) _pay(id, a, m, ms);
        else _reopen(ms);
    }

    /// @notice Refund the client when the developer never delivered (Open past the deadline) or let a
    ///         failure stand (Failed, past both the deadline and the dispute window).
    function reclaim(bytes32 id, uint256 m) external nonReentrant {
        Agreement storage a = _agreement(id);
        Milestone storage ms = _milestone(id, a, m);
        State s = ms.state;
        if (s == State.Open) {
            if (block.timestamp <= ms.deadline) revert DeadlineNotPassed();
            _refund(id, a, m, ms, false);
        } else if (s == State.Failed) {
            uint256 unlockAt = uint256(ms.failedAt) + DISPUTE_WINDOW;
            if (ms.deadline > unlockAt) unlockAt = ms.deadline;
            if (block.timestamp <= unlockAt) revert TooEarly(unlockAt);
            _settleLocks(id, a, m, ms, Verdict.None, SlashMode.None);
            _refund(id, a, m, ms, true);
        } else {
            revert BadState(s);
        }
    }

    // ───────────────────────── operator ─────────────────────────

    function setAuditor(address auditor_) external onlyOperator {
        auditor = auditor_;
        emit AuditorSet(auditor_);
    }

    function setArbiter(address arbiter, bool approved) external onlyOperator {
        if (arbiter == address(0)) revert ZeroAddress();
        approvedArbiter[arbiter] = approved;
        emit ArbiterApproved(arbiter, approved);
    }

    function setFeeRecipient(address feeRecipient_) external onlyOperator {
        if (feeRecipient_ == address(0)) revert ZeroAddress();
        feeRecipient = feeRecipient_;
        emit FeeRecipientSet(feeRecipient_);
    }

    /// @notice Stops new agreements only. Existing agreements always run to completion.
    function setPaused(bool paused_) external onlyOperator {
        paused = paused_;
        emit PausedSet(paused_);
    }

    function setOperator(address operator_) external onlyOperator {
        if (operator_ == address(0)) revert ZeroAddress();
        operator = operator_;
        emit OperatorSet(operator_);
    }

    // ───────────────────────── views ─────────────────────────

    function getAgreement(bytes32 id) external view returns (Agreement memory) {
        return _agreements[id];
    }

    function getMilestone(bytes32 id, uint256 m) external view returns (Milestone memory) {
        return _milestones[id][m];
    }

    function getVote(bytes32 id, uint256 m, uint256 attempt, uint256 slot) external view returns (Vote memory) {
        return _votes[id][m][attempt][slot];
    }

    function hashTerms(Terms calldata t) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            bytes.concat(
                abi.encode(
                    TERMS_TYPEHASH,
                    t.client,
                    t.developer,
                    t.payee,
                    t.arbiter,
                    t.specHash,
                    t.auditCommitment,
                    t.devAgentId
                ),
                abi.encode(
                    keccak256(abi.encodePacked(t.verifierIds)),
                    keccak256(abi.encodePacked(t.amounts)),
                    keccak256(abi.encodePacked(t.deadlines)),
                    t.vetoBase,
                    t.commitWindow,
                    t.revealWindow,
                    t.salt
                )
            )
        );
        return _hashTypedDataV4(structHash);
    }

    function submissionDigest(bytes32 id, uint256 m, uint256 attempt, bytes20 commitSha, bytes32 deliveryHash)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(keccak256(abi.encode(SUBMISSION_TYPEHASH, id, m, attempt, commitSha, deliveryHash)));
    }

    function sealOf(
        Verdict verdict,
        bytes32 evidenceHash,
        bytes32 salt,
        uint32 verifierId,
        bytes32 id,
        uint256 m,
        uint256 attempt
    ) public pure returns (bytes32) {
        return keccak256(abi.encode(verdict, evidenceHash, salt, verifierId, id, m, attempt));
    }

    function auditCommitmentOf(address client, bool good, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encode(AUDIT_TAG, client, good, salt));
    }

    /// @notice Veto window: vetoBase plus one day per 100 tUSD8, capped at MAX_WINDOW.
    function vetoDuration(uint256 amount, uint64 vetoBase) public pure returns (uint64) {
        uint256 d = uint256(vetoBase) + amount * 1 days / MAX_TOTAL;
        return d > MAX_WINDOW ? MAX_WINDOW : uint64(d);
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    // ───────────────────────── internal: creation ─────────────────────────

    function _checkParties(Terms calldata t) internal view {
        if (t.client == address(0) || t.developer == address(0) || t.payee == address(0)) revert ZeroAddress();
        if (
            t.client == t.developer || t.client == t.payee || t.client == t.arbiter || t.developer == t.arbiter
                || t.payee == t.arbiter
        ) revert PartiesNotDistinct();
        if (!approvedArbiter[t.arbiter]) revert ArbiterNotApproved();
        if (t.devAgentId != 0) {
            address wallet = identity.getAgentWallet(t.devAgentId);
            if (wallet != t.payee) revert PayeeNotAgentWallet();
            if (t.developer != wallet && t.developer != identity.ownerOf(t.devAgentId)) revert NotAgentController();
        }
    }

    function _checkMilestones(Terms calldata t) internal view {
        if (t.vetoBase < MIN_WINDOW || t.vetoBase > MAX_WINDOW) revert BadWindow();
        if (t.commitWindow < MIN_WINDOW || t.commitWindow > MAX_WINDOW) revert BadWindow();
        if (t.revealWindow < MIN_WINDOW || t.revealWindow > MAX_WINDOW) revert BadWindow();
        uint256 n = t.amounts.length;
        if (n == 0 || n > MAX_MILESTONES || t.deadlines.length != n) revert BadMilestones();
        for (uint256 i; i < n; ++i) {
            uint256 amount = t.amounts[i];
            if (amount < MIN_AMOUNT || amount > MAX_TOTAL) revert BadAmount();
            uint64 deadline = t.deadlines[i];
            if (deadline <= block.timestamp || deadline > block.timestamp + MAX_DEADLINE) revert BadDeadline();
        }
    }

    function _checkPanel(Terms calldata t) internal view {
        uint256 n = t.verifierIds.length;
        if (n == 0 || n > MAX_VERIFIERS) revert BadPanel();
        bytes32[MAX_VERIFIERS] memory families;
        bool hasReviewer;
        for (uint256 i; i < n; ++i) {
            uint32 vid = t.verifierIds[i];
            bytes32 family = _checkVerifier(t, vid);
            for (uint256 j; j < i; ++j) {
                if (t.verifierIds[j] == vid) revert BadPanel();
                if (family != bytes32(0) && families[j] == family) revert SameFamily(vid);
            }
            families[i] = family;
            if (family != bytes32(0)) hasReviewer = true;
        }
        if (!hasReviewer) revert BadPanel();
    }

    /// @return reviewerFamily the model family for reviewers, zero for runners
    function _checkVerifier(Terms calldata t, uint32 vid) internal view returns (bytes32 reviewerFamily) {
        (address owner, address voteKey, VerifierRegistry.Kind kind, bytes32 family, bool eligible) =
            registry.panelInfo(vid);
        if (!eligible) revert VerifierNotEligible(vid);
        if (_isParty(t, owner) || _isParty(t, voteKey)) revert ConflictedVerifier(vid);
        return kind == VerifierRegistry.Kind.Reviewer ? family : bytes32(0);
    }

    function _isParty(Terms calldata t, address x) internal pure returns (bool) {
        return x == t.client || x == t.developer || x == t.payee || x == t.arbiter;
    }

    function _storeAgreement(bytes32 id, Terms calldata t) internal {
        Agreement storage a = _agreements[id];
        a.client = t.client;
        a.developer = t.developer;
        a.payee = t.payee;
        a.arbiter = t.arbiter;
        a.specHash = t.specHash;
        a.auditCommitment = t.auditCommitment;
        a.devAgentId = t.devAgentId;
        a.vetoBase = t.vetoBase;
        a.commitWindow = t.commitWindow;
        a.revealWindow = t.revealWindow;
        a.milestoneCount = uint8(t.amounts.length);
        uint256 nv = t.verifierIds.length;
        a.verifierCount = uint8(nv);
        for (uint256 i; i < nv; ++i) {
            a.verifierIds[i] = t.verifierIds[i];
        }
    }

    function _storeMilestones(bytes32 id, Terms calldata t) internal returns (uint256 total) {
        uint256 n = t.amounts.length;
        uint256 sum;
        for (uint256 m; m < n; ++m) {
            uint256 amount = t.amounts[m];
            uint256 fee = amount * FEE_BPS / BPS;
            uint64 deadline = t.deadlines[m];
            Milestone storage ms = _milestones[id][m];
            ms.amount = uint128(amount);
            ms.fee = uint128(fee);
            ms.deadline = deadline;
            ms.state = State.Open;
            sum += amount;
            total += amount + fee;
            emit MilestoneFunded(id, m, amount, deadline);
        }
        if (sum > MAX_TOTAL) revert TotalTooLarge();
    }

    function _collect(address client, bytes32 id, uint256 total, FundAuth calldata auth) internal {
        uint256 balanceBefore = token.balanceOf(address(this));
        if (auth.validBefore == 0) {
            if (msg.sender != client) revert NotClient();
            token.safeTransferFrom(client, address(this), total);
        } else {
            _receiveWithAuthorization(client, id, total, auth);
        }
        if (token.balanceOf(address(this)) != balanceBefore + total) revert FundingMismatch();
    }

    function _receiveWithAuthorization(address client, bytes32 id, uint256 total, FundAuth calldata auth) private {
        IERC3009(address(token)).receiveWithAuthorization(
            client, address(this), total, auth.validAfter, auth.validBefore, id, auth.v, auth.r, auth.s
        );
    }

    // ───────────────────────── internal: attempts ─────────────────────────

    function _startAttempt(
        Agreement storage a,
        Milestone storage ms,
        uint256 attempt,
        bytes20 commitSha,
        bytes32 deliveryHash
    ) internal {
        ms.attempt = uint8(attempt);
        ms.commit = commitSha;
        ms.deliveryHash = deliveryHash;
        ms.commits = 0;
        ms.reveals = 0;
        ms.tallied = false;
        ms.lastGreen = false;
        ms.disputed = false;
        ms.vetoUntil = 0;
        ms.failedAt = 0;
        if (a.aiFrozen) {
            ms.commitDeadline = 0;
            ms.revealDeadline = 0;
            _openReview(ms);
        } else {
            uint64 commitDeadline = uint64(block.timestamp) + a.commitWindow;
            ms.state = State.Submitted;
            ms.commitDeadline = commitDeadline;
            ms.revealDeadline = commitDeadline + a.revealWindow;
            ms.reviewUntil = 0;
        }
    }

    function _panelSlot(Agreement storage a) internal view returns (uint32 vid, uint256 slot, bool isReviewer) {
        VerifierRegistry.Kind kind;
        bool revoked;
        (vid, kind, revoked) = registry.voter(msg.sender);
        if (vid == 0) revert NotVerifier();
        if (revoked) revert RevokedVerifier();
        uint256 n = a.verifierCount;
        for (slot = 0; slot < n; ++slot) {
            if (a.verifierIds[slot] == vid) return (vid, slot, kind == VerifierRegistry.Kind.Reviewer);
        }
        revert NotPanelVerifier();
    }

    function _checkRevealOpen(Agreement storage a, Milestone storage ms) internal view {
        if (ms.state != State.Submitted) revert BadState(ms.state);
        if (ms.commits != a.verifierCount && block.timestamp <= ms.commitDeadline) revert RevealTooEarly();
        if (block.timestamp > ms.revealDeadline) revert RevealClosed();
    }

    /// @dev True once every committed verdict is revealed and no more commits can arrive.
    function _allRevealed(Agreement storage a, Milestone storage ms) internal view returns (bool) {
        if (ms.reveals != ms.commits) return false;
        return ms.commits == a.verifierCount || block.timestamp > ms.commitDeadline;
    }

    function _tally(bytes32 id, Agreement storage a, uint256 m, Milestone storage ms) internal {
        uint256 attempt = ms.attempt;
        uint256 n = a.verifierCount;
        bool allPass = true;
        bool needsReview;
        for (uint256 i; i < n; ++i) {
            Vote storage v = _votes[id][m][attempt][i];
            Verdict verdict = v.verdict;
            if (verdict == Verdict.Pass) continue;
            allPass = false;
            if (verdict == Verdict.Fail) continue;
            needsReview = true; // Escalate, or no verdict at all
            if (verdict == Verdict.None && v.committed && !v.settled) _missedReveal(id, a, m, v, i);
        }
        ms.tallied = true;
        uint64 nowTs = uint64(block.timestamp);
        if (allPass) {
            ms.state = State.Passed;
            ms.lastGreen = true;
            ms.vetoUntil = nowTs + vetoDuration(ms.amount, a.vetoBase);
            emit AttemptTallied(id, m, attempt, State.Passed, ms.vetoUntil);
        } else if (needsReview) {
            _openReview(ms);
            emit AttemptTallied(id, m, attempt, State.Review, ms.reviewUntil);
        } else {
            ms.state = State.Failed;
            ms.failedAt = nowTs;
            emit AttemptTallied(id, m, attempt, State.Failed, nowTs + DISPUTE_WINDOW);
        }
    }

    function _missedReveal(bytes32 id, Agreement storage a, uint256 m, Vote storage v, uint256 slot) internal {
        uint32 vid = a.verifierIds[slot];
        uint256 lockAmount = v.lock;
        uint256 penalty = lockAmount * MISSED_REVEAL_PENALTY_BPS / BPS;
        v.settled = true;
        registry.settleLock(vid, lockAmount, penalty, a.payee, VerifierRegistry.SettleReason.MissedReveal);
        emit MissedReveal(id, m, vid, penalty);
    }

    // ───────────────────────── internal: settlement ─────────────────────────

    function _openReview(Milestone storage ms) internal {
        ms.state = State.Review;
        ms.reviewUntil = uint64(block.timestamp) + REVIEW_WINDOW;
    }

    function _reopen(Milestone storage ms) internal {
        ms.state = State.Failed;
        ms.failedAt = uint64(block.timestamp);
        ms.lastGreen = false;
        ms.reviewUntil = 0;
    }

    /// @dev Close every open verdict of the current attempt. With a slash mode, a revealed Pass or Fail
    ///      that disagrees with `truth` loses its whole lock; everything else is released.
    function _settleLocks(bytes32 id, Agreement storage a, uint256 m, Milestone storage ms, Verdict truth, SlashMode mode)
        internal
    {
        uint256 attempt = ms.attempt;
        if (attempt == 0) return;
        uint256 n = a.verifierCount;
        for (uint256 i; i < n; ++i) {
            Vote storage v = _votes[id][m][attempt][i];
            if (!v.committed || v.settled) continue;
            v.settled = true;
            _settleVote(id, a, m, v, a.verifierIds[i], truth, mode);
        }
    }

    function _settleVote(
        bytes32 id,
        Agreement storage a,
        uint256 m,
        Vote storage v,
        uint32 vid,
        Verdict truth,
        SlashMode mode
    ) internal {
        Verdict verdict = v.verdict;
        uint256 lockAmount = v.lock;
        bool wrong = mode != SlashMode.None && (verdict == Verdict.Pass || verdict == Verdict.Fail) && verdict != truth;
        if (!wrong) {
            registry.settleLock(vid, lockAmount, 0, address(0), VerifierRegistry.SettleReason.Released);
        } else if (mode == SlashMode.Audit) {
            registry.settleLock(vid, lockAmount, lockAmount, BURN, VerifierRegistry.SettleReason.ShopperBurn);
            emit ShopperFailed(id, m, vid, lockAmount);
        } else {
            address to = verdict == Verdict.Pass ? a.client : a.payee;
            registry.settleLock(vid, lockAmount, lockAmount, to, VerifierRegistry.SettleReason.Overturned);
            emit VerdictOverturned(id, m, vid, lockAmount, to);
        }
    }

    /// @dev Before an AI-driven or client payout, confirm the developer's ERC-8004 agent still points at
    ///      the signed payee. If it moved, hold the milestone for the arbiter instead of paying.
    function _holdPayee(bytes32 id, Agreement storage a, uint256 m, Milestone storage ms) internal returns (bool) {
        if (a.devAgentId == 0) return false;
        address current;
        try identity.getAgentWallet(a.devAgentId) returns (address wallet) {
            current = wallet;
        } catch {
            current = address(0);
        }
        if (current == a.payee) return false;
        if (ms.state != State.Review) _openReview(ms);
        emit PayeeHold(id, m, a.payee, current);
        return true;
    }

    function _pay(bytes32 id, Agreement storage a, uint256 m, Milestone storage ms) internal {
        ms.state = State.Paid;
        uint256 amount = ms.amount;
        Record storage r = developerRecord[a.developer];
        r.paid += 1;
        r.paidValue += uint128(amount);
        if (a.devAgentId != 0) {
            Record storage ar = agentRecord[a.devAgentId];
            ar.paid += 1;
            ar.paidValue += uint128(amount);
        }
        token.safeTransfer(a.payee, amount);
        emit Paid(id, m, a.payee, amount);
        _settleFee(id, a, m, ms, Verdict.Pass);
    }

    /// @param chargeFee false only when no work was ever submitted: the whole fee goes back too
    function _refund(bytes32 id, Agreement storage a, uint256 m, Milestone storage ms, bool chargeFee) internal {
        ms.state = State.Refunded;
        uint256 amount = ms.amount;
        developerRecord[a.developer].refunded += 1;
        if (a.devAgentId != 0) agentRecord[a.devAgentId].refunded += 1;
        if (chargeFee) {
            token.safeTransfer(a.client, amount);
            emit Refunded(id, m, a.client, amount);
            _settleFee(id, a, m, ms, Verdict.Fail);
        } else {
            token.safeTransfer(a.client, amount + ms.fee);
            emit Refunded(id, m, a.client, amount + ms.fee);
        }
    }

    /// @dev 20% of the fee to the operator; 80% shared by the verifiers whose revealed verdict matched the
    ///      outcome, added to their bonds. If none matched, that 80% goes back to the client.
    function _settleFee(bytes32 id, Agreement storage a, uint256 m, Milestone storage ms, Verdict matching) internal {
        uint256 fee = ms.fee;
        if (fee == 0) return;
        uint256 operatorCut = fee * OPERATOR_SHARE_BPS / BPS;
        uint256 pool = fee - operatorCut;
        uint256 attempt = ms.attempt;
        uint256 n = a.verifierCount;
        uint256 k;
        if (attempt != 0 && ms.tallied) {
            for (uint256 i; i < n; ++i) {
                if (_votes[id][m][attempt][i].verdict == matching) ++k;
            }
        }
        if (k == 0) {
            if (pool != 0) token.safeTransfer(a.client, pool);
        } else {
            uint256 share = pool / k;
            operatorCut += pool - share * k;
            if (share != 0) {
                token.safeTransfer(address(registry), share * k);
                for (uint256 i; i < n; ++i) {
                    if (_votes[id][m][attempt][i].verdict == matching) registry.credit(a.verifierIds[i], share);
                }
            }
        }
        if (operatorCut != 0) token.safeTransfer(feeRecipient, operatorCut);
        emit FeeSettled(id, m, operatorCut, pool, k);
    }

    // ───────────────────────── internal: lookups ─────────────────────────

    function _agreement(bytes32 id) internal view returns (Agreement storage a) {
        a = _agreements[id];
        if (a.client == address(0)) revert UnknownAgreement();
    }

    function _milestone(bytes32 id, Agreement storage a, uint256 m) internal view returns (Milestone storage) {
        if (m >= a.milestoneCount) revert UnknownMilestone();
        return _milestones[id][m];
    }
}
