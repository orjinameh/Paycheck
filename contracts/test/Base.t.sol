// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {PayCheckEscrow} from "../src/PayCheckEscrow.sol";
import {VerifierRegistry} from "../src/VerifierRegistry.sol";
import {AgentIdentityRegistry} from "../src/identity/AgentIdentityRegistry.sol";
import {IIdentityRegistry} from "../src/interfaces/IIdentityRegistry.sol";
import {MockUSD8} from "./mocks/MockUSD8.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @dev Shared fixture: tUSD8 double, identity registry, verifier registry and escrow, with a runner and
///      three bonded reviewers from different model families. The test contract is the operator and owns
///      every verifier identity; clients, developers and arbiters are separate keys.
abstract contract Base is Test {
    MockUSD8 internal usd;
    AgentIdentityRegistry internal ids;
    VerifierRegistry internal reg;
    PayCheckEscrow internal esc;

    uint256 internal clientPk = 0xC11E;
    uint256 internal devPk = 0xDE5;
    address internal client;
    address internal dev;
    address internal payee = makeAddr("payee");
    address internal arbiter = makeAddr("arbiter");
    address internal auditor = makeAddr("auditor");
    address internal treasury = makeAddr("treasury");
    address internal relayer = makeAddr("relayer");

    address internal runnerKey = makeAddr("runnerKey");
    address internal reviewerAKey = makeAddr("reviewerAKey");
    address internal reviewerBKey = makeAddr("reviewerBKey");
    address internal reviewerCKey = makeAddr("reviewerCKey");

    uint32 internal runner;
    uint32 internal reviewerA;
    uint32 internal reviewerB;
    uint32 internal reviewerC;

    uint256 internal constant BOND = 5e6;
    uint256 internal constant ONE = 1e6;
    uint64 internal constant VETO_BASE = 1 hours;
    uint64 internal constant COMMIT_WINDOW = 1 hours;
    uint64 internal constant REVEAL_WINDOW = 1 hours;

    bytes32 internal constant SPEC = keccak256("spec");
    bytes20 internal constant COMMIT_1 = bytes20(keccak256("commit-1"));
    bytes20 internal constant COMMIT_2 = bytes20(keccak256("commit-2"));
    bytes32 internal constant DELIVERY = keccak256("delivery");

    uint256 internal saltNonce;

    function setUp() public virtual {
        vm.warp(1_750_000_000);
        client = vm.addr(clientPk);
        dev = vm.addr(devPk);

        usd = new MockUSD8();
        ids = new AgentIdentityRegistry();
        reg = new VerifierRegistry(IERC20(address(usd)), IIdentityRegistry(address(ids)), address(this), 5e5, 1 days);
        esc = new PayCheckEscrow(IERC20(address(usd)), reg, IIdentityRegistry(address(ids)), address(this));
        reg.setEscrow(address(esc));
        esc.setArbiter(arbiter, true);
        esc.setAuditor(auditor);
        esc.setFeeRecipient(treasury);

        runner = _registerVerifier(runnerKey, VerifierRegistry.Kind.Runner, "deterministic", 0);
        reviewerA = _registerVerifier(reviewerAKey, VerifierRegistry.Kind.Reviewer, "anthropic", BOND);
        reviewerB = _registerVerifier(reviewerBKey, VerifierRegistry.Kind.Reviewer, "openai", BOND);
        reviewerC = _registerVerifier(reviewerCKey, VerifierRegistry.Kind.Reviewer, "google", BOND);

        usd.mint(client, 1_000e6);
    }

    // ───────────────────────── setup helpers ─────────────────────────

    function _registerVerifier(address voteKey, VerifierRegistry.Kind kind, bytes32 family, uint256 bondAmount)
        internal
        returns (uint32 vid)
    {
        uint256 agentId = ids.register("ipfs://agent-card");
        vid = reg.register(agentId, voteKey, kind, family);
        if (bondAmount > 0) {
            usd.mint(address(this), bondAmount);
            usd.approve(address(reg), bondAmount);
            reg.bond(vid, bondAmount);
        }
    }

    function _panel() internal view returns (uint32[] memory p) {
        p = new uint32[](3);
        p[0] = runner;
        p[1] = reviewerA;
        p[2] = reviewerB;
    }

    function _terms(uint256[] memory amounts) internal returns (PayCheckEscrow.Terms memory t) {
        uint64[] memory deadlines = new uint64[](amounts.length);
        for (uint256 i; i < amounts.length; ++i) {
            deadlines[i] = uint64(block.timestamp + 30 days);
        }
        t = PayCheckEscrow.Terms({
            client: client,
            developer: dev,
            payee: payee,
            arbiter: arbiter,
            specHash: SPEC,
            auditCommitment: keccak256(abi.encode("random", ++saltNonce)),
            devAgentId: 0,
            verifierIds: _panel(),
            amounts: amounts,
            deadlines: deadlines,
            vetoBase: VETO_BASE,
            commitWindow: COMMIT_WINDOW,
            revealWindow: REVEAL_WINDOW,
            salt: keccak256(abi.encode("salt", ++saltNonce))
        });
    }

    function _one(uint256 amount) internal pure returns (uint256[] memory a) {
        a = new uint256[](1);
        a[0] = amount;
    }

    function _total(PayCheckEscrow.Terms memory t) internal pure returns (uint256 total) {
        for (uint256 i; i < t.amounts.length; ++i) {
            total += t.amounts[i] + t.amounts[i] / 100;
        }
    }

    function _devSig(PayCheckEscrow.Terms memory t) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(devPk, esc.hashTerms(t));
        return abi.encodePacked(r, s, v);
    }

    function _fundAuth(PayCheckEscrow.Terms memory t, bytes32 id)
        internal
        view
        returns (PayCheckEscrow.FundAuth memory auth)
    {
        uint256 validBefore = block.timestamp + 1 hours;
        bytes32 digest = usd.receiveAuthorizationDigest(client, address(esc), _total(t), 0, validBefore, id);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(clientPk, digest);
        auth = PayCheckEscrow.FundAuth({validAfter: 0, validBefore: validBefore, v: v, r: r, s: s});
    }

    /// @dev Create through the relayer with the client's EIP-3009 signature (the gasless path).
    function _create(PayCheckEscrow.Terms memory t) internal returns (bytes32 id) {
        id = esc.hashTerms(t);
        PayCheckEscrow.FundAuth memory auth = _fundAuth(t, id);
        bytes memory sig = _devSig(t);
        vm.prank(relayer);
        bytes32 got = esc.createAgreement(t, sig, auth);
        assertEq(got, id, "agreement id");
    }

    function _createOne(uint256 amount) internal returns (bytes32 id) {
        id = _create(_terms(_one(amount)));
    }

    // ───────────────────────── work helpers ─────────────────────────

    function _submit(bytes32 id, uint256 m, bytes20 commitSha) internal {
        uint256 attempt = uint256(esc.getMilestone(id, m).attempt) + 1;
        bytes32 digest = esc.submissionDigest(id, m, attempt, commitSha, DELIVERY);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(devPk, digest);
        vm.prank(relayer);
        esc.submitWork(id, m, commitSha, DELIVERY, abi.encodePacked(r, s, v));
    }

    function _salt(address key, bytes32 id, uint256 m) internal view returns (bytes32) {
        return keccak256(abi.encode(key, id, m, esc.getMilestone(id, m).attempt));
    }

    function _evidence(address key) internal pure returns (bytes32) {
        return keccak256(abi.encode("evidence", key));
    }

    function _vid(address key) internal view returns (uint32) {
        return reg.vidByKey(key);
    }

    function _commit(bytes32 id, uint256 m, address key, PayCheckEscrow.Verdict verdict) internal {
        uint256 attempt = esc.getMilestone(id, m).attempt;
        bytes32 sealHash = esc.sealOf(verdict, _evidence(key), _salt(key, id, m), _vid(key), id, m, attempt);
        vm.prank(key);
        esc.commitVerdict(id, m, attempt, sealHash);
    }

    function _reveal(bytes32 id, uint256 m, address key, PayCheckEscrow.Verdict verdict) internal {
        bytes32 salt = _salt(key, id, m);
        vm.prank(key);
        esc.revealVerdict(id, m, verdict, _evidence(key), salt);
    }

    /// @dev Runner, reviewer A and reviewer B all commit, then all reveal (auto-tally on the last reveal).
    function _vote(
        bytes32 id,
        uint256 m,
        PayCheckEscrow.Verdict r,
        PayCheckEscrow.Verdict a,
        PayCheckEscrow.Verdict b
    ) internal {
        _commit(id, m, runnerKey, r);
        _commit(id, m, reviewerAKey, a);
        _commit(id, m, reviewerBKey, b);
        _reveal(id, m, runnerKey, r);
        _reveal(id, m, reviewerAKey, a);
        _reveal(id, m, reviewerBKey, b);
    }

    function _voteAll(bytes32 id, uint256 m, PayCheckEscrow.Verdict verdict) internal {
        _vote(id, m, verdict, verdict, verdict);
    }

    // ───────────────────────── views ─────────────────────────

    function _state(bytes32 id, uint256 m) internal view returns (PayCheckEscrow.State) {
        return esc.getMilestone(id, m).state;
    }

    function _free(uint32 vid) internal view returns (uint256) {
        return reg.getVerifier(vid).free;
    }

    function _locked(uint32 vid) internal view returns (uint256) {
        return reg.getVerifier(vid).locked;
    }

    function _lockCount(uint32 vid) internal view returns (uint256) {
        return reg.getVerifier(vid).lockCount;
    }

    function _bondTotal(uint32 vid) internal view returns (uint256) {
        VerifierRegistry.Verifier memory v = reg.getVerifier(vid);
        return uint256(v.free) + v.locked + v.unbonding;
    }

    function _assertNoOpenLocks() internal view {
        assertEq(_lockCount(runner), 0, "runner locks");
        assertEq(_lockCount(reviewerA), 0, "reviewerA locks");
        assertEq(_lockCount(reviewerB), 0, "reviewerB locks");
        assertEq(_lockCount(reviewerC), 0, "reviewerC locks");
        assertEq(_locked(reviewerA) + _locked(reviewerB) + _locked(reviewerC), 0, "locked amounts");
    }

    function _assertRegistrySolvent() internal view {
        uint256 owed;
        for (uint32 vid = 1; vid <= reg.verifierCount(); ++vid) {
            owed += _bondTotal(vid);
        }
        assertGe(usd.balanceOf(address(reg)), owed, "registry solvent");
    }
}
