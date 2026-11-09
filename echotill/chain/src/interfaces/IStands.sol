// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IStandsFactory {
    struct Launch {
        address token;
        address creator;
        address vault;
        address payable treasury;
        bytes32 poolId;
        uint256 supply;
        uint64 createdAt;
        uint16 buyBps;
        uint16 sellBps;
        uint16 projectBps;
        int24 upperTick;
    }

    // The ABI layout matches Uniswap v4 PoolKey, including its currency and hook address types.
    struct PoolKey {
        address currency0;
        address currency1;
        uint24 fee;
        int24 tickSpacing;
        address hooks;
    }

    function hook() external view returns (IStandsHook);
    function manager() external view returns (address);
    function router() external view returns (address);
    function getLaunch(uint256 launchId) external view returns (Launch memory);
    function poolKey(uint256 launchId) external view returns (PoolKey memory);
    function tradingOpenedAt(uint256 launchId) external view returns (uint64);
}

interface IStandsHook {
    struct FeeRecord {
        address trader;
        uint64 at;
        bool buy;
        uint128 grossHype;
        uint128 projectFee;
        uint256 referral;
    }

    function factory() external view returns (address);
    function poolManager() external view returns (address);
    function feeCount(uint256 launchId) external view returns (uint256);
    function feeRecords(uint256 launchId, uint256 sequence) external view returns (FeeRecord memory);
    function projectDue(uint256 launchId) external view returns (uint256);
    function collectProjectFees(uint256 launchId) external returns (uint256 amount);
}
