// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Base} from "../Base.t.sol";
import {PayCheckEscrow} from "../../src/PayCheckEscrow.sol";
import {VerifierRegistry} from "../../src/VerifierRegistry.sol";
import {MockUSD8} from "../mocks/MockUSD8.sol";

/// @dev Drives random sequences of agreement actions. It owns its own deployment (via Base.setUp).
contract Handler is Base {
    bytes32[] public agreementIds;
    uint256 internal constant MAX_AGREEMENTS = 8;

    function escrow() external view returns (PayCheckEscrow) {
        return esc;
    }

    function registry() external view returns (VerifierRegistry) {
        return reg;
    }

    function token() external view returns (MockUSD8) {
        return usd;
    }

    function count() external view returns (uint256) {
        return agreementIds.length;
    }

    function _pick(uint256 seed) internal view returns (bytes32 id, bool ok) {
        if (agreementIds.length == 0) return (bytes32(0), false);
        return (agreementIds[seed % agreementIds.length], true);
    }

    function create(uint256 amountSeed) external {
        if (agreementIds.length >= MAX_AGREEMENTS) return;
        uint256 amount = bound(amountSeed, 10_000, 5e6);
        agreementIds.push(_createOne(amount));
    }

    function submit(uint256 seed) external {
        (bytes32 id, bool ok) = _pick(seed);
        if (!ok) return;
        PayCheckEscrow.Milestone memory ms = esc.getMilestone(id, 0);
        bool open = ms.state == PayCheckEscrow.State.Open || ms.state == PayCheckEscrow.State.Failed;
        if (!open || ms.attempt >= 5 || block.timestamp > ms.deadline) return;
        _submit(id, 0, bytes20(keccak256(abi.encode(seed, ms.attempt))));
    }

    function vote(uint256 seed, uint8 a, uint8 b, uint8 c) external {
        (bytes32 id, bool ok) = _pick(seed);
        if (!ok) return;
        PayCheckEscrow.Milestone memory ms = esc.getMilestone(id, 0);
        if (ms.state != PayCheckEscrow.State.Submitted || ms.commits != 0) return;
        if (block.timestamp > ms.commitDeadline) return;
        _vote(id, 0, _v(a), _v(b), _v(c));
    }

    function partialVote(uint256 seed, uint8 a) external {
        (bytes32 id, bool ok) = _pick(seed);
        if (!ok) return;
        PayCheckEscrow.Milestone memory ms = esc.getMilestone(id, 0);
        if (ms.state != PayCheckEscrow.State.Submitted || ms.commits != 0) return;
        if (block.timestamp > ms.commitDeadline) return;
        _commit(id, 0, runnerKey, _v(a));
        _commit(id, 0, reviewerAKey, _v(a));
        _commit(id, 0, reviewerBKey, _v(a));
        _reveal(id, 0, reviewerAKey, _v(a)); // runner and B never reveal
    }

    function warp(uint256 secs) external {
        vm.warp(block.timestamp + bound(secs, 1, 4 days));
    }

    function finalize(uint256 seed) external {
        (bytes32 id, bool ok) = _pick(seed);
        if (ok) try esc.finalizeAttempt(id, 0) {} catch {}
    }

    function release(uint256 seed) external {
        (bytes32 id, bool ok) = _pick(seed);
        if (ok) try esc.release(id, 0) {} catch {}
    }

    function veto(uint256 seed) external {
        (bytes32 id, bool ok) = _pick(seed);
        if (!ok) return;
        vm.prank(client);
        try esc.veto(id, 0) {} catch {}
    }

    function accept(uint256 seed) external {
        (bytes32 id, bool ok) = _pick(seed);
        if (!ok) return;
        vm.prank(client);
        try esc.accept(id, 0) {} catch {}
    }

    function freeze(uint256 seed) external {
        (bytes32 id, bool ok) = _pick(seed);
        if (!ok) return;
        vm.prank(client);
        try esc.freezeAI(id) {} catch {}
    }

    function dispute(uint256 seed) external {
        (bytes32 id, bool ok) = _pick(seed);
        if (!ok) return;
        vm.prank(dev);
        try esc.dispute(id, 0) {} catch {}
    }

    function rule(uint256 seed, uint8 r) external {
        (bytes32 id, bool ok) = _pick(seed);
        if (!ok) return;
        vm.prank(arbiter);
        try esc.rule(id, 0, PayCheckEscrow.Ruling(1 + (r % 3))) {} catch {}
    }

    function timeout(uint256 seed) external {
        (bytes32 id, bool ok) = _pick(seed);
        if (ok) try esc.settleTimeout(id, 0) {} catch {}
    }

    function reclaim(uint256 seed) external {
        (bytes32 id, bool ok) = _pick(seed);
        if (ok) try esc.reclaim(id, 0) {} catch {}
    }

    function _v(uint8 x) internal pure returns (PayCheckEscrow.Verdict) {
        return PayCheckEscrow.Verdict(1 + (x % 3));
    }
}

contract InvariantTest is Test {
    Handler internal h;

    function setUp() public {
        h = new Handler();
        h.setUp();
        targetContract(address(h));
        bytes4[] memory selectors = new bytes4[](15);
        selectors[0] = Handler.create.selector;
        selectors[1] = Handler.submit.selector;
        selectors[2] = Handler.vote.selector;
        selectors[3] = Handler.partialVote.selector;
        selectors[4] = Handler.warp.selector;
        selectors[5] = Handler.finalize.selector;
        selectors[6] = Handler.release.selector;
        selectors[7] = Handler.veto.selector;
        selectors[8] = Handler.accept.selector;
        selectors[9] = Handler.freeze.selector;
        selectors[10] = Handler.dispute.selector;
        selectors[11] = Handler.rule.selector;
        selectors[12] = Handler.timeout.selector;
        selectors[13] = Handler.reclaim.selector;
        selectors[14] = Handler.submit.selector;
        targetSelector(FuzzSelector({addr: address(h), selectors: selectors}));
    }

    /// The escrow holds exactly amount + fee for every milestone that has not paid out or refunded.
    function invariant_EscrowHoldsExactlyWhatIsOwed() public view {
        PayCheckEscrow esc = h.escrow();
        uint256 owed;
        for (uint256 i; i < h.count(); ++i) {
            PayCheckEscrow.Milestone memory ms = esc.getMilestone(h.agreementIds(i), 0);
            if (ms.state != PayCheckEscrow.State.Paid && ms.state != PayCheckEscrow.State.Refunded) {
                owed += uint256(ms.amount) + ms.fee;
            }
        }
        assertEq(h.token().balanceOf(address(esc)), owed);
    }

    /// The registry can always pay back every bond it records.
    function invariant_RegistryIsSolvent() public view {
        VerifierRegistry reg = h.registry();
        uint256 owed;
        for (uint32 vid = 1; vid <= reg.verifierCount(); ++vid) {
            VerifierRegistry.Verifier memory v = reg.getVerifier(vid);
            owed += uint256(v.free) + v.locked + v.unbonding;
        }
        assertGe(h.token().balanceOf(address(reg)), owed);
    }

    /// Every open lock in the registry matches exactly one committed, unsettled vote, and locked amounts
    /// match the votes' locks. A double settlement or a leaked lock breaks this.
    function invariant_LocksMatchOpenVotes() public view {
        PayCheckEscrow esc = h.escrow();
        VerifierRegistry reg = h.registry();
        uint256 openVotes;
        uint256 openLockAmount;
        for (uint256 i; i < h.count(); ++i) {
            bytes32 id = h.agreementIds(i);
            uint256 attempts = esc.getMilestone(id, 0).attempt;
            for (uint256 at = 1; at <= attempts; ++at) {
                for (uint256 slot; slot < 3; ++slot) {
                    PayCheckEscrow.Vote memory v = esc.getVote(id, 0, at, slot);
                    if (v.committed && !v.settled) {
                        ++openVotes;
                        openLockAmount += v.lock;
                    }
                }
            }
        }
        uint256 lockCount;
        uint256 locked;
        for (uint32 vid = 1; vid <= reg.verifierCount(); ++vid) {
            VerifierRegistry.Verifier memory v = reg.getVerifier(vid);
            lockCount += v.lockCount;
            locked += v.locked;
        }
        assertEq(lockCount, openVotes, "lock count");
        assertEq(locked, openLockAmount, "locked amount");
    }
}
