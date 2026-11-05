// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;
import {StandsAscendAdapter,IAscendAccess,IAscendToken} from "../src/StandsAscendAdapter.sol";
interface VmAscend {
    function prank(address sender) external;
    function deal(address account,uint256 amount) external;
    function expectRevert() external;
}
interface IAscendAdmin {
    function owner() external view returns(address);
    function setExternalFeeCollector(address collector,bool allowed) external;
}
interface IAscendAccounting {
    function totalExternalFees() external view returns(uint256);
}
interface IAscendPermitAllowance {
    function allowance(address owner,address token,address spender) external view returns(uint160,uint48,uint48);
}
contract StandsAscendForkTest {
    VmAscend constant vm=VmAscend(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant ACCESS=0xa260Cebec23300c35d83310bF23006Cd2e733a66;
    address constant EACC=address(bytes20(hex"8df4f39d592de2aaee15838b265c2392d19a4128"));
    address constant TOD=address(bytes20(hex"d2df9f2ed128cbbde1975497db76adac8bac273f"));
    StandsAscendAdapter adapter;
    receive() external payable {}
    function setUp() external{
        adapter=new StandsAscendAdapter(IAscendAccess(ACCESS));
        vm.prank(IAscendAdmin(ACCESS).owner());
        IAscendAdmin(ACCESS).setExternalFeeCollector(address(adapter),true);
        vm.deal(address(this),1 ether);
    }
    function testTokenBeforeWrappedHype() external{roundTrip(EACC);}
    function testTokenAfterWrappedHype() external{roundTrip(TOD);}
    function roundTrip(address token) internal {
        (bytes32 poolId,uint8 kind,)=adapter.tradablePool(token);
        require(poolId!=0&&kind==1,"Wrong route");
        IAscendAccounting revenue=IAscendAccounting(address(adapter.revenue()));
        uint256 feeBefore=revenue.totalExternalFees();
        uint256 output=adapter.buy{value:0.001 ether}(token,1,block.timestamp);
        require(output>0&&IAscendToken(token).balanceOf(address(this))==output,"Buy output");
        require(revenue.totalExternalFees()==feeBefore+0.00001 ether,"Buy fee");
        require(IAscendToken(token).approve(address(adapter),output),"Approval");
        uint256 before=address(this).balance;
        uint256 received=adapter.sell(token,output,1,block.timestamp);
        require(received>0&&address(this).balance==before+received,"Sell output");
        require(revenue.totalExternalFees()>feeBefore+0.00001 ether,"Sell fee");
        require(address(adapter).balance==0&&IAscendToken(token).balanceOf(address(adapter))==0
            && IAscendToken(adapter.WHYPE()).balanceOf(address(adapter))==0,"Trapped funds");
        (uint160 allowance,,)=IAscendPermitAllowance(adapter.PERMIT2()).allowance(address(adapter),token,adapter.ROUTER());
        require(allowance==0,"Router approval retained");
    }
    function testRejectsUnregisteredPoolAndFeeRollback() external {
        address foreign=address(bytes20(hex"a3c1d6a8648df3978a38ce1478fbc284c75d95d7"));
        (bytes32 poolId,,)=adapter.tradablePool(foreign);
        require(poolId==0,"Foreign pool accepted");
        vm.expectRevert();
        adapter.buy{value:0.001 ether}(foreign,1,block.timestamp);
        uint256 fees=IAscendAccounting(address(adapter.revenue())).totalExternalFees();
        vm.expectRevert();
        adapter.buy{value:0.001 ether}(EACC,type(uint128).max,block.timestamp);
        require(IAscendAccounting(address(adapter.revenue())).totalExternalFees()==fees,"Fee after failed swap");
    }
    function testRevocationAndExpiredTrade() external {
        vm.expectRevert();
        adapter.buy{value:0.001 ether}(EACC,1,block.timestamp-1);
        vm.prank(IAscendAdmin(ACCESS).owner());
        IAscendAdmin(ACCESS).setExternalFeeCollector(address(adapter),false);
        (bytes32 poolId,,)=adapter.tradablePool(EACC);
        require(poolId==0,"Revoked adapter accepted");
    }
}
