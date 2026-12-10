// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Base} from "../Base.t.sol";
import {PayCheckEscrow} from "../../src/PayCheckEscrow.sol";

contract FuzzTest is Base {
    /// @dev Every path out of a milestone pays out exactly amount + fee, and verifier bonds only move
    ///      through slashes that land with the client, the payee or the burn address.
    function testFuzz_EveryOutcomeConservesMoney(uint256 amount, uint8 v1, uint8 v2, uint8 v3, uint8 ending)
        public
    {
        amount = bound(amount, esc.MIN_AMOUNT(), 50e6);
        bytes32 id = _createOne(amount);
        uint256 fee = amount / 100;
        uint256 outsideBefore = usd.balanceOf(client) + usd.balanceOf(payee) + usd.balanceOf(treasury)
            + usd.balanceOf(esc.BURN()) + usd.balanceOf(address(reg));

        _submit(id, 0, COMMIT_1);
        _vote(id, 0, _verdict(v1), _verdict(v2), _verdict(v3));
        _settle(id, ending);

        PayCheckEscrow.State s = _state(id, 0);
        assertTrue(
            s == PayCheckEscrow.State.Paid || s == PayCheckEscrow.State.Refunded
                || s == PayCheckEscrow.State.Failed,
            "settled or reopened"
        );
        if (s != PayCheckEscrow.State.Failed) {
            assertEq(usd.balanceOf(address(esc)), 0, "escrow drained exactly");
            uint256 outsideAfter = usd.balanceOf(client) + usd.balanceOf(payee) + usd.balanceOf(treasury)
                + usd.balanceOf(esc.BURN()) + usd.balanceOf(address(reg));
            assertEq(outsideAfter, outsideBefore + amount + fee, "amount + fee all accounted for");
            _assertNoOpenLocks();
        } else {
            assertEq(usd.balanceOf(address(esc)), amount + fee, "reopened milestone still funded");
        }
        _assertRegistrySolvent();
    }

    function testFuzz_VetoWindowIsBounded(uint256 amount, uint64 vetoBase) public view {
        amount = bound(amount, 0, 1e12);
        vetoBase = uint64(bound(vetoBase, esc.MIN_WINDOW(), esc.MAX_WINDOW()));
        uint64 d = esc.vetoDuration(amount, vetoBase);
        assertGe(d, vetoBase);
        assertLe(d, esc.MAX_WINDOW());
    }

    function _verdict(uint8 x) internal pure returns (PayCheckEscrow.Verdict) {
        return PayCheckEscrow.Verdict(1 + (x % 3)); // Pass, Fail or Escalate
    }

    /// @dev Drive the milestone to an end state through whichever exits its state allows.
    function _settle(bytes32 id, uint8 ending) internal {
        PayCheckEscrow.State s = _state(id, 0);
        if (s == PayCheckEscrow.State.Passed) {
            if (ending % 2 == 0) {
                vm.warp(uint256(esc.getMilestone(id, 0).vetoUntil) + 1);
                esc.release(id, 0);
                return;
            }
            vm.prank(client);
            esc.veto(id, 0);
            s = PayCheckEscrow.State.Review;
        }
        if (s == PayCheckEscrow.State.Failed) {
            if (ending % 3 == 0) {
                vm.prank(client);
                esc.accept(id, 0);
                return;
            }
            if (ending % 3 == 1) {
                vm.warp(uint256(esc.getMilestone(id, 0).deadline) + 1);
                esc.reclaim(id, 0);
                return;
            }
            vm.prank(dev);
            esc.dispute(id, 0);
            s = PayCheckEscrow.State.Review;
        }
        if (s == PayCheckEscrow.State.Review) {
            uint8 r = ending % 4;
            if (r == 3) {
                vm.warp(uint256(esc.getMilestone(id, 0).reviewUntil) + 1);
                esc.settleTimeout(id, 0);
                return;
            }
            vm.prank(arbiter);
            esc.rule(id, 0, PayCheckEscrow.Ruling(1 + r)); // Pay, Refund or Reopen
        }
    }
}
