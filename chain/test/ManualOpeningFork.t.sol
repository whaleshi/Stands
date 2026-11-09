// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {CustomRevert} from "@uniswap/v4-core/src/libraries/CustomRevert.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {CustomLaunchFactory, CustomLaunchToken} from "../src/custom/CustomLaunchFactory.sol";
import {CustomLaunchHook} from "../src/custom/CustomLaunchHook.sol";
import {IUniversalRouter, UniversalV4} from "../src/UniversalV4.sol";

contract ManualOpeningForkTest is Test {
    function testManualOpeningAgainstDeployedFactory() external {
        string memory rpc = vm.envOr("CUSTOM_FORK_RPC", string(""));
        address deployed = vm.envOr("CUSTOM_OPENING_FACTORY", address(0));
        if (bytes(rpc).length == 0 || deployed == address(0)) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        assertEq(block.chainid, 99901);

        CustomLaunchFactory factory = CustomLaunchFactory(deployed);
        CustomLaunchHook hook = CustomLaunchHook(address(factory.hook()));
        IUniversalRouter router = factory.router();
        address creator = vm.envAddress("CUSTOM_OPENING_TEST_CREATOR");
        address buyer = makeAddr("buyer");
        vm.deal(creator, 2 ether);
        vm.deal(buyer, 2 ether);
        assertTrue(factory.allowlisted(creator));
        assertTrue(factory.canCreate(creator));

        CustomLaunchFactory.LaunchConfig memory config = CustomLaunchFactory.LaunchConfig({
            name: "Fork Opening Test",
            symbol: "FORK",
            metadataURI: "ipfs://local-test",
            wholeSupply: 4096,
            treasury: payable(makeAddr("treasury")),
            buyBps: 400,
            sellBps: 400,
            projectBps: 8000
        });
        vm.prank(creator, creator);
        (uint256 launchId, address token) = factory.createPending(config, vm.getBlockTimestamp() + 60);
        assertEq(factory.tradingOpenedAt(launchId), 0);
        PoolKey memory key = factory.poolKey(launchId);
        bytes memory locked = abi.encodeWithSelector(
            CustomRevert.WrappedError.selector,
            address(hook),
            hook.beforeSwap.selector,
            abi.encodeWithSelector(CustomLaunchHook.TradingNotOpen.selector),
            abi.encodeWithSelector(Hooks.HookCallFailed.selector)
        );
        vm.prank(buyer, buyer);
        vm.expectRevert(locked);
        UniversalV4.buy(router, key, 0.1 ether, 1, buyer, vm.getBlockTimestamp() + 60, "");

        vm.prank(factory.access().owner());
        vm.expectRevert(CustomLaunchFactory.Unauthorized.selector);
        factory.openTrading(launchId, 0, vm.getBlockTimestamp() + 60);

        vm.warp(vm.getBlockTimestamp() + 1 days);
        uint256 openedAt = vm.getBlockTimestamp();
        vm.prank(creator, creator);
        factory.openTrading{value: 1 ether}(launchId, 1, openedAt + 60);
        assertEq(factory.tradingOpenedAt(launchId), openedAt);
        assertGt(CustomLaunchToken(token).balanceOf(creator), 4096 ether / 100);
        assertEq(hook.projectDue(launchId), 0.032 ether);
        assertEq(hook.buybackBudget(), 0.008 ether);
        assertTrue(hook.solvent());

        vm.prank(buyer, buyer);
        vm.expectRevert();
        UniversalV4.buy(router, key, 1 ether, 1, buyer, openedAt + 60, "");
        vm.warp(openedAt + 60);
        vm.prank(buyer, buyer);
        UniversalV4.buy(router, key, 1 ether, 1, buyer, openedAt + 120, "");
        assertGt(CustomLaunchToken(token).balanceOf(buyer), 0);
    }
}
