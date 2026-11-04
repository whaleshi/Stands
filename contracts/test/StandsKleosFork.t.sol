// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {StandsKleosAdapter, IKleosAccess, IKleosAsset} from "../src/StandsKleosAdapter.sol";

interface VmKleos {
    function prank(address sender) external;
    function deal(address account, uint256 balance) external;
    function expectRevert(bytes4 selector) external;
}
interface IKleosTestAdmin {
    function owner() external view returns (address);
    function setExternalFeeCollector(address collector, bool allowed) external;
}
interface IKleosTestRevenue {
    function totalExternalFees() external view returns (uint256);
}

contract StandsKleosForkTest {
    VmKleos private constant vm = VmKleos(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant ACCESS = 0xa260Cebec23300c35d83310bF23006Cd2e733a66;
    address private constant KLEOS = 0x51C343Ed5131F17895991849860B61C2cb0E7e7a;
    address private constant AGORA = 0x5e5Df82d563FCF36b6f853c4D09f89e2d18825B4;
    address private constant EINU = 0x51dF87F841C46AC0818448077cD9631E01079796;
    address private constant SENDU = 0x392EA0144A622773eAeE0Fa59141F058ad39Eef3;
    address private constant BLOB_PAIR = 0xbb7444bF4599536e915A7fcCe172133E331bf715;
    address private constant RONS = 0x44D13223e2024C6F3F957D5c9aB98f8a550061f3;
    StandsKleosAdapter private adapter;

    receive() external payable {}

    function setUp() external {
        adapter = new StandsKleosAdapter(IKleosAccess(ACCESS));
        vm.prank(IKleosTestAdmin(ACCESS).owner());
        IKleosTestAdmin(ACCESS).setExternalFeeCollector(address(adapter), true);
        vm.deal(address(this), 1 ether);
    }

    function testV3NativeRoundTrip() external { _trade(KLEOS, 4); }
    function testV4NativeRoundTrip() external { _trade(AGORA, 1); }
    function testV5NativeRoundTrip() external { _trade(EINU, 2); }
    function testOlderV5NativeRoundTrip() external { _trade(SENDU, 3); }

    function _trade(address token, uint8 expected) private {
        (bytes32 pool, uint8 kind,) = adapter.tradablePool(token);
        (bytes32 hinted,) = adapter.marketPool(token, expected);
        require(pool != 0 && hinted == pool && kind == expected, "wrong route");
        IKleosTestRevenue revenue = IKleosTestRevenue(address(adapter.revenue()));
        uint256 prior = revenue.totalExternalFees();
        uint256 amount = adapter.buy{value: 0.001 ether}(token, 1, block.timestamp);
        require(amount > 0 && IKleosAsset(token).balanceOf(address(this)) == amount, "bad buy settlement");
        require(revenue.totalExternalFees() == prior + 0.00001 ether, "bad buy fee");
        require(IKleosAsset(token).approve(address(adapter), amount), "approval failed");
        uint256 balance = address(this).balance;
        uint256 output = adapter.sell(token, amount, 1, block.timestamp);
        require(output > 0 && address(this).balance == balance + output, "bad sell settlement");
        require(revenue.totalExternalFees() > prior + 0.00001 ether, "sell fee missing");
        require(IKleosAsset(token).balanceOf(address(adapter)) == 0 && address(adapter).balance == 0, "retained assets");
    }

    function testRejectsWrongQuotesAndForeignTokens() external {
        (bytes32 pool,,) = adapter.tradablePool(BLOB_PAIR);
        require(pool == 0, "BLOB pair admitted");
        (pool,,) = adapter.tradablePool(RONS);
        require(pool == 0, "foreign token admitted");
        vm.expectRevert(StandsKleosAdapter.UnsupportedPool.selector);
        adapter.buy{value: 0.001 ether}(BLOB_PAIR, 1, block.timestamp);
        vm.prank(IKleosTestAdmin(ACCESS).owner());
        IKleosTestAdmin(ACCESS).setExternalFeeCollector(address(adapter), false);
        (pool,,) = adapter.tradablePool(KLEOS);
        require(pool == 0, "revoked adapter admitted");
    }
}
