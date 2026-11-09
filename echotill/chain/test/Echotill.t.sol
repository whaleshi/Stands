// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {RewardsVault} from "../src/RewardsVault.sol";
import {MachineNFT} from "../src/MachineNFT.sol";
import {FixedPriceMarket} from "../src/FixedPriceMarket.sol";
import {IStandsFactory, IStandsHook} from "../src/interfaces/IStands.sol";

contract EchoFixture is ERC20Burnable {
    bool private skipBurn;

    constructor() ERC20("Echotill", "ECHO") {
        _mint(msg.sender, 4096 ether);
    }

    function setSkipBurn(bool skip) external {
        skipBurn = skip;
    }

    function burnFrom(address account, uint256 amount) public override {
        if (!skipBurn) super.burnFrom(account, amount);
    }
}

// The public mapping reproduces the flat tuple encoding of the real Stands Hook getter.
contract StandsFixture {
    mapping(uint256 => IStandsFactory.Launch) private launches;
    mapping(uint256 => IStandsFactory.PoolKey) private keys;
    mapping(uint256 => uint64) public tradingOpenedAt;
    mapping(uint256 => uint256) public feeCount;
    mapping(uint256 => uint256) public projectDue;
    mapping(uint256 => mapping(uint256 => IStandsHook.FeeRecord)) public feeRecords;

    function manager() external view returns (address) {
        return address(this);
    }

    function poolManager() external view returns (address) {
        return address(this);
    }

    function router() external view returns (address) {
        return address(this);
    }

    function hook() external view returns (address) {
        return address(this);
    }

    function factory() external view returns (address) {
        return address(this);
    }

    function createPending(uint256 id, address token, address payable treasury, uint16 projectBps) external {
        IStandsFactory.PoolKey memory key = IStandsFactory.PoolKey(address(0), token, 0, 60, address(this));
        keys[id] = key;
        launches[id] = IStandsFactory.Launch({
            token: token,
            creator: msg.sender,
            vault: address(this),
            treasury: treasury,
            poolId: keccak256(abi.encode(key)),
            supply: 4096 ether,
            createdAt: uint64(block.timestamp),
            buyBps: 400,
            sellBps: 400,
            projectBps: projectBps,
            upperTick: 42240
        });
    }

    function openTrading(uint256 id) external {
        require(launches[id].creator == msg.sender, "creator only");
        tradingOpenedAt[id] = uint64(block.timestamp);
    }

    function getLaunch(uint256 id) external view returns (IStandsFactory.Launch memory) {
        return launches[id];
    }

    function poolKey(uint256 id) external view returns (IStandsFactory.PoolKey memory) {
        return keys[id];
    }

    function record(uint256 id, address trader, bool buy, uint128 gross, uint256 referral) external payable {
        require(tradingOpenedAt[id] != 0, "trading closed");
        feeRecords[id][++feeCount[id]] = IStandsHook.FeeRecord({
            trader: trader,
            at: uint64(block.timestamp),
            buy: buy,
            grossHype: gross,
            projectFee: uint128(msg.value),
            referral: referral
        });
        projectDue[id] += msg.value;
    }

    function collectProjectFees(uint256 id) external returns (uint256 amount) {
        amount = projectDue[id];
        projectDue[id] = 0;
        (bool success,) = launches[id].treasury.call{value: amount}("");
        require(success, "transfer failed");
    }
}

contract RejectPayout {
    receive() external payable {
        revert("reject payout");
    }
}

contract EchotillTest is Test {
    uint256 private constant LAUNCH_ID = 1;
    StandsFixture private stands;
    EchoFixture private token;
    RewardsVault private vault;
    MachineNFT private machine;
    FixedPriceMarket private market;

    address private project = makeAddr("project");
    address payable private income = payable(makeAddr("income"));
    address private alice = makeAddr("alice");
    address private bob = makeAddr("bob");
    address private carol = makeAddr("carol");

    function setUp() public {
        vm.warp(1_000_000);
        vm.deal(address(this), 1_000 ether);
        token = new EchoFixture();
        stands = new StandsFixture();
        vault = new RewardsVault(project, income, 16, 0, 1 hours);
        machine = new MachineNFT(vault);
        market = new FixedPriceMarket(machine);
        vm.startPrank(project);
        stands.createPending(LAUNCH_ID, address(token), payable(address(vault)), 8_000);
        vault.bindOfficialMarket(IStandsFactory(address(stands)), LAUNCH_ID, machine);
        stands.openTrading(LAUNCH_ID);
        vm.stopPrank();
    }

    function testOnlyProjectBindsOneMatchingOfficialLaunch() public {
        RewardsVault nextVault = new RewardsVault(project, income, 16, 0, 1 hours);
        MachineNFT nextMachine = new MachineNFT(nextVault);
        IStandsFactory factory = IStandsFactory(address(stands));
        assertEq(nextVault.projectWallet(), project);
        assertEq(nextVault.incomeWallet(), income);
        assertEq(address(nextVault.factory()), address(0));
        vm.expectRevert(MachineNFT.MarketNotBound.selector);
        nextMachine.light();
        vm.expectRevert(RewardsVault.Unauthorized.selector);
        nextVault.bindOfficialMarket(factory, 2, nextMachine);

        vm.startPrank(project);
        stands.createPending(2, address(token), payable(address(nextVault)), 7_000);
        vm.expectRevert(RewardsVault.InvalidLaunch.selector);
        nextVault.bindOfficialMarket(factory, 2, nextMachine);
        stands.createPending(3, address(token), payable(address(nextVault)), 8_000);
        nextVault.bindOfficialMarket(factory, 3, nextMachine);
        vm.expectRevert(RewardsVault.AlreadyBound.selector);
        nextVault.bindOfficialMarket(factory, 3, nextMachine);
        vm.stopPrank();
        assertEq(nextVault.launchId(), 3);
        assertEq(address(nextVault.factory()), address(stands));
        assertEq(nextVault.poolManager(), address(stands));
        assertEq(address(nextVault.echo()), address(token));
        assertEq(stands.tradingOpenedAt(3), 0);
    }

    function testAdminBindsLaunchCreatedByAnotherWallet() public {
        RewardsVault nextVault = new RewardsVault(project, income, 2, 1, 5 minutes);
        MachineNFT nextMachine = new MachineNFT(nextVault);
        IStandsFactory factory = IStandsFactory(address(stands));
        vm.prank(alice);
        stands.createPending(2, address(token), payable(address(nextVault)), 8_000);
        vm.prank(alice);
        vm.expectRevert(RewardsVault.Unauthorized.selector);
        nextVault.bindOfficialMarket(factory, 2, nextMachine);
        vm.prank(project);
        nextVault.bindOfficialMarket(factory, 2, nextMachine);
        assertEq(nextVault.launchId(), 2);
        assertEq(nextVault.projectWallet(), project);
    }

    function testPreboundPayoutSettlesOnlyRecordedFees() public {
        uint256 id = 2;
        RewardsVault nextVault = new RewardsVault(project, income, 16, 0, 1 hours);
        MachineNFT nextMachine = new MachineNFT(nextVault);
        (bool sent,) = address(nextVault).call{value: 1 ether}("");
        assertTrue(sent);

        vm.startPrank(project);
        stands.createPending(id, address(token), payable(address(nextVault)), 8_000);
        stands.openTrading(id);
        vm.stopPrank();
        stands.record{value: 0.032 ether}(id, bob, true, 1 ether, 0);
        assertEq(stands.collectProjectFees(id), 0.032 ether);
        assertEq(address(nextVault).balance, 1.032 ether);
        vm.expectRevert(RewardsVault.MarketNotBound.selector);
        nextVault.collectFees();

        vm.prank(project);
        nextVault.bindOfficialMarket(IStandsFactory(address(stands)), id, nextMachine);
        assertEq(nextVault.collectFees(), 0);
        assertEq(nextVault.sync(10), 1);
        assertEq(nextVault.reservedHype(), 0.032 ether);
        assertEq(nextVault.treasuryPending(), 0.01 ether);
        assertEq(nextVault.startupPool(), 0.022 ether);
        assertEq(nextVault.sync(10), 0);
    }

    function testLightBurnsOneEchoAndReturnsPinnedMetadata() public {
        uint256 id = _light(alice);
        assertEq(id, 1);
        assertEq(machine.ownerOf(id), alice);
        assertEq(token.totalSupply(), 4095 ether);
        assertEq(machine.weightOf(id), 175);
        string memory metadata =
            '{"name":"Echotill #0001","description":"A lit Echotill machine on Elysium.","image":"ipfs://bafkreidctpyi645numtbgvkw6exno2siii2t7w4vurvvubj52u345v6rgu","external_url":"https://echotill.xyz/m/1","attributes":[{"trait_type":"Machine","value":"Duplex"},{"trait_type":"Rarity","value":"Rare"},{"trait_type":"Reward Weight","value":"1.75x"}]}';
        assertEq(machine.tokenURI(id), string.concat("data:application/json;base64,", Base64.encode(bytes(metadata))));
    }

    function testFakeBurnAndRejectedNFTLeaveSupplyAndQueueIntact() public {
        token.setSkipBurn(true);
        assertTrue(token.transfer(alice, 1 ether));
        vm.prank(alice);
        vm.expectRevert(MachineNFT.InvalidBurn.selector);
        machine.light();
        token.setSkipBurn(false);

        // This test contract has no ERC-721 receiver hook.
        token.approve(address(machine), 1 ether);
        vm.expectRevert();
        machine.light();
        assertEq(token.totalSupply(), 4096 ether);
        assertEq(token.allowance(address(this), address(machine)), 1 ether);
        assertEq(machine.totalLit(), 0);
        assertEq(vault.queuedChanges(), 0);
    }

    function testEditionCountsMatchPublishedCatalog() public view {
        uint256[5] memory counts;
        for (uint256 id = 1; id <= 4096; ++id) {
            ++counts[uint256(machine.editionOf(id))];
        }
        assertEq(counts[0], 2048);
        assertEq(counts[1], 1024);
        assertEq(counts[2], 640);
        assertEq(counts[3], 320);
        assertEq(counts[4], 64);
    }

    function testDelayedFeesUseTradeTimeOwnerAndNeverCountTwice() public {
        uint256 id = _light(alice);
        uint64 startedAt = uint64(vm.getBlockTimestamp());
        _record(bob, true, 0.1 ether - 1, id);
        _record(bob, true, 0.1 ether, id);
        _record(bob, true, 0.05 ether, 0);
        vm.prank(alice);
        machine.transferFrom(alice, carol, id);
        _record(bob, true, 1 ether, 4096);
        _record(bob, false, 1 ether, id);

        assertEq(vault.sync(20), 1);
        assertEq(vault.settledOwnerOf(id), alice);
        assertEq(vault.pendingOf(alice).commission, 0);

        vm.prank(bob);
        uint256 paid = stands.collectProjectFees(LAUNCH_ID);
        assertEq(vault.collectFees(), 0);
        assertEq(vault.fundedThrough(), 5);
        assertEq(vault.sync(2), 2);
        assertEq(vault.pendingOf(alice).commission, 0.0008 ether);
        assertEq(vault.pendingOf(bob).cashback, 0.0002 ether);
        assertEq(vault.sync(20), 4);
        assertEq(vault.sync(20), 0);

        assertEq(vault.settledOwnerOf(id), carol);
        assertEq(vault.pendingOf(alice).commission, 0.0012 ether);
        assertEq(vault.pendingOf(carol).commission, 0.008 ether);
        assertEq(vault.pendingOf(bob).cashback, 0.0023 ether);
        (uint16 bound, uint64 start, uint64 expiry) = vault.bindingOf(bob);
        assertEq(bound, id);
        assertEq(start, startedAt);
        assertEq(expiry, startedAt + 30 days);
        assertEq(vault.reservedHype(), paid);
    }

    function testSelfReferralUnknownBuyerAndExpiry() public {
        uint256 first = _light(alice);
        uint256 second = _light(carol);
        _record(alice, true, 1 ether, first);
        _record(address(0), true, 1 ether, first);
        _record(bob, true, 1 ether, first);
        _settle();
        (,, uint64 expiry) = vault.bindingOf(bob);

        vm.prank(alice);
        machine.transferFrom(alice, bob, first);
        _record(bob, true, 1 ether, second);
        _settle();
        (uint16 current,, uint64 unchangedExpiry) = vault.bindingOf(bob);
        assertEq(current, first);
        assertEq(unchangedExpiry, expiry);
        assertEq(vault.pendingOf(alice).commission, 0.008 ether);
        assertEq(vault.pendingOf(carol).commission, 0);
        assertEq(vault.pendingOf(bob).commission, 0);
        assertEq(vault.pendingOf(bob).cashback, 0.002 ether);

        vm.warp(expiry);
        _record(bob, true, 0.1 ether, second);
        _settle();
        (uint16 next, uint64 start, uint64 end) = vault.bindingOf(bob);
        assertEq(next, second);
        assertEq(start, expiry);
        assertEq(end, expiry + 30 days);
        assertEq(vault.pendingOf(carol).commission, 0.0008 ether);
    }

    function testPublicGateWithTwoMachinesInOneWallet() public {
        uint256 id = 2;
        vault = new RewardsVault(project, income, 2, 1, 5 minutes);
        machine = new MachineNFT(vault);
        vm.startPrank(project);
        stands.createPending(id, address(token), payable(address(vault)), 8_000);
        vault.bindOfficialMarket(IStandsFactory(address(stands)), id, machine);
        stands.openTrading(id);
        vm.stopPrank();

        stands.record{value: 0.032 ether}(id, bob, true, 1 ether, 0);
        _light(alice);
        _settle();
        assertEq(vault.releaseStartedAt(), 0);

        _light(alice);
        _settle();
        uint64 startedAt = vault.releaseStartedAt();
        assertEq(startedAt, vm.getBlockTimestamp());
        assertEq(vault.litCount(), 2);
        assertEq(vault.holderCount(), 1);

        vm.warp(startedAt + 150);
        (,,,,, uint256 halfway) = vault.publicRewardStatus();
        assertEq(halfway, 0.011 ether);
        vm.warp(startedAt + 5 minutes);
        (,,,,, uint256 released) = vault.publicRewardStatus();
        assertEq(released, 0.022 ether);
    }

    function testSixteenLitMachinesInOneWalletStartPublicRewards() public {
        _record(bob, false, 10 ether, 0);
        for (uint256 i; i < 15; ++i) {
            _light(alice);
        }
        _settle();
        assertEq(vault.litCount(), 15);
        assertEq(vault.holderCount(), 1);
        assertEq(vault.releaseStartedAt(), 0);
        assertEq(vault.startupPool(), 0.22 ether);
        assertEq(vault.pendingOf(alice).publicReward, 0);

        uint64 litAt = uint64(vm.getBlockTimestamp() + 10);
        vm.warp(litAt);
        _light(alice);
        vm.warp(litAt + 15 minutes);
        _settle();

        uint64 startedAt = vault.releaseStartedAt();
        assertEq(startedAt, litAt);
        assertEq(vault.litCount(), 16);
        assertEq(vault.holderCount(), 1);
        uint256 totalWeight = vault.totalWeight();
        uint256 movedWeight = machine.weightOf(8);

        (,,,,, uint256 released) = vault.publicRewardStatus();
        assertEq(released, 0.055 ether);
        vm.prank(alice);
        uint256 firstClaim = vault.claimRewards(payable(alice));
        assertApproxEqAbs(firstClaim, released, 1);

        vm.warp(startedAt + 30 minutes);
        vm.prank(alice);
        machine.transferFrom(alice, bob, 8);
        _record(bob, true, 1 ether, 0);
        vm.warp(startedAt + 45 minutes);
        assertEq(vault.pendingOf(bob).publicReward, 0);
        _settle();
        assertEq(vault.startupReleased(), 0.165 ether);
        assertApproxEqAbs(vault.pendingOf(bob).publicReward, 0.077 ether * movedWeight / totalWeight, 1);

        vm.warp(startedAt + 1 hours);
        _settle();
        assertEq(vault.startupReleased(), 0.22 ether);
        assertEq(vault.startupPool(), 0.22 ether);
        assertApproxEqAbs(vault.pendingOf(bob).publicReward, 0.132 ether * movedWeight / totalWeight, 1);
        assertApproxEqAbs(
            vault.pendingOf(alice).publicReward + firstClaim,
            0.11 ether + 0.132 ether * (totalWeight - movedWeight) / totalWeight,
            1
        );
        assertEq(vault.treasuryPending(), 0.11 ether);
    }

    function testManyHoldersDoNotLowerLitThreshold() public {
        for (uint256 i; i < 8; ++i) {
            _light(address(SafeCast.toUint160(10_000 + i)));
        }
        for (uint256 i; i < 7; ++i) {
            _light(alice);
        }
        _settle();
        assertEq(vault.litCount(), 15);
        assertEq(vault.holderCount(), 9);
        assertEq(vault.releaseStartedAt(), 0);
        _light(alice);
        _settle();
        assertEq(vault.releaseStartedAt(), vm.getBlockTimestamp());
    }

    function testClaimsAndTreasuryWithdrawalsAreIsolated() public {
        uint256 id = _light(alice);
        _record(bob, true, 1 ether, id);
        _settle();
        RejectPayout reject = new RejectPayout();
        vm.prank(alice);
        vm.expectRevert();
        vault.claimRewards(payable(address(reject)));
        assertEq(vault.pendingOf(alice).commission, 0.008 ether);

        vm.prank(alice);
        assertEq(vault.claimRewards(payable(alice)), 0.008 ether);
        assertEq(alice.balance, 0.008 ether);
        assertEq(vault.claimedOf(alice).commission, 0.008 ether);
        vm.prank(alice);
        vm.expectRevert(RewardsVault.InvalidAmount.selector);
        vault.claimRewards(payable(alice));

        vm.prank(income);
        vm.expectRevert(RewardsVault.Unauthorized.selector);
        vault.withdrawTreasury(0.01 ether);
        vm.prank(project);
        vm.expectRevert(RewardsVault.InvalidAmount.selector);
        vault.withdrawTreasury(0.02 ether);
        vm.prank(project);
        vault.withdrawTreasury(0.01 ether);
        assertEq(income.balance, 0.01 ether);
        assertEq(project.balance, 0);
        assertEq(vault.reservedHype(), 0.014 ether);
        assertEq(address(vault).balance, vault.reservedHype());
        (bool sent,) = address(vault).call{value: 1 ether}("");
        assertFalse(sent);
    }

    function testMarketSaleCreditsProceedsAndPreservesPastCommission() public {
        uint256 id = _light(alice);
        _record(bob, true, 1 ether, id);
        uint256 nonce = _list(alice, id, 2 ether, 0);
        assertEq(machine.ownerOf(id), alice);
        vm.expectRevert();
        market.buy{value: 2 ether}(id, nonce, 2 ether);
        assertTrue(market.isListingActive(id));
        assertEq(market.proceedsOf(alice), 0);
        vm.deal(carol, 2 ether);
        vm.prank(carol);
        market.buy{value: 2 ether}(id, nonce, 2 ether);
        assertEq(machine.ownerOf(id), carol);
        assertEq(alice.balance, 0);
        assertEq(market.proceedsOf(alice), 2 ether);
        assertFalse(market.isListingActive(id));
        _record(bob, true, 1 ether, 0);
        _settle();
        assertEq(vault.pendingOf(alice).commission, 0.008 ether);
        assertEq(vault.pendingOf(carol).commission, 0.008 ether);
        vm.prank(alice);
        assertEq(market.withdrawProceeds(payable(alice)), 2 ether);
        assertEq(market.claimedProceedsOf(alice), 2 ether);
        assertEq(alice.balance, 2 ether);
    }

    function testMarketRejectsStaleListingAfterOwnershipRoundTrip() public {
        uint256 id = _light(alice);
        uint256 oldNonce = _list(alice, id, 1 ether, 0);
        vm.prank(alice);
        machine.transferFrom(alice, carol, id);
        vm.prank(carol);
        machine.transferFrom(carol, alice, id);
        vm.prank(alice);
        machine.approve(address(market), id);
        assertFalse(market.isListingActive(id));
        vm.expectRevert(FixedPriceMarket.InvalidListing.selector);
        market.buy{value: 1 ether}(id, oldNonce, 1 ether);

        uint64 expiry = uint64(vm.getBlockTimestamp() + 60);
        uint256 nonce = _list(alice, id, 1 ether, expiry);
        vm.expectRevert(FixedPriceMarket.InvalidPrice.selector);
        market.buy{value: 0.9 ether}(id, nonce, 1 ether);
        vm.warp(expiry);
        assertFalse(market.isListingActive(id));
        vm.expectRevert(FixedPriceMarket.InvalidListing.selector);
        market.buy{value: 1 ether}(id, nonce, 1 ether);
        vm.prank(alice);
        market.cancel(id);
    }

    function testTokenApprovalRevocationPermanentlyInvalidatesListing() public {
        uint256 id = _light(alice);
        uint256 oldNonce = _list(alice, id, 1 ether, 0);
        vm.startPrank(alice);
        machine.approve(bob, id);
        machine.approve(address(market), id);
        vm.stopPrank();
        _assertInvalidatedAndRelist(id, oldNonce);
    }

    function testOperatorApprovalRevocationInvalidatesEvenWithTokenApproval() public {
        uint256 id = _light(alice);
        vm.prank(alice);
        machine.setApprovalForAll(address(market), true);
        uint256 oldNonce = _list(alice, id, 1 ether, 0);
        vm.startPrank(alice);
        machine.setApprovalForAll(bob, true);
        machine.setApprovalForAll(bob, false);
        assertTrue(market.isListingActive(id));
        machine.setApprovalForAll(address(market), false);
        machine.setApprovalForAll(address(market), true);
        vm.stopPrank();
        _assertInvalidatedAndRelist(id, oldNonce);
    }

    function _assertInvalidatedAndRelist(uint256 id, uint256 oldNonce) private {
        vm.deal(carol, 3 ether);
        assertFalse(market.isListingActive(id));
        vm.expectRevert(FixedPriceMarket.InvalidListing.selector);
        vm.prank(carol);
        market.buy{value: 1 ether}(id, oldNonce, 1 ether);
        uint256 newNonce = _list(alice, id, 2 ether, 0);
        assertTrue(market.isListingActive(id));
        vm.expectRevert(FixedPriceMarket.InvalidListing.selector);
        vm.prank(carol);
        market.buy{value: 1 ether}(id, oldNonce, 1 ether);
        vm.prank(carol);
        market.buy{value: 2 ether}(id, newNonce, 2 ether);
        assertEq(machine.ownerOf(id), carol);
    }

    function testFuzzFeeAccountingConservesProjectShare(uint128 gross) public {
        uint256 id = _light(alice);
        gross = uint128(bound(gross, 0.1 ether, 100 ether));
        uint256 funded = _record(bob, true, gross, id);
        _settle();
        assertEq(
            funded,
            vault.treasuryPending() + vault.startupPool() + vault.pendingOf(alice).commission
                + vault.pendingOf(bob).cashback
        );
        assertEq(vault.reservedHype(), funded);
        assertEq(address(vault).balance, funded);
    }

    function _light(address holder) private returns (uint256 id) {
        assertTrue(token.transfer(holder, 1 ether));
        vm.startPrank(holder);
        token.approve(address(machine), 1 ether);
        id = machine.light();
        vm.stopPrank();
    }

    function _record(address trader, bool buy, uint128 gross, uint256 referral) private returns (uint256 fee) {
        uint256 hookFee = uint256(gross) * 400 / 10_000;
        fee = hookFee - hookFee * 2_000 / 10_000;
        stands.record{value: fee}(LAUNCH_ID, trader, buy, gross, referral);
    }

    function _settle() private {
        vault.collectFees();
        vault.sync(100);
    }

    function _list(address seller, uint256 id, uint256 price, uint64 expiry) private returns (uint256 nonce) {
        vm.startPrank(seller);
        machine.approve(address(market), id);
        nonce = market.list(id, price, expiry);
        vm.stopPrank();
    }
}
