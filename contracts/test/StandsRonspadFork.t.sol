// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {StandsRonspadAdapter, IRonsAccess, IRonsToken} from "../src/StandsRonspadAdapter.sol";

interface Vm {
    function prank(address sender) external;
    function deal(address account, uint256 balance) external;
    function expectRevert(bytes4 selector) external;
}

interface IAdmin {
    function owner() external view returns (address);
    function setExternalFeeCollector(address collector, bool allowed) external;
}

interface IRevenue {
    function totalExternalFees() external view returns (uint256);
}

contract StandsRonspadForkTest {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant ACCESS = 0xa260Cebec23300c35d83310bF23006Cd2e733a66;
    address private constant RONS = 0x44D13223e2024C6F3F957D5c9aB98f8a550061f3;
    address private constant RONS_POOL = 0xa61b8d703A54bD119bCB7904aA68C9a40363cb7F;
    address private constant BOUNDARY_LAUNCH = 0x8C67357E510479bfA105737bDf198736a65059A3;
    address private constant BOXA = address(bytes20(hex"a3c1d6a8648df3978a38ce1478fbc284c75d95d7"));
    StandsRonspadAdapter private adapter;

    receive() external payable {}

    function setUp() external {
        adapter = new StandsRonspadAdapter(IRonsAccess(ACCESS));
        vm.prank(IAdmin(ACCESS).owner());
        IAdmin(ACCESS).setExternalFeeCollector(address(adapter), true);
        vm.deal(address(this), 1 ether);
    }

    function testNativeBuySellAndRevenue() external {
        (bytes32 poolId, uint8 kind, uint128 liquidity) = adapter.tradablePool(RONS);
        require(address(uint160(uint256(poolId))) == RONS_POOL && kind == 4 && liquidity > 0, "wrong launch pool");
        IRevenue revenue = IRevenue(address(adapter.revenue()));
        uint256 fees = revenue.totalExternalFees();
        uint256 output = adapter.buy{value: 0.001 ether}(RONS, 1, block.timestamp);
        require(output == IRonsToken(RONS).balanceOf(address(this)), "wrong buy output");
        require(revenue.totalExternalFees() == fees + 0.00001 ether, "wrong buy fee");
        require(IRonsToken(RONS).approve(address(adapter), output), "approve failed");
        uint256 before = address(this).balance;
        uint256 hypeOut = adapter.sell(RONS, output, 1, block.timestamp);
        require(hypeOut > 0 && address(this).balance == before + hypeOut, "wrong sell output");
        require(IRonsToken(RONS).balanceOf(address(adapter)) == 0 && address(adapter).balance == 0, "retained assets");
        require(revenue.totalExternalFees() > fees + 0.00001 ether, "missing sell fee");
    }

    function testRejectsNonLaunchTokenAndRevokedAdapter() external {
        (bytes32 poolId,,) = adapter.tradablePool(BOXA);
        require(poolId == 0, "foreign launch listed");
        vm.expectRevert(StandsRonspadAdapter.UnsupportedPool.selector);
        adapter.buy{value: 0.001 ether}(BOXA, 1, block.timestamp);
        vm.prank(IAdmin(ACCESS).owner());
        IAdmin(ACCESS).setExternalFeeCollector(address(adapter), false);
        (poolId,,) = adapter.tradablePool(RONS);
        require(poolId == 0, "revoked adapter listed");
    }

    function testBoundaryLaunchSupportsFirstBuy() external {
        (bytes32 poolId, uint8 kind,) = adapter.tradablePool(BOUNDARY_LAUNCH);
        require(poolId != 0 && kind == 4, "boundary launch excluded");
        uint256 amount = adapter.buy{value: 0.001 ether}(BOUNDARY_LAUNCH, 1, block.timestamp);
        require(amount > 0 && IRonsToken(BOUNDARY_LAUNCH).balanceOf(address(this)) == amount, "first buy failed");
    }
}
