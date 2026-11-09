// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script} from "forge-std/Script.sol";
import {RewardsVault} from "../src/RewardsVault.sol";
import {MachineNFT} from "../src/MachineNFT.sol";
import {FixedPriceMarket} from "../src/FixedPriceMarket.sol";
import {IStandsFactory, IStandsHook} from "../src/interfaces/IStands.sol";

contract PredeployEchotill is Script {
    error WrongChain();

    function run() external returns (RewardsVault vault, MachineNFT machine, FixedPriceMarket market) {
        if (block.chainid != 99901) revert WrongChain();
        address admin = vm.envAddress("ECHOTILL_ADMIN_WALLET");
        address payable income = payable(vm.envAddress("ECHOTILL_INCOME_WALLET"));
        vm.startBroadcast();
        vault = new RewardsVault(admin, income, 16, 0, 1 hours);
        machine = new MachineNFT(vault);
        market = new FixedPriceMarket(machine);
        vm.stopBroadcast();
    }
}

contract BindEchotill is Script {
    error WrongChain();
    error WrongEchotillDeployment();
    error WrongStandsDeployment();
    error LaunchAlreadyOpen();

    function run() external {
        if (block.chainid != 99901) revert WrongChain();
        RewardsVault vault = RewardsVault(payable(vm.envAddress("ECHOTILL_REWARDS_VAULT")));
        MachineNFT machine = MachineNFT(vm.envAddress("ECHOTILL_MACHINE_NFT"));
        FixedPriceMarket market = FixedPriceMarket(vm.envAddress("ECHOTILL_MARKET"));
        IStandsFactory factory = IStandsFactory(vm.envAddress("STANDS_OPENING_FACTORY"));
        uint256 id = vm.envUint("STANDS_LAUNCH_ID");
        if (id == 0 || address(machine.vault()) != address(vault) || address(market.machineNFT()) != address(machine)) {
            revert WrongEchotillDeployment();
        }
        if (vault.launchId() != 0) {
            if (
                vault.launchId() != id || address(vault.factory()) != address(factory)
                    || address(vault.machineNFT()) != address(machine)
            ) {
                revert WrongEchotillDeployment();
            }
            return;
        }
        if (address(factory).code.length == 0) revert WrongStandsDeployment();
        IStandsHook hook = factory.hook();
        bytes32 factoryHash = vm.envOr("STANDS_OPENING_FACTORY_CODE_HASH", bytes32(0));
        bytes32 hookHash = vm.envOr("STANDS_OPENING_HOOK_CODE_HASH", bytes32(0));
        if (
            address(hook).code.length == 0 || (factoryHash != 0 && address(factory).codehash != factoryHash)
                || (hookHash != 0 && address(hook).codehash != hookHash)
        ) revert WrongStandsDeployment();
        if (factory.tradingOpenedAt(id) != 0 || hook.feeCount(id) != 0) revert LaunchAlreadyOpen();

        vm.broadcast(vault.projectWallet());
        vault.bindOfficialMarket(factory, id, machine);
    }
}
