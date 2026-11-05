// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface VmKeeperRecovery {
    function deal(address,uint256) external;
    function prank(address) external;
}
interface IRecoveryAccess {
    function owner() external view returns(address);
    function keeper() external view returns(address);
    function setExternalFeeCollector(address,bool) external;
}
interface IRecoveryRevenue {
    function creditExternalFee() external payable;
    function realize() external;
    function solvent() external view returns(bool);
    function buybackBudget() external view returns(uint256);
}
interface IRecoveryToken { function totalSupply() external view returns(uint256); }
interface IRecoveryBuyback {
    struct AutoConfig {bool enabled;uint128 minAmount;uint128 maxAmount;uint16 maxImpactBps;uint16 slippageBps;uint32 minInterval;uint32 maxInterval;}
    function getAutoConfig() external view returns(AutoConfig memory,uint64);
    function platformToken() external view returns(address);
    function quote(uint256) external returns(uint256,uint256,uint256);
    function executeAuto(bytes32,uint256,uint256,uint64,uint256) external;
    function totalSpent() external view returns(uint256);
    function totalBurned() external view returns(uint256);
    function completedTasks(bytes32) external view returns(bool);
}

contract StandsKeeperRecoveryForkTest {
    VmKeeperRecovery constant vm=VmKeeperRecovery(address(uint160(uint256(keccak256("hevm cheat code")))));
    IRecoveryAccess constant access=IRecoveryAccess(0xa260Cebec23300c35d83310bF23006Cd2e733a66);
    IRecoveryRevenue constant revenue=IRecoveryRevenue(0xd2CdA8E473658D3De3b7afFDB4637Ed071fC4405);
    IRecoveryBuyback constant buyback=IRecoveryBuyback(0xFBcb2003b0FB7007d410A85aDaf4a0d0Ee64e34b);

    function testAutomaticBudgetReleaseSwapAndActualSupplyBurn() external {
        // Fund only this fork through the actual authorized fee path. The live
        // network's minimum amount and price protections remain unchanged.
        vm.deal(address(this),1 ether);
        vm.prank(access.owner());access.setExternalFeeCollector(address(this),true);
        revenue.creditExternalFee{value:0.5 ether}();
        revenue.realize();
        require(revenue.solvent(),"Revenue not solvent");
        (IRecoveryBuyback.AutoConfig memory config,uint64 revision)=buyback.getAutoConfig();
        require(config.enabled,"Auto disabled");
        uint256 amount=config.minAmount;
        (uint256 quoted,,uint256 impact)=buyback.quote(amount);
        require(quoted>0&&impact<=config.maxImpactBps,"Unsafe quote");
        IRecoveryToken token=IRecoveryToken(buyback.platformToken());
        uint256 supply=token.totalSupply();
        uint256 spent=buyback.totalSpent();
        uint256 burned=buyback.totalBurned();
        uint256 budget=revenue.buybackBudget();
        bytes32 task=keccak256("keeper-accounting-recovery-fork");
        vm.prank(access.keeper());buyback.executeAuto(task,amount,quoted,revision,block.timestamp+120);
        uint256 actualBurn=buyback.totalBurned()-burned;
        require(actualBurn>0&&token.totalSupply()==supply-actualBurn,"Bought tokens were not burned");
        require(buyback.totalSpent()==spent+amount&&revenue.buybackBudget()==budget-amount,"Budget mismatch");
        require(buyback.completedTasks(task)&&revenue.solvent(),"Task or solvency mismatch");
    }
}
