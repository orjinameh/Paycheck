// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Base} from "../Base.t.sol";
import {PayCheckEscrow} from "../../src/PayCheckEscrow.sol";
import {VerifierRegistry} from "../../src/VerifierRegistry.sol";

contract LifecycleTest is Base {
    PayCheckEscrow.Verdict internal PASS = PayCheckEscrow.Verdict.Pass;
    PayCheckEscrow.Verdict internal FAIL = PayCheckEscrow.Verdict.Fail;
    PayCheckEscrow.Verdict internal ESCALATE = PayCheckEscrow.Verdict.Escalate;

    uint256 internal constant FEE = ONE / 100; // 10_000
    uint256 internal constant OP_CUT = FEE / 5; // 2_000
    uint256 internal constant POOL = FEE - OP_CUT; // 8_000
    uint256 internal constant LOCK = ONE / 10; // 100_000

    // ───────────────────────── creation ─────────────────────────

    function test_CreateViaRelay_LocksFundsAndStoresTerms() public {
        uint256 before = usd.balanceOf(client);
        bytes32 id = _createOne(ONE);

        assertEq(usd.balanceOf(address(esc)), ONE + FEE, "escrow holds amount + fee");
        assertEq(usd.balanceOf(client), before - ONE - FEE, "client paid");
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Open));
        assertEq(esc.agreementCount(), 1);

        PayCheckEscrow.Agreement memory a = esc.getAgreement(id);
        assertEq(a.client, client);
        assertEq(a.developer, dev);
        assertEq(a.payee, payee);
        assertEq(a.arbiter, arbiter);
        assertEq(a.specHash, SPEC);
        assertEq(a.verifierCount, 3);
        assertEq(a.milestoneCount, 1);
        assertEq(a.verifierIds[0], runner);
        assertEq(a.verifierIds[2], reviewerB);
    }

    function test_CreateDirect_ClientSendsTransaction() public {
        PayCheckEscrow.Terms memory t = _terms(_one(ONE));
        bytes memory sig = _devSig(t);
        PayCheckEscrow.FundAuth memory none;
        vm.startPrank(client);
        usd.approve(address(esc), ONE + FEE);
        bytes32 id = esc.createAgreement(t, sig, none);
        vm.stopPrank();
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Open));
        assertEq(usd.balanceOf(address(esc)), ONE + FEE);
    }

    function test_CreateDirect_RevertsIfSenderIsNotClient() public {
        PayCheckEscrow.Terms memory t = _terms(_one(ONE));
        bytes memory sig = _devSig(t);
        PayCheckEscrow.FundAuth memory none;
        vm.prank(relayer);
        vm.expectRevert(PayCheckEscrow.NotClient.selector);
        esc.createAgreement(t, sig, none);
    }

    function test_Create_RevertsWithoutDeveloperSignature() public {
        PayCheckEscrow.Terms memory t = _terms(_one(ONE));
        bytes32 id = esc.hashTerms(t);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(clientPk, id); // wrong signer
        PayCheckEscrow.FundAuth memory auth = _fundAuth(t, id);
        vm.expectRevert(PayCheckEscrow.BadSignature.selector);
        esc.createAgreement(t, abi.encodePacked(r, s, v), auth);
    }

    function test_Create_RevertsForUnapprovedArbiter() public {
        PayCheckEscrow.Terms memory t = _terms(_one(ONE));
        t.arbiter = makeAddr("stranger");
        bytes32 id = esc.hashTerms(t);
        PayCheckEscrow.FundAuth memory auth = _fundAuth(t, id);
        bytes memory sig = _devSig(t);
        vm.expectRevert(PayCheckEscrow.ArbiterNotApproved.selector);
        esc.createAgreement(t, sig, auth);
    }

    function test_Create_RevertsWhenTwoReviewersShareAFamily() public {
        uint32 twin = _registerVerifier(makeAddr("twinKey"), VerifierRegistry.Kind.Reviewer, "anthropic", BOND);
        PayCheckEscrow.Terms memory t = _terms(_one(ONE));
        t.verifierIds[2] = twin; // reviewerA is also "anthropic"
        bytes32 id = esc.hashTerms(t);
        PayCheckEscrow.FundAuth memory auth = _fundAuth(t, id);
        bytes memory sig = _devSig(t);
        vm.expectRevert(abi.encodeWithSelector(PayCheckEscrow.SameFamily.selector, twin));
        esc.createAgreement(t, sig, auth);
    }

    function test_Create_RevertsWhenAVerifierBelongsToAParty() public {
        uint32 conflicted = _registerVerifier(dev, VerifierRegistry.Kind.Reviewer, "mistral", BOND);
        PayCheckEscrow.Terms memory t = _terms(_one(ONE));
        t.verifierIds[2] = conflicted;
        bytes32 id = esc.hashTerms(t);
        PayCheckEscrow.FundAuth memory auth = _fundAuth(t, id);
        bytes memory sig = _devSig(t);
        vm.expectRevert(abi.encodeWithSelector(PayCheckEscrow.ConflictedVerifier.selector, conflicted));
        esc.createAgreement(t, sig, auth);
    }

    function test_Create_RevertsWithoutABondedReviewer() public {
        PayCheckEscrow.Terms memory t = _terms(_one(ONE));
        uint32[] memory onlyRunner = new uint32[](1);
        onlyRunner[0] = runner;
        t.verifierIds = onlyRunner;
        bytes32 id = esc.hashTerms(t);
        PayCheckEscrow.FundAuth memory auth = _fundAuth(t, id);
        bytes memory sig = _devSig(t);
        vm.expectRevert(PayCheckEscrow.BadPanel.selector);
        esc.createAgreement(t, sig, auth);
    }

    function test_Create_RevertsOnReplay() public {
        PayCheckEscrow.Terms memory t = _terms(_one(ONE));
        bytes32 id = _create(t);
        PayCheckEscrow.FundAuth memory auth = _fundAuth(t, id);
        bytes memory sig = _devSig(t);
        vm.expectRevert(PayCheckEscrow.AgreementExists.selector);
        esc.createAgreement(t, sig, auth);
    }

    function test_Create_RevertsWhenPaused() public {
        esc.setPaused(true);
        PayCheckEscrow.Terms memory t = _terms(_one(ONE));
        bytes32 id = esc.hashTerms(t);
        PayCheckEscrow.FundAuth memory auth = _fundAuth(t, id);
        bytes memory sig = _devSig(t);
        vm.expectRevert(PayCheckEscrow.NewAgreementsPaused.selector);
        esc.createAgreement(t, sig, auth);
    }

    function test_Create_RevertsAboveTestnetCap() public {
        uint256[] memory amounts = new uint256[](2);
        amounts[0] = 60e6;
        amounts[1] = 60e6;
        PayCheckEscrow.Terms memory t = _terms(amounts);
        bytes32 id = esc.hashTerms(t);
        PayCheckEscrow.FundAuth memory auth = _fundAuth(t, id);
        bytes memory sig = _devSig(t);
        vm.expectRevert(PayCheckEscrow.TotalTooLarge.selector);
        esc.createAgreement(t, sig, auth);
    }

    // ───────────────────────── happy path ─────────────────────────

    function test_UnanimousPass_WaitsOutVeto_ThenAnyoneReleases() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Submitted));

        _voteAll(id, 0, PASS);
        PayCheckEscrow.Milestone memory ms = esc.getMilestone(id, 0);
        assertEq(uint8(ms.state), uint8(PayCheckEscrow.State.Passed));
        assertEq(ms.vetoUntil, block.timestamp + VETO_BASE + 864, "veto grows with the amount");
        assertEq(_locked(reviewerA), LOCK, "reviewer A locked 10%");
        assertEq(_lockCount(runner), 1, "runner verdict open");

        vm.expectRevert(abi.encodeWithSelector(PayCheckEscrow.VetoWindowOpen.selector, ms.vetoUntil));
        esc.release(id, 0);

        vm.warp(ms.vetoUntil + 1);
        vm.prank(makeAddr("anyone"));
        esc.release(id, 0);

        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Paid));
        assertEq(usd.balanceOf(payee), ONE, "payee paid");
        uint256 share = POOL / 3;
        assertEq(usd.balanceOf(treasury), OP_CUT + (POOL - share * 3), "operator cut plus dust");
        assertEq(_free(reviewerA), BOND + share, "fee added to bond");
        assertEq(_free(runner), share, "runner earns too");
        assertEq(usd.balanceOf(address(esc)), 0, "escrow empty");
        _assertNoOpenLocks();
        _assertRegistrySolvent();
        (uint64 paid,, uint128 paidValue) = esc.developerRecord(dev);
        assertEq(paid, 1);
        assertEq(paidValue, ONE);
    }

    // ───────────────────────── disagreement and the arbiter ─────────────────────────

    function test_VetoThenRefund_SlashesWrongPassesToClient() public {
        bytes32 id = _createOne(ONE);
        uint256 clientStart = usd.balanceOf(client);
        _submit(id, 0, COMMIT_1);
        _voteAll(id, 0, PASS);

        vm.prank(client);
        esc.veto(id, 0);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Review));

        vm.prank(arbiter);
        esc.rule(id, 0, PayCheckEscrow.Ruling.Refund);

        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Refunded));
        // amount back, the 80% pool back (no Fail voters to share it), plus both reviewers' locks
        assertEq(usd.balanceOf(client), clientStart + ONE + POOL + 2 * LOCK);
        assertEq(usd.balanceOf(treasury), OP_CUT);
        assertEq(_free(reviewerA), BOND - LOCK);
        assertEq(reg.getVerifier(reviewerA).overturned, 1);
        assertEq(reg.getVerifier(runner).overturned, 1, "runner overturned, nothing to slash");
        _assertNoOpenLocks();
        _assertRegistrySolvent();
    }

    function test_FailDisputedThenPaid_SlashesWrongFailToPayee() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        _vote(id, 0, PASS, FAIL, PASS);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Failed));

        vm.prank(dev);
        esc.dispute(id, 0);
        vm.prank(dev);
        vm.expectRevert(abi.encodeWithSelector(PayCheckEscrow.BadState.selector, PayCheckEscrow.State.Review));
        esc.dispute(id, 0);

        vm.prank(arbiter);
        esc.rule(id, 0, PayCheckEscrow.Ruling.Pay);

        assertEq(usd.balanceOf(payee), ONE + LOCK, "payment plus reviewer A's lock");
        assertEq(_free(reviewerA), BOND - LOCK);
        assertEq(_free(reviewerB), BOND + POOL / 2, "matching verdicts share the pool");
        assertEq(_free(runner), POOL / 2);
        _assertNoOpenLocks();
        _assertRegistrySolvent();
    }

    function test_ArbiterReopen_LetsDeveloperFixAndResubmit() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        _vote(id, 0, PASS, ESCALATE, PASS);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Review));

        vm.prank(arbiter);
        esc.rule(id, 0, PayCheckEscrow.Ruling.Reopen);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Failed));
        assertEq(_free(reviewerB), BOND - LOCK, "wrong pass slashed on reopen");
        assertEq(_free(reviewerA), BOND, "escalate is never slashed");

        _submit(id, 0, COMMIT_2);
        assertEq(esc.getMilestone(id, 0).attempt, 2);
        _voteAll(id, 0, PASS);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Passed));
    }

    function test_Escalate_ArbiterSilent_TimeoutReopens() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        _vote(id, 0, PASS, ESCALATE, PASS);
        uint64 reviewUntil = esc.getMilestone(id, 0).reviewUntil;

        vm.expectRevert(abi.encodeWithSelector(PayCheckEscrow.ReviewWindowOpen.selector, reviewUntil));
        esc.settleTimeout(id, 0);

        vm.warp(uint256(reviewUntil) + 1);
        vm.prank(arbiter);
        vm.expectRevert(PayCheckEscrow.ReviewWindowClosed.selector);
        esc.rule(id, 0, PayCheckEscrow.Ruling.Pay);

        esc.settleTimeout(id, 0);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Failed));
        assertEq(_free(reviewerB), BOND, "timeouts never slash");
        _assertNoOpenLocks();
    }

    function test_VetoedPass_ArbiterSilent_TimeoutPays() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        _voteAll(id, 0, PASS);
        vm.prank(client);
        esc.veto(id, 0);
        vm.warp(uint256(esc.getMilestone(id, 0).reviewUntil) + 1);
        esc.settleTimeout(id, 0);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Paid));
        assertEq(usd.balanceOf(payee), ONE);
        _assertNoOpenLocks();
    }

    function test_ArbiterRemovedFromAllowlist_CannotRule() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        _voteAll(id, 0, PASS);
        vm.prank(client);
        esc.veto(id, 0);
        esc.setArbiter(arbiter, false);
        vm.prank(arbiter);
        vm.expectRevert(PayCheckEscrow.ArbiterNotApproved.selector);
        esc.rule(id, 0, PayCheckEscrow.Ruling.Refund);
    }

    function test_VetoAfterWindow_Reverts() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        _voteAll(id, 0, PASS);
        vm.warp(uint256(esc.getMilestone(id, 0).vetoUntil) + 1);
        vm.prank(client);
        vm.expectRevert(PayCheckEscrow.VetoWindowClosed.selector);
        esc.veto(id, 0);
    }

    // ───────────────────────── sealing ─────────────────────────

    function test_RevealBeforeEveryoneCommits_Reverts() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        _commit(id, 0, runnerKey, PASS);
        _commit(id, 0, reviewerAKey, PASS);
        bytes32 salt = _salt(runnerKey, id, 0);
        bytes32 evidence = _evidence(runnerKey);
        vm.prank(runnerKey);
        vm.expectRevert(PayCheckEscrow.RevealTooEarly.selector);
        esc.revealVerdict(id, 0, PASS, evidence, salt);
    }

    function test_AbsentVerifier_SendsMilestoneToReview() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        _commit(id, 0, runnerKey, PASS);
        _commit(id, 0, reviewerAKey, PASS);
        vm.warp(uint256(esc.getMilestone(id, 0).commitDeadline) + 1);

        bytes32 b = keccak256("late");
        vm.prank(reviewerBKey);
        vm.expectRevert(PayCheckEscrow.CommitClosed.selector);
        esc.commitVerdict(id, 0, 1, b);

        _reveal(id, 0, runnerKey, PASS);
        _reveal(id, 0, reviewerAKey, PASS); // last outstanding reveal tallies
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Review), "unanimity needs everyone");
    }

    function test_NobodyVotes_FinalizeSendsToReview() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        PayCheckEscrow.Milestone memory ms = esc.getMilestone(id, 0);
        vm.expectRevert(abi.encodeWithSelector(PayCheckEscrow.TooEarly.selector, uint256(ms.revealDeadline)));
        esc.finalizeAttempt(id, 0);
        vm.warp(uint256(ms.commitDeadline) + 1);
        esc.finalizeAttempt(id, 0);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Review));
    }

    function test_WrongReveal_RevertsWithSealMismatch() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        _commit(id, 0, runnerKey, PASS);
        _commit(id, 0, reviewerAKey, PASS);
        _commit(id, 0, reviewerBKey, PASS);
        bytes32 salt = _salt(runnerKey, id, 0);
        bytes32 evidence = _evidence(runnerKey);
        vm.prank(runnerKey);
        vm.expectRevert(PayCheckEscrow.SealMismatch.selector);
        esc.revealVerdict(id, 0, FAIL, evidence, salt);
    }

    function test_MissedReveal_PaysHalfTheLockToPayee() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        _commit(id, 0, runnerKey, PASS);
        _commit(id, 0, reviewerAKey, PASS);
        _commit(id, 0, reviewerBKey, PASS);
        _reveal(id, 0, runnerKey, PASS);
        _reveal(id, 0, reviewerAKey, PASS);
        vm.warp(uint256(esc.getMilestone(id, 0).revealDeadline) + 1);
        esc.finalizeAttempt(id, 0);

        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Review));
        assertEq(usd.balanceOf(payee), LOCK / 2);
        assertEq(_free(reviewerB), BOND - LOCK / 2);
        assertEq(reg.getVerifier(reviewerB).missedReveals, 1);

        vm.prank(arbiter);
        esc.rule(id, 0, PayCheckEscrow.Ruling.Pay);
        assertEq(usd.balanceOf(payee), ONE + LOCK / 2);
        _assertNoOpenLocks();
        _assertRegistrySolvent();
    }

    function test_OutsiderAndRevokedVerifiersCannotVote() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);

        vm.prank(reviewerCKey);
        vm.expectRevert(PayCheckEscrow.NotPanelVerifier.selector);
        esc.commitVerdict(id, 0, 1, keccak256("x"));

        vm.prank(makeAddr("nobody"));
        vm.expectRevert(PayCheckEscrow.NotVerifier.selector);
        esc.commitVerdict(id, 0, 1, keccak256("x"));

        reg.setRevoked(reviewerA, true);
        vm.prank(reviewerAKey);
        vm.expectRevert(PayCheckEscrow.RevokedVerifier.selector);
        esc.commitVerdict(id, 0, 1, keccak256("x"));
    }

    // ───────────────────────── fix loop ─────────────────────────

    function test_Resubmit_FreesLocks_AndCapsAttempts() public {
        bytes32 id = _createOne(ONE);
        for (uint256 i = 1; i <= 5; ++i) {
            _submit(id, 0, bytes20(keccak256(abi.encode(i))));
            _voteAll(id, 0, FAIL);
            assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Failed));
            assertEq(_lockCount(reviewerA), 1, "only the latest attempt holds a lock");
        }
        bytes32 digest = esc.submissionDigest(id, 0, 6, COMMIT_1, DELIVERY);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(devPk, digest);
        vm.expectRevert(PayCheckEscrow.TooManyAttempts.selector);
        esc.submitWork(id, 0, COMMIT_1, DELIVERY, abi.encodePacked(r, s, v));
    }

    function test_Submit_RevertsWithForgedSignature() public {
        bytes32 id = _createOne(ONE);
        bytes32 digest = esc.submissionDigest(id, 0, 1, COMMIT_1, DELIVERY);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(clientPk, digest);
        vm.expectRevert(PayCheckEscrow.BadSignature.selector);
        esc.submitWork(id, 0, COMMIT_1, DELIVERY, abi.encodePacked(r, s, v));
    }

    // ───────────────────────── client controls ─────────────────────────

    function test_FreezeAI_RoutesEverythingToTheArbiter() public {
        uint256[] memory amounts = new uint256[](2);
        amounts[0] = ONE;
        amounts[1] = ONE;
        bytes32 id = _create(_terms(amounts));
        _submit(id, 0, COMMIT_1);

        vm.prank(client);
        esc.freezeAI(id);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Review), "in-flight attempt to arbiter");

        vm.prank(runnerKey);
        vm.expectRevert(abi.encodeWithSelector(PayCheckEscrow.BadState.selector, PayCheckEscrow.State.Review));
        esc.commitVerdict(id, 0, 1, keccak256("x"));

        _submit(id, 1, COMMIT_1);
        assertEq(uint8(_state(id, 1)), uint8(PayCheckEscrow.State.Review), "new work skips the AI");

        vm.prank(arbiter);
        esc.rule(id, 1, PayCheckEscrow.Ruling.Pay);
        assertEq(usd.balanceOf(payee), ONE);
    }

    function test_Accept_PaysAFailedMilestone_WithoutSlashing() public {
        bytes32 id = _createOne(ONE);
        uint256 clientStart = usd.balanceOf(client);
        _submit(id, 0, COMMIT_1);
        _voteAll(id, 0, FAIL);
        vm.prank(client);
        esc.accept(id, 0);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Paid));
        assertEq(usd.balanceOf(payee), ONE);
        assertEq(_free(reviewerA), BOND, "client acceptance never slashes");
        assertEq(usd.balanceOf(client), clientStart + POOL, "no Pass verdicts, pool back to client");
        _assertNoOpenLocks();
    }

    function test_Reclaim_OpenPastDeadline_RefundsEverything() public {
        uint256 start = usd.balanceOf(client);
        bytes32 id = _createOne(ONE);
        vm.expectRevert(PayCheckEscrow.DeadlineNotPassed.selector);
        esc.reclaim(id, 0);
        vm.warp(uint256(esc.getMilestone(id, 0).deadline) + 1);
        esc.reclaim(id, 0);
        assertEq(usd.balanceOf(client), start, "amount and fee back");
        (, uint64 refunded,) = esc.developerRecord(dev);
        assertEq(refunded, 1);
    }

    function test_Reclaim_FailedPastDeadlineAndDisputeWindow() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        _voteAll(id, 0, FAIL);
        uint256 deadline = esc.getMilestone(id, 0).deadline;
        vm.expectRevert(abi.encodeWithSelector(PayCheckEscrow.TooEarly.selector, deadline));
        esc.reclaim(id, 0);
        vm.warp(deadline + 1);
        esc.reclaim(id, 0);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Refunded));
        assertEq(_free(reviewerA), BOND + POOL / 3, "Fail voters share the pool");
        _assertNoOpenLocks();
        _assertRegistrySolvent();
    }

    // ───────────────────────── ERC-8004 payee binding ─────────────────────────

    function test_AgentWalletMoves_PaymentHeldForArbiter() public {
        vm.prank(dev);
        uint256 agentId = ids.register("ipfs://dev-agent");
        PayCheckEscrow.Terms memory t = _terms(_one(ONE));
        t.devAgentId = agentId;
        t.payee = dev; // the agent wallet starts as its owner
        bytes32 id = _create(t);
        _submit(id, 0, COMMIT_1);
        _voteAll(id, 0, PASS);

        uint256 newPk = 0xBEEF;
        address newWallet = vm.addr(newPk);
        uint256 deadline = block.timestamp + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(newPk, ids.walletDigest(agentId, newWallet, deadline));
        vm.prank(dev);
        ids.setAgentWallet(agentId, newWallet, deadline, abi.encodePacked(r, s, v));

        vm.warp(uint256(esc.getMilestone(id, 0).vetoUntil) + 1);
        uint256 devBefore = usd.balanceOf(dev);
        vm.expectEmit(true, true, false, true, address(esc));
        emit PayCheckEscrow.PayeeHold(id, 0, dev, newWallet);
        esc.release(id, 0);
        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Review));
        assertEq(usd.balanceOf(dev), devBefore, "nothing paid while held");

        vm.prank(arbiter);
        esc.rule(id, 0, PayCheckEscrow.Ruling.Pay);
        assertEq(usd.balanceOf(dev), devBefore + ONE, "arbiter pays the signed payee");
    }

    function test_Create_RevertsWhenPayeeIsNotTheAgentWallet() public {
        vm.prank(dev);
        uint256 agentId = ids.register("ipfs://dev-agent");
        PayCheckEscrow.Terms memory t = _terms(_one(ONE));
        t.devAgentId = agentId; // payee stays the generic payee address
        bytes32 id = esc.hashTerms(t);
        PayCheckEscrow.FundAuth memory auth = _fundAuth(t, id);
        bytes memory sig = _devSig(t);
        vm.expectRevert(PayCheckEscrow.PayeeNotAgentWallet.selector);
        esc.createAgreement(t, sig, auth);
    }

    // ───────────────────────── secret shoppers ─────────────────────────

    function test_SecretShopper_BurnsTheReviewerThatPassedPlantedBadWork() public {
        bytes32 shopperSalt = keccak256("shopper-1");
        PayCheckEscrow.Terms memory t = _terms(_one(ONE));
        t.auditCommitment = esc.auditCommitmentOf(client, false, shopperSalt);
        bytes32 id = _create(t);
        _submit(id, 0, COMMIT_1);
        _vote(id, 0, FAIL, FAIL, PASS); // reviewer B misses the planted bug

        vm.prank(client);
        vm.expectRevert(PayCheckEscrow.NotAuditor.selector);
        esc.revealAudit(id, 0, false, shopperSalt);

        vm.prank(auditor);
        vm.expectRevert(PayCheckEscrow.BadAuditProof.selector);
        esc.revealAudit(id, 0, true, shopperSalt);

        uint256 burnBefore = usd.balanceOf(esc.BURN());
        vm.prank(auditor);
        esc.revealAudit(id, 0, false, shopperSalt);

        assertEq(uint8(_state(id, 0)), uint8(PayCheckEscrow.State.Refunded));
        assertEq(usd.balanceOf(esc.BURN()) - burnBefore, LOCK, "wrong reviewer's lock burned");
        assertEq(reg.getVerifier(reviewerB).shopperFails, 1);
        assertEq(_free(reviewerB), BOND - LOCK);
        assertEq(_free(reviewerA), BOND + POOL / 2, "right reviewers share the fee");
        _assertNoOpenLocks();
        _assertRegistrySolvent();
    }

    // ───────────────────────── bonds ─────────────────────────

    function test_Unbond_WaitsForOpenVerdicts() public {
        bytes32 id = _createOne(ONE);
        _submit(id, 0, COMMIT_1);
        _voteAll(id, 0, PASS);

        reg.requestUnbond(reviewerA, 1e6);
        vm.warp(block.timestamp + 1 days + 1); // also past the veto window
        vm.expectRevert(VerifierRegistry.BondLocked.selector);
        reg.withdraw(reviewerA, address(this));

        esc.release(id, 0);
        uint256 before = usd.balanceOf(address(this));
        reg.withdraw(reviewerA, address(this));
        assertEq(usd.balanceOf(address(this)) - before, 1e6);
    }

    function test_OnlyEscrowMovesLocks() public {
        vm.expectRevert(VerifierRegistry.NotEscrow.selector);
        reg.settleLock(reviewerA, 0, 0, address(0), VerifierRegistry.SettleReason.Released);
        vm.expectRevert(VerifierRegistry.NotEscrow.selector);
        reg.lock(reviewerA, 1);
    }
}
