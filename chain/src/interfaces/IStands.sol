// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";

struct LaunchInfo {
    address token;
    address dev;
    address vault;
    bytes32 poolId;
    uint64 createdAt;
    uint256 targetXId;
    uint16 buyBps;
    uint16 sellBps;
    uint8 mode; // 0 self, 1 invitation, 2 platform
}

interface IStandsAccess {
    function owner() external view returns (address);
    function keeper() external view returns (address);
    function identitySigner() external view returns (address);
    function signerEpoch() external view returns (uint256);
    function platformWallet() external view returns (address payable);
    function platformWalletBefore(uint256 timestamp) external view returns (address payable);
    function newLaunchPaused() external view returns (bool);
    function identitySigningEnabled() external view returns (bool);
    function factory() external view returns (address);
    function hook() external view returns (address);
    function revenue() external view returns (address);
    function buyback() external view returns (address);
    function router() external view returns (address);
}

interface IStandsRevenue {
    function access() external view returns (IStandsAccess);
    function registerLaunch(uint256 id, address dev, uint256 targetXId, uint64 createdAt, uint8 mode) external;
    function creditFee(uint256 id, uint256 fee) external;
    function realize() external;
    function flushPlatform(address wallet) external returns (uint256 amount);
    function currentPlatformWallet() external view returns (address);
    function platformDue(address wallet) external view returns (uint256);
    function platformAccrued(address wallet) external view returns (uint256);
    function platformPaid(address wallet) external view returns (uint256);
    function totalPlatformAccrued() external view returns (uint256);
    function platformPayeeCount() external view returns (uint256);
    function platformPayeeAt(uint256 index) external view returns (address);
    function pendingPlatform() external view returns (uint256);
    function buybackBudget() external view returns (uint256);
    function availableBuybackBudget() external view returns (uint256);
    function buybackReceivable() external view returns (uint256);
    function releaseBuyback(uint256 amount) external;
    function settleExpired(uint256 id) external;
    function launchState(uint256 id)
        external
        view
        returns (
            address dev,
            uint256 targetXId,
            address recipientWallet,
            uint64 createdAt,
            uint64 endorsedAt,
            uint256 pendingReward,
            bool expiredSettled
        );
}

interface IStandsFactory {
    function launchCount() external view returns (uint256);
    function platformLaunchId() external view returns (uint256);
    function launchIdOfToken(address token) external view returns (uint256);
    function getLaunch(uint256 id) external view returns (LaunchInfo memory);
    function poolKey(uint256 id) external view returns (PoolKey memory);
}

interface IStandsTarget {
    function platformConfiguredAt() external view returns (uint64);
}

interface IStandsRouter {
    function quoteExactInput(PoolKey calldata key, bool buy, uint256 amount, uint160 limit, uint256 deadline)
        external
        returns (uint256 output, uint256 input, uint160 sqrtPriceAfter);
    function swap(PoolKey calldata key, bool buy, uint256 amount, uint256 minimumOut, uint160 limit, uint256 deadline)
        external
        payable
        returns (uint256 output);
}

interface IStandsLPVault {
    function initialLiquidity() external view returns (uint128);
}

interface IStandsBurnable {
    function burn(uint256 amount) external;
}
