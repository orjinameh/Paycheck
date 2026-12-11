# On-chain proof

Generated from the escrow's own event log by `node scripts/proof.mjs`. Every row links to its transaction on the Aevum testnet explorer. Nothing here is typed by hand.

Generated at block 5387389 on 2026-12-11T07:47:52.355Z.

## Deployed contracts (Aevum testnet, chain 44005)

| Contract | Address |
| --- | --- |
| PayCheckEscrow | [`0xe913c303446050a1c4a5730db5f34d7fdf34ebfb`](https://explorer-test.qday.info/address/0xe913c303446050a1c4a5730db5f34d7fdf34ebfb) |
| VerifierRegistry | [`0x64093593c16aebbcbf195208ca1c3478dd8e091f`](https://explorer-test.qday.info/address/0x64093593c16aebbcbf195208ca1c3478dd8e091f) |
| AgentIdentityRegistry (ERC-8004 style) | [`0xf8d0c17410e56d13036087b968819afa3de4b748`](https://explorer-test.qday.info/address/0xf8d0c17410e56d13036087b968819afa3de4b748) |
| tUSD8 (EIP-3009) | [`0x456569838f1d43009A91ebA4263147Afd7233483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483) |

Deployed at block 5372870. Source: `4b62175628520fccc621e73a85dc9a777e2f50af`.

## Totals

- Jobs on this deployment: **8**
- Milestones funded: **8**
- Submissions: **8**
- Verdicts sealed: **26**, revealed: **26**
- Payouts: **4**, refunds: **3**, arbiter rulings: **3**

## What was run live and what the tests cover

Everything in the Jobs section below ran on the Aevum testnet. The behaviours in the second table depend on days-long clocks or on a party acting, so they are exercised by the Foundry test suite in `contracts/test` and have not been repeated live.

| Behaviour | How it is shown |
| --- | --- |
| Funding, submission, sealed and revealed verdicts | Live, see Jobs |
| A split panel cannot pay and goes to the arbiter | Live, see Jobs |
| Arbiter pays after an escalation | Live, see Jobs |
| Unanimous pass waits out the veto window, then anyone releases | Live, see Jobs; also `test_UnanimousPass_WaitsOutVeto_ThenAnyoneReleases` |
| Client veto, then refund, slashes the wrong pass to the client | Test: `test_VetoThenRefund_SlashesWrongPassesToClient` |
| A veto after the window is rejected; the window is bounded | Tests: `test_VetoAfterWindow_Reverts`, `testFuzz_VetoWindowIsBounded` |
| Arbiter silent for 72 hours: a vetoed pass pays, an escalation reopens | Tests: `test_VetoedPass_ArbiterSilent_TimeoutPays`, `test_Escalate_ArbiterSilent_TimeoutReopens` |
| Failed milestone disputed, then paid, slashes the wrong fail to the payee | Test: `test_FailDisputedThenPaid_SlashesWrongFailToPayee` |
| Client accepts a failed milestone early, nobody is slashed | Test: `test_Accept_PaysAFailedMilestone_WithoutSlashing` |
| Refund after a missed deadline, with the fee returned | Tests: `test_Reclaim_OpenPastDeadline_RefundsEverything`, `test_Reclaim_FailedPastDeadlineAndDisputeWindow` |
| Client freezes AI verdicts: everything goes to the arbiter | Test: `test_FreezeAI_RoutesEverythingToTheArbiter` |
| Secret-shopper audit burns a reviewer that passed planted bad work | Test: `test_SecretShopper_BurnsTheReviewerThatPassedPlantedBadWork` |
| Two reviewers from the same model family are rejected | Test: `test_Create_RevertsWhenTwoReviewersShareAFamily` |
| An arbiter removed from the allowlist cannot rule | Test: `test_ArbiterRemovedFromAllowlist_CannotRule` |

Run them yourself with `make test-contracts`.

## Jobs

### Job 1: [`0xc178043d…b7e00c`](https://paycheck-swart.vercel.app/j/0xc178043dc23d711fa566ea8c33136d583c6f0248e4e8276e682914765bb7e00c)

| Block | What happened | Transaction |
| --- | --- | --- |
| 5376467 | Funded 0.5 tUSD8 into escrow | [0x7bdb09e4…ef9cd4](https://explorer-test.qday.info/tx/0x7bdb09e4d3daed514c657b0a6ebba9852f6d4f9746c92a000d26c3a926ef9cd4) |
| 5376624 | Attempt 1 submitted, commit db4798c571d579… | [0xd2a7ce88…8c9833](https://explorer-test.qday.info/tx/0xd2a7ce8859843a085531986be4255c01dfd5c560fa2c3447c0164f42e58c9833) |
| 5376634 | Reviewer A (DeepSeek) sealed a verdict, 0.05 tUSD8 of its bond locked behind it | [0xd88be089…fae353](https://explorer-test.qday.info/tx/0xd88be089ff39909980a9a529ae2753fc35ec34cda237ce917d88bdb2defae353) |
| 5376662 | Runner sealed a verdict, 0.0 tUSD8 of its bond locked behind it | [0xdb9d18e6…357dcd](https://explorer-test.qday.info/tx/0xdb9d18e6fdaa28f6616410ef6baf5898c413222c2714d02a837b989227357dcd) |
| 5376665 | Reviewer B (Moonshot) sealed a verdict, 0.05 tUSD8 of its bond locked behind it | [0xc0ad9bca…95642f](https://explorer-test.qday.info/tx/0xc0ad9bca5bc70e8e62cf67f24279d8e3c6339d865f319d8ccdb2f3b8a395642f) |
| 5376668 | Runner revealed: **Escalate** | [0xa16a16a9…e91534](https://explorer-test.qday.info/tx/0xa16a16a9911944349919f16a80a9e18b970692f84f96e02f227fbb9138e91534) |
| 5376668 | Reviewer B (Moonshot) revealed: **Escalate** | [0x801bc84a…942656](https://explorer-test.qday.info/tx/0x801bc84ad570e14029479c681a2545f5e745a0b4870414ad1b210ac444942656) |
| 5376671 | Reviewer A (DeepSeek) revealed: **Fail** | [0x9226d55c…4b4598](https://explorer-test.qday.info/tx/0x9226d55c96442ffe9e7ae6fb1637ba7f21e8bb088b1e7426bec426a6a04b4598) |
| 5376671 | Panel tally for attempt 1: **Review** | [0x9226d55c…4b4598](https://explorer-test.qday.info/tx/0x9226d55c96442ffe9e7ae6fb1637ba7f21e8bb088b1e7426bec426a6a04b4598) |

### Job 2: [`0x36a957a2…7f8fca`](https://paycheck-swart.vercel.app/j/0x36a957a2fc35ce049067eb3cf0aeb34acf10bfff8f97b78f2dda9b1c837f8fca)

| Block | What happened | Transaction |
| --- | --- | --- |
| 5377920 | Funded 0.5 tUSD8 into escrow | [0xbca381dd…b79158](https://explorer-test.qday.info/tx/0xbca381dd569718a0a14a7bdb9d4cadbbd4301f59bc80e5af5f71eae8b2b79158) |
| 5377964 | Attempt 1 submitted, commit 7be8a1375a6575… | [0xcd0e8d79…13b590](https://explorer-test.qday.info/tx/0xcd0e8d79c2707d623d1aafde09897407ff16497e8914bbf9939a4a206a13b590) |
| 5377974 | Reviewer A (DeepSeek) sealed a verdict, 0.05 tUSD8 of its bond locked behind it | [0x6818dd8c…14d349](https://explorer-test.qday.info/tx/0x6818dd8c12fd56d35954bd941f0a095cadc28afdf347918ce2ebf4e4bf14d349) |
| 5377997 | Runner sealed a verdict, 0.0 tUSD8 of its bond locked behind it | [0xc2339d19…04c24b](https://explorer-test.qday.info/tx/0xc2339d19f879b3557689634a238c7eb880ed99ca896e30f7377663323504c24b) |
| 5378007 | Reviewer B (Moonshot) sealed a verdict, 0.05 tUSD8 of its bond locked behind it | [0xae3e0a7b…56cd74](https://explorer-test.qday.info/tx/0xae3e0a7bc8f335d8a2c8c23614851b8776a66cdd04807fe9d7062013a156cd74) |
| 5378014 | Reviewer B (Moonshot) revealed: **Escalate** | [0xeced946f…877d3f](https://explorer-test.qday.info/tx/0xeced946f20c112afc17d088dd5046573fa213bb5527845ef24fea0c15c877d3f) |
| 5378014 | Reviewer A (DeepSeek) revealed: **Fail** | [0xfc35f6bc…e229f2](https://explorer-test.qday.info/tx/0xfc35f6bcbaf1d8140a1a1decdac34e4cd5120393ae4cb4c1fbba0c347be229f2) |
| 5378033 | Runner revealed: **Pass** | [0xe1046e1a…db24c2](https://explorer-test.qday.info/tx/0xe1046e1acc0dbb6afbbaccde49e3f0cf7ec7f45bd4bbde331959173d9cdb24c2) |
| 5378033 | Panel tally for attempt 1: **Review** | [0xe1046e1a…db24c2](https://explorer-test.qday.info/tx/0xe1046e1acc0dbb6afbbaccde49e3f0cf7ec7f45bd4bbde331959173d9cdb24c2) |
| 5378260 | Runner's verdict overturned, 0.0 tUSD8 slashed | [0x9589bb08…21b888](https://explorer-test.qday.info/tx/0x9589bb08ba02fc3b526a82ec4c4f53b5a389a46b41b6796213e5f541c821b888) |
| 5378260 | Arbiter ruled: **Refund** | [0x9589bb08…21b888](https://explorer-test.qday.info/tx/0x9589bb08ba02fc3b526a82ec4c4f53b5a389a46b41b6796213e5f541c821b888) |
| 5378260 | **Refunded 0.5 tUSD8 to the client** | [0x9589bb08…21b888](https://explorer-test.qday.info/tx/0x9589bb08ba02fc3b526a82ec4c4f53b5a389a46b41b6796213e5f541c821b888) |
| 5378260 | Fee settled, 0.001 tUSD8 to the operator and 0.004 tUSD8 shared by 1 matching verifier(s) | [0x9589bb08…21b888](https://explorer-test.qday.info/tx/0x9589bb08ba02fc3b526a82ec4c4f53b5a389a46b41b6796213e5f541c821b888) |

### Job 3: [`0x13776be7…a9bc9e`](https://paycheck-swart.vercel.app/j/0x13776be747accaf03820b33d9b3ccf44989e0929fc4c13cbc0af991b46a9bc9e)

| Block | What happened | Transaction |
| --- | --- | --- |
| 5378394 | Funded 0.5 tUSD8 into escrow | [0xed187f73…e97242](https://explorer-test.qday.info/tx/0xed187f7329ecfdb233121c26b9c229350ecd170205f8d41f649c62dde7e97242) |
| 5378516 | Attempt 1 submitted, commit ea312c70d6b1bf… | [0xb6e97bac…dd6117](https://explorer-test.qday.info/tx/0xb6e97bac05a610d0d7643b35b888331c1e89be17722a5571c74f2a76f6dd6117) |
| 5378527 | Reviewer A (DeepSeek) sealed a verdict, 0.05 tUSD8 of its bond locked behind it | [0x9a6cd41b…b5c263](https://explorer-test.qday.info/tx/0x9a6cd41b1dd72fab3e5a96bc59883d447aadf20ed07405d0aad7240b05b5c263) |
| 5378554 | Runner sealed a verdict, 0.0 tUSD8 of its bond locked behind it | [0xa0807641…56110a](https://explorer-test.qday.info/tx/0xa08076416d97552f1a729bfc55033ebee351ec92ef19daff97240bd18856110a) |
| 5378560 | Reviewer B (Moonshot) sealed a verdict, 0.05 tUSD8 of its bond locked behind it | [0x9bc22887…1137ac](https://explorer-test.qday.info/tx/0x9bc22887a1c5a9d9eb7311a2e7ee310740795d67d62e5e374f592365061137ac) |
| 5378566 | Runner revealed: **Pass** | [0xa758790c…3d4ba9](https://explorer-test.qday.info/tx/0xa758790ca5cfa42a916d9639c44fcc494f7657106c4462ba29328017f53d4ba9) |
| 5378567 | Reviewer B (Moonshot) revealed: **Escalate** | [0x539e5a43…81bfc7](https://explorer-test.qday.info/tx/0x539e5a43547b99306b75be5acbe3d65b29e6a157b26058e23ec4d2402181bfc7) |
| 5378584 | Reviewer A (DeepSeek) revealed: **Pass** | [0x1b44f8d6…001d04](https://explorer-test.qday.info/tx/0x1b44f8d6fdd696cf5c10ee882cd410a9bb03359869c51cc8e8ba762078001d04) |
| 5378584 | Panel tally for attempt 1: **Review** | [0x1b44f8d6…001d04](https://explorer-test.qday.info/tx/0x1b44f8d6fdd696cf5c10ee882cd410a9bb03359869c51cc8e8ba762078001d04) |
| 5378640 | Arbiter ruled: **Pay** | [0x41836bd5…4cdc07](https://explorer-test.qday.info/tx/0x41836bd57951431e0432eb9ea406539a690c62467210ec0c483d5ac5524cdc07) |
| 5378640 | **Paid 0.5 tUSD8 to the developer** | [0x41836bd5…4cdc07](https://explorer-test.qday.info/tx/0x41836bd57951431e0432eb9ea406539a690c62467210ec0c483d5ac5524cdc07) |
| 5378640 | Fee settled, 0.001 tUSD8 to the operator and 0.004 tUSD8 shared by 2 matching verifier(s) | [0x41836bd5…4cdc07](https://explorer-test.qday.info/tx/0x41836bd57951431e0432eb9ea406539a690c62467210ec0c483d5ac5524cdc07) |

### Job 4: [`0x35da6392…8ad074`](https://paycheck-swart.vercel.app/j/0x35da6392809c7654545f09c76e1b5da4440a1cb01fa2089833afb932d18ad074)

| Block | What happened | Transaction |
| --- | --- | --- |
| 5383442 | Funded 0.2 tUSD8 into escrow | [0xd61c2418…816e4e](https://explorer-test.qday.info/tx/0xd61c2418da2facf32295e630af9453670345dbf719b5bce679e8e5d26f816e4e) |
| 5383487 | Attempt 1 submitted, commit ea312c70d6b1bf… | [0x7ad3e1ed…9b3824](https://explorer-test.qday.info/tx/0x7ad3e1eda520753fe27faef443fc261a29e1a1dde66bfc09eaf1ee49ea9b3824) |
| 5383497 | Reviewer A (DeepSeek) sealed a verdict, 0.02 tUSD8 of its bond locked behind it | [0xfd8921f1…3a4efb](https://explorer-test.qday.info/tx/0xfd8921f1a4f0212eec0aa7b6a3cbd5796bcf613ef2e41b8deb8e0d1ce13a4efb) |
| 5383506 | Reviewer B (Moonshot) sealed a verdict, 0.02 tUSD8 of its bond locked behind it | [0x5e2a0e7f…717009](https://explorer-test.qday.info/tx/0x5e2a0e7f317e7b33e8dd812c7c54272c5011635513fb480db9365e3d4b717009) |
| 5383527 | Runner sealed a verdict, 0.0 tUSD8 of its bond locked behind it | [0x37ac51f3…f48dca](https://explorer-test.qday.info/tx/0x37ac51f3f99df80a73ea701678f4f370571ccb332805dd0ebe02096547f48dca) |
| 5383533 | Reviewer A (DeepSeek) revealed: **Pass** | [0x9385075b…b3d935](https://explorer-test.qday.info/tx/0x9385075bf71d4a403478e1062e0f43bbcc1b4a3fcfd72024f5280c412eb3d935) |
| 5383533 | Runner revealed: **Pass** | [0x9f10acc4…a32cae](https://explorer-test.qday.info/tx/0x9f10acc42754a4c298519f0a0686eb67022f49d13bb685ba609bea1ab5a32cae) |
| 5383550 | Reviewer B (Moonshot) revealed: **Pass** | [0x57b1d276…22a440](https://explorer-test.qday.info/tx/0x57b1d276e31958c19f9cf96a91bcaaa0ca3ac65cea2a9b859caa2a294a22a440) |
| 5383550 | Panel tally for attempt 1: **Passed** | [0x57b1d276…22a440](https://explorer-test.qday.info/tx/0x57b1d276e31958c19f9cf96a91bcaaa0ca3ac65cea2a9b859caa2a294a22a440) |
| 5383703 | Client accepted early | [0xb285ae7e…308916](https://explorer-test.qday.info/tx/0xb285ae7e85081ff49494179f962ef8fbb615603932bead81afc8f740bb308916) |
| 5383703 | **Paid 0.2 tUSD8 to the developer** | [0xb285ae7e…308916](https://explorer-test.qday.info/tx/0xb285ae7e85081ff49494179f962ef8fbb615603932bead81afc8f740bb308916) |
| 5383703 | Fee settled, 0.0 tUSD8 to the operator and 0.002 tUSD8 shared by 3 matching verifier(s) | [0xb285ae7e…308916](https://explorer-test.qday.info/tx/0xb285ae7e85081ff49494179f962ef8fbb615603932bead81afc8f740bb308916) |

### Job 5: [`0x71c2271b…e5c65a`](https://paycheck-swart.vercel.app/j/0x71c2271b735dcf2903671b3b453645c4cee57e1e1771ebceb392bbba87e5c65a)

| Block | What happened | Transaction |
| --- | --- | --- |
| 5385545 | Funded 0.05 tUSD8 into escrow | [0x62ce1395…2485c0](https://explorer-test.qday.info/tx/0x62ce1395dad222dc4cac4f965c4f497cad64349945566914a56c2ef5592485c0) |
| 5385575 | Attempt 1 submitted, commit ea312c70d6b1bf… | [0x38ce64ca…6eb393](https://explorer-test.qday.info/tx/0x38ce64ca6388ca973c47c6aaa2e63b09469bf6c9e460666f470ed1bd336eb393) |
| 5385586 | Reviewer A (DeepSeek) sealed a verdict, 0.005 tUSD8 of its bond locked behind it | [0x216cb244…6da3d0](https://explorer-test.qday.info/tx/0x216cb2445228d83aedbe802e1f87b6f9031168bbbd2e309490f82d255f6da3d0) |
| 5385599 | Reviewer B (Moonshot) sealed a verdict, 0.005 tUSD8 of its bond locked behind it | [0xf320b9d3…e83f33](https://explorer-test.qday.info/tx/0xf320b9d31f555dc04989f7236f2a9a155922411d324774a2486f23eedae83f33) |
| 5385610 | Runner sealed a verdict, 0.0 tUSD8 of its bond locked behind it | [0xe1d43157…47f78a](https://explorer-test.qday.info/tx/0xe1d4315751b6c1a1740afd689f35f0192bc4bd60718a719d306fb68c7047f78a) |
| 5385615 | Reviewer A (DeepSeek) revealed: **Pass** | [0x59175bde…7c601d](https://explorer-test.qday.info/tx/0x59175bdee1c8c51d4a9d17872796706d27339f78eb80572885abf431ed7c601d) |
| 5385616 | Reviewer B (Moonshot) revealed: **Pass** | [0xd2a3ac41…2ca1ec](https://explorer-test.qday.info/tx/0xd2a3ac41e8cd6128295d33151c2cbe424e3a7b3a5115ae987f5b199ae72ca1ec) |
| 5385630 | Runner revealed: **Pass** | [0xb486091f…e37399](https://explorer-test.qday.info/tx/0xb486091f18c3c4dcf5e90826d7322b17e3c9b742b8056d292a418adc2fe37399) |
| 5385630 | Panel tally for attempt 1: **Passed** | [0xb486091f…e37399](https://explorer-test.qday.info/tx/0xb486091f18c3c4dcf5e90826d7322b17e3c9b742b8056d292a418adc2fe37399) |
| 5385664 | Client vetoed the pass | [0x39f9c914…d3ebee](https://explorer-test.qday.info/tx/0x39f9c9149e2bb5e91e78db06ae962ba5a1f1e2d8f466d6df6c1f24fd65d3ebee) |
| 5385701 | Runner's verdict overturned, 0.0 tUSD8 slashed | [0x8ccb649d…d261f9](https://explorer-test.qday.info/tx/0x8ccb649d18ff7b5aae0f0cbfc4c0dc79cc1da36cb5cf248bcf35bed97ed261f9) |
| 5385701 | Reviewer A (DeepSeek)'s verdict overturned, 0.005 tUSD8 slashed | [0x8ccb649d…d261f9](https://explorer-test.qday.info/tx/0x8ccb649d18ff7b5aae0f0cbfc4c0dc79cc1da36cb5cf248bcf35bed97ed261f9) |
| 5385701 | Reviewer B (Moonshot)'s verdict overturned, 0.005 tUSD8 slashed | [0x8ccb649d…d261f9](https://explorer-test.qday.info/tx/0x8ccb649d18ff7b5aae0f0cbfc4c0dc79cc1da36cb5cf248bcf35bed97ed261f9) |
| 5385701 | Arbiter ruled: **Refund** | [0x8ccb649d…d261f9](https://explorer-test.qday.info/tx/0x8ccb649d18ff7b5aae0f0cbfc4c0dc79cc1da36cb5cf248bcf35bed97ed261f9) |
| 5385701 | **Refunded 0.05 tUSD8 to the client** | [0x8ccb649d…d261f9](https://explorer-test.qday.info/tx/0x8ccb649d18ff7b5aae0f0cbfc4c0dc79cc1da36cb5cf248bcf35bed97ed261f9) |
| 5385701 | Fee settled, 0.0 tUSD8 to the operator and 0.0 tUSD8 shared by 0 matching verifier(s) | [0x8ccb649d…d261f9](https://explorer-test.qday.info/tx/0x8ccb649d18ff7b5aae0f0cbfc4c0dc79cc1da36cb5cf248bcf35bed97ed261f9) |

### Job 6: [`0x53b9dfd3…042e4f`](https://paycheck-swart.vercel.app/j/0x53b9dfd350d984b167565493ddf321088b236d328d27b5d62ecff5670b042e4f)

| Block | What happened | Transaction |
| --- | --- | --- |
| 5385956 | Funded 0.05 tUSD8 into escrow | [0x9615b654…298d2c](https://explorer-test.qday.info/tx/0x9615b6547a3fe50581882be8ea5f1f8dd964ecef4facb470ff676b3cd2298d2c) |
| 5385979 | Attempt 1 submitted, commit ea312c70d6b1bf… | [0x9c618efa…599d54](https://explorer-test.qday.info/tx/0x9c618efae1635afc5ad9e81d1517ee82e2502ec4593d1277ce610ca153599d54) |
| 5385991 | Reviewer A (DeepSeek) sealed a verdict, 0.005 tUSD8 of its bond locked behind it | [0xacc41b6a…a1da31](https://explorer-test.qday.info/tx/0xacc41b6a09dc021ba9fb2b117e7064992024982eb3e98b1463a83dd462a1da31) |
| 5385997 | Reviewer B (Moonshot) sealed a verdict, 0.005 tUSD8 of its bond locked behind it | [0xd6b0e63a…1dafd9](https://explorer-test.qday.info/tx/0xd6b0e63a245770f59acde4db3cb4c2b4e619dca4ef36f2e00cad6bf14d1dafd9) |
| 5386024 | Runner sealed a verdict, 0.0 tUSD8 of its bond locked behind it | [0x2477c4c8…757342](https://explorer-test.qday.info/tx/0x2477c4c84939d41a8e0e14a72a6e2c398e11281aa59d02e7965a3a509f757342) |
| 5386030 | Runner revealed: **Pass** | [0x604e1901…289f02](https://explorer-test.qday.info/tx/0x604e190153a4b892acecf1e6f5b8c956dc857bbdc7e1480a3c2fae1c4a289f02) |
| 5386031 | Reviewer B (Moonshot) revealed: **Pass** | [0x49ca1755…23e30e](https://explorer-test.qday.info/tx/0x49ca1755e0a528c31cd4f2804bc1f8c59bb6ef2ef7a8d918f6ff7f4b3423e30e) |
| 5386047 | Reviewer A (DeepSeek) revealed: **Pass** | [0xb4fa3729…38bd24](https://explorer-test.qday.info/tx/0xb4fa3729f63f45f58f31588962e3b1a9112d5f0f013eace58569ea5b5f38bd24) |
| 5386047 | Panel tally for attempt 1: **Passed** | [0xb4fa3729…38bd24](https://explorer-test.qday.info/tx/0xb4fa3729f63f45f58f31588962e3b1a9112d5f0f013eace58569ea5b5f38bd24) |
| 5386206 | **Paid 0.05 tUSD8 to the developer** | [0x9e141d2f…e7765f](https://explorer-test.qday.info/tx/0x9e141d2f03dc2a93a59b3254688d881421d1c588828c2e7f20be5b1fbbe7765f) |
| 5386206 | Fee settled, 0.0 tUSD8 to the operator and 0.0 tUSD8 shared by 3 matching verifier(s) | [0x9e141d2f…e7765f](https://explorer-test.qday.info/tx/0x9e141d2f03dc2a93a59b3254688d881421d1c588828c2e7f20be5b1fbbe7765f) |

### Job 7: [`0xef8aec60…cf2058`](https://paycheck-swart.vercel.app/j/0xef8aec60e49d8bb5db0f7de8d1f74d0dc9f9bc53d01001fcc44c06f8b9cf2058)

| Block | What happened | Transaction |
| --- | --- | --- |
| 5386996 | Funded 0.05 tUSD8 into escrow | [0x1cb0b869…5d6583](https://explorer-test.qday.info/tx/0x1cb0b8691b7c7ed2d2692b8040ae46b69ec280f96a9eea44c2e9b209485d6583) |
| 5387001 | Attempt 1 submitted, commit 7be8a1375a6575… | [0x4dacb90d…b561df](https://explorer-test.qday.info/tx/0x4dacb90d7b025671188714e551b2720cc365933c44ca388b77976675a5b561df) |
| 5387011 | Reviewer C (rubber-stamp) sealed a verdict, 0.005 tUSD8 of its bond locked behind it | [0x52c32424…e112c3](https://explorer-test.qday.info/tx/0x52c324249a24c9be30e74ac717fe914068f455475b8e3e1dad97eecad5e112c3) |
| 5387014 | Reviewer A (DeepSeek) sealed a verdict, 0.005 tUSD8 of its bond locked behind it | [0x6a05fe9f…66714b](https://explorer-test.qday.info/tx/0x6a05fe9f33893a2d4b6bd72942ad47a7e1de9c83ea35ddee80f853b63d66714b) |
| 5387021 | Reviewer B (Moonshot) sealed a verdict, 0.005 tUSD8 of its bond locked behind it | [0x2f2ecb33…033abb](https://explorer-test.qday.info/tx/0x2f2ecb338984001c7d48cc947fa249c84e33446bb6158d9c153ff5de28033abb) |
| 5387047 | Runner sealed a verdict, 0.0 tUSD8 of its bond locked behind it | [0x715d30c9…f8fdb4](https://explorer-test.qday.info/tx/0x715d30c930f11f7d81b1d4738e030ac7be7bc678f12125ea4104e381e2f8fdb4) |
| 5387050 | Reviewer B (Moonshot) revealed: **Fail** | [0x0e3808e9…a6d819](https://explorer-test.qday.info/tx/0x0e3808e9fc23c3d2fae898a6f44c23352ea7db94d962d6ca0c796e8585a6d819) |
| 5387051 | Reviewer C (rubber-stamp) revealed: **Pass** | [0x90c7689b…e0b54f](https://explorer-test.qday.info/tx/0x90c7689bad75f2df46f2ba70a38ade3b3c742513366ab69433880f1fb0e0b54f) |
| 5387051 | Reviewer A (DeepSeek) revealed: **Fail** | [0x111a36f5…75e37c](https://explorer-test.qday.info/tx/0x111a36f527dfae6b9dbca422b288d511e44031faa3042658778e6346e075e37c) |
| 5387053 | Runner revealed: **Pass** | [0xd2c450f8…034afa](https://explorer-test.qday.info/tx/0xd2c450f8847e2f827794ae71e5e6b5ce4801ebbe640a602ebea9d255bf034afa) |
| 5387053 | Panel tally for attempt 1: **Failed** | [0xd2c450f8…034afa](https://explorer-test.qday.info/tx/0xd2c450f8847e2f827794ae71e5e6b5ce4801ebbe640a602ebea9d255bf034afa) |
| 5387062 | Runner failed a secret-shopper audit, 0.0 tUSD8 burned | [0x57372b7e…b37d1c](https://explorer-test.qday.info/tx/0x57372b7ef916bf5c77526d16a51ca44ca1fdd26b468b2c9462fb482d9bb37d1c) |
| 5387062 | Reviewer C (rubber-stamp) failed a secret-shopper audit, 0.005 tUSD8 burned | [0x57372b7e…b37d1c](https://explorer-test.qday.info/tx/0x57372b7ef916bf5c77526d16a51ca44ca1fdd26b468b2c9462fb482d9bb37d1c) |
| 5387062 | Auditor revealed the planted work was **bad**, the answer it committed to in advance | [0x57372b7e…b37d1c](https://explorer-test.qday.info/tx/0x57372b7ef916bf5c77526d16a51ca44ca1fdd26b468b2c9462fb482d9bb37d1c) |
| 5387062 | **Refunded 0.05 tUSD8 to the client** | [0x57372b7e…b37d1c](https://explorer-test.qday.info/tx/0x57372b7ef916bf5c77526d16a51ca44ca1fdd26b468b2c9462fb482d9bb37d1c) |
| 5387062 | Fee settled, 0.0 tUSD8 to the operator and 0.0 tUSD8 shared by 2 matching verifier(s) | [0x57372b7e…b37d1c](https://explorer-test.qday.info/tx/0x57372b7ef916bf5c77526d16a51ca44ca1fdd26b468b2c9462fb482d9bb37d1c) |

### Job 8: [`0x9fdb223a…c88e89`](https://paycheck-swart.vercel.app/j/0x9fdb223a7238d8e2e27c96e91fa603f84962a4bd4927cca387330cc3c1c88e89)

| Block | What happened | Transaction |
| --- | --- | --- |
| 5387211 | Funded 0.05 tUSD8 into escrow | [0x58a3c938…9ac9d4](https://explorer-test.qday.info/tx/0x58a3c9381fe576aef14c72bea1228f95052f126143fbb4b8ab76ebc81b9ac9d4) |
| 5387217 | Attempt 1 submitted, commit ea312c70d6b1bf… | [0x4c0a1283…049d4b](https://explorer-test.qday.info/tx/0x4c0a1283d2a5e338ebd7326308ba339653de40b7cd520537f0f25c0526049d4b) |
| 5387222 | Reviewer C (rubber-stamp) sealed a verdict, 0.005 tUSD8 of its bond locked behind it | [0x293e777e…b36b13](https://explorer-test.qday.info/tx/0x293e777ee2d5a9afb68d2ba76470c6bfd1b63c68c47011bef81849dafbb36b13) |
| 5387226 | Reviewer A (DeepSeek) sealed a verdict, 0.005 tUSD8 of its bond locked behind it | [0x819bdc39…086eb4](https://explorer-test.qday.info/tx/0x819bdc39b5504fe2d7c51315b7cd7dfa11eccb64b71c164c488002e830086eb4) |
| 5387233 | Reviewer B (Moonshot) sealed a verdict, 0.005 tUSD8 of its bond locked behind it | [0x58e20655…7b0253](https://explorer-test.qday.info/tx/0x58e2065533fbb8c446578bc0a4243f68260520c60c725d7f9a629884307b0253) |
| 5387247 | Runner sealed a verdict, 0.0 tUSD8 of its bond locked behind it | [0xb70b69f3…2df83f](https://explorer-test.qday.info/tx/0xb70b69f3bef0d7bb693e36cb3a0d6ff995b0a93aa7a9a943bb9f427b142df83f) |
| 5387251 | Reviewer A (DeepSeek) revealed: **Pass** | [0x12c5afde…04767f](https://explorer-test.qday.info/tx/0x12c5afde89d160bc88371a2f821bdc24c11debd4fcd79c3a24375b3ab804767f) |
| 5387251 | Reviewer B (Moonshot) revealed: **Pass** | [0xb30a2145…5a1619](https://explorer-test.qday.info/tx/0xb30a21453613572bc02a870bb52a4bb606ce09135c7a0061755e50e00a5a1619) |
| 5387252 | Reviewer C (rubber-stamp) revealed: **Pass** | [0x5528cb75…f1a5d9](https://explorer-test.qday.info/tx/0x5528cb7545bb25c90d67260d43adf26937b74016175d0662d270332d15f1a5d9) |
| 5387266 | Runner revealed: **Pass** | [0x1b9d9883…1db0a9](https://explorer-test.qday.info/tx/0x1b9d9883baf289ec17f7ab6874cb1b9a53378ed12a6789e43fc22fea8a1db0a9) |
| 5387266 | Panel tally for attempt 1: **Passed** | [0x1b9d9883…1db0a9](https://explorer-test.qday.info/tx/0x1b9d9883baf289ec17f7ab6874cb1b9a53378ed12a6789e43fc22fea8a1db0a9) |
| 5387344 | Auditor revealed the planted work was **good**, the answer it committed to in advance | [0xdf3f22c2…48d506](https://explorer-test.qday.info/tx/0xdf3f22c2f07340107331121ae8ed1a042e07f8ff490a6508102738a68e48d506) |
| 5387344 | **Paid 0.05 tUSD8 to the developer** | [0xdf3f22c2…48d506](https://explorer-test.qday.info/tx/0xdf3f22c2f07340107331121ae8ed1a042e07f8ff490a6508102738a68e48d506) |
| 5387344 | Fee settled, 0.0 tUSD8 to the operator and 0.0 tUSD8 shared by 4 matching verifier(s) | [0xdf3f22c2…48d506](https://explorer-test.qday.info/tx/0xdf3f22c2f07340107331121ae8ed1a042e07f8ff490a6508102738a68e48d506) |
