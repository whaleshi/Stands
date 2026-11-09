// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {IV4Quoter} from "@uniswap/v4-periphery/src/interfaces/IV4Quoter.sol";
import {IStandsAccess, IStandsFactory, IStandsBurnable, LaunchInfo} from "../interfaces/IStands.sol";
import {IUniversalRouter, UniversalV4} from "../UniversalV4.sol";
import {CustomLaunchHook} from "./CustomLaunchHook.sol";

interface IConfiguredPlatform {
    function platformInfo() external view returns (address token, uint256 launchId, uint64 createdAt, bytes32 poolId);
}

/// @notice Uses only the new launch fee budget and burns the existing configured STANDS token.
contract CustomLaunchBuyback is ReentrancyGuard {
    using StateLibrary for IPoolManager;

    struct AutoConfig {
        bool enabled;
        uint128 minAmount;
        uint128 maxAmount;
        uint16 maxImpactBps;
        uint16 slippageBps;
        uint32 minInterval;
        uint32 maxInterval;
    }

    uint256 private constant BPS = 10000;
    CustomLaunchHook public immutable feeVault;
    IStandsAccess public immutable access;
    IPoolManager public immutable manager;
    IUniversalRouter public immutable router;
    IV4Quoter public immutable quoter;
    address public immutable platformToken;
    bytes32 public immutable platformPoolId;
    uint16 public immutable platformBuyBps;
    uint64 public immutable platformCreatedAt;
    PoolKey private key;
    AutoConfig private config = AutoConfig(true, 0.05 ether, 2 ether, 200, 200, 180, 600);
    uint64 public configRevision = 1;
    uint64 public lastAutoAt;
    uint256 public totalSpent;
    uint256 public totalBurned;
    mapping(bytes32 => bool) public completedTasks;

    error Unauthorized();
    error InvalidConfig();
    error InvalidBuyback();
    error PriceImpactExceeded();
    event AutoConfigChanged(uint64 indexed revision, AutoConfig config);
    event BuybackBurned(
        bytes32 indexed task, bool automatic, uint256 hypeSpent, uint256 tokensBurned, uint64 configRevision
    );

    constructor(CustomLaunchHook hook_, IV4Quoter quoter_) {
        feeVault = hook_;
        access = hook_.factory().access();
        manager = hook_.poolManager();
        router = hook_.factory().router();
        quoter = quoter_;
        if (address(quoter_).code.length == 0) revert InvalidConfig();

        (address token, uint256 id, uint64 createdAt, bytes32 poolId) =
            IConfiguredPlatform(access.buyback()).platformInfo();
        IStandsFactory platformFactory = IStandsFactory(access.factory());
        if (token == address(0) || id == 0 || id != platformFactory.platformLaunchId()) revert InvalidConfig();
        LaunchInfo memory launch = platformFactory.getLaunch(id);
        PoolKey memory platformKey = platformFactory.poolKey(id);
        if (
            launch.token != token || launch.mode != 2 || launch.poolId != poolId
                || Currency.unwrap(platformKey.currency0) != address(0)
                || Currency.unwrap(platformKey.currency1) != token || address(platformKey.hooks) != access.hook()
                || platformKey.fee != 0 || PoolId.unwrap(PoolIdLibrary.toId(platformKey)) != poolId
        ) revert InvalidConfig();
        platformToken = token;
        platformPoolId = poolId;
        platformBuyBps = launch.buyBps;
        platformCreatedAt = createdAt;
        key = platformKey;
    }

    receive() external payable {
        if (msg.sender != address(manager)) revert Unauthorized();
    }

    function getAutoConfig() external view returns (AutoConfig memory current, uint64 revision) {
        return (config, configRevision);
    }

    function setAutoConfig(AutoConfig calldata next) external {
        if (msg.sender != access.owner()) revert Unauthorized();
        if (
            next.minAmount == 0 || next.maxAmount < next.minAmount || next.maxAmount > uint128(type(int128).max)
                || next.maxImpactBps > BPS || next.slippageBps >= BPS || next.minInterval < 60
                || next.maxInterval < next.minInterval || next.maxInterval > 1 days
        ) revert InvalidConfig();
        config = next;
        emit AutoConfigChanged(++configRevision, next);
    }

    function budget() external view returns (uint256) {
        return feeVault.buybackBudget();
    }

    /// @dev Spot comparison uses HYPE net of the existing STANDS pool's buy fee.
    function quote(uint256 amount) public returns (uint256 output, uint256 spotOut, uint256 impactBps) {
        if (amount == 0 || amount > uint128(type(int128).max)) revert InvalidBuyback();
        (uint160 sqrtPrice,,,) = manager.getSlot0(PoolId.wrap(platformPoolId));
        uint256 ratioX128 = FullMath.mulDiv(sqrtPrice, sqrtPrice, 1 << 64);
        uint256 net = amount - FullMath.mulDiv(amount, platformBuyBps, BPS);
        spotOut = FullMath.mulDiv(net, ratioX128, 1 << 128);
        (output,) = quoter.quoteExactInputSingle(IV4Quoter.QuoteExactSingleParams(key, true, uint128(amount), ""));
        impactBps = _impact(spotOut, output);
    }

    function executeAuto(bytes32 task, uint256 amount, uint256 quotedOut, uint64 revision, uint256 deadline)
        external
        nonReentrant
    {
        if (msg.sender != access.keeper()) revert Unauthorized();
        AutoConfig memory current = config;
        if (
            !current.enabled || revision != configRevision || amount < current.minAmount || amount > current.maxAmount
                || (lastAutoAt != 0 && block.timestamp < uint256(lastAutoAt) + current.minInterval)
        ) revert InvalidBuyback();
        (uint256 live, uint256 spot, uint256 impact) = quote(amount);
        if (impact > current.maxImpactBps) revert PriceImpactExceeded();
        uint256 minimum = FullMath.mulDiv(quotedOut, BPS - current.slippageBps, BPS);
        uint256 liveFloor = FullMath.mulDiv(live, BPS - current.slippageBps, BPS);
        if (minimum < liveFloor) revert InvalidBuyback();
        _execute(task, amount, minimum, deadline, spot, current.maxImpactBps, true);
        lastAutoAt = uint64(block.timestamp);
    }

    function executeManual(bytes32 task, uint256 amount, uint256 minimum, uint256 maxImpactBps, uint256 deadline)
        external
        nonReentrant
    {
        if (msg.sender != access.owner()) revert Unauthorized();
        (, uint256 spot, uint256 impact) = quote(amount);
        if (impact > maxImpactBps || maxImpactBps > BPS) revert PriceImpactExceeded();
        _execute(task, amount, minimum, deadline, spot, maxImpactBps, false);
    }

    function _execute(
        bytes32 task,
        uint256 amount,
        uint256 minimum,
        uint256 deadline,
        uint256 spot,
        uint256 maxImpact,
        bool automatic
    ) private {
        if (
            task == bytes32(0) || completedTasks[task] || minimum == 0 || deadline < block.timestamp
                || deadline > block.timestamp + 10 minutes || block.timestamp < uint256(platformCreatedAt) + 60
        ) {
            revert InvalidBuyback();
        }
        completedTasks[task] = true;
        uint256 nativeBefore = address(this).balance;
        feeVault.releaseBuyback(amount);
        if (address(this).balance != nativeBefore + amount) revert InvalidBuyback();
        IERC20 token = IERC20(platformToken);
        uint256 balanceBefore = token.balanceOf(address(this));
        UniversalV4.buy(router, key, amount, minimum, address(this), deadline, "");
        uint256 bought = token.balanceOf(address(this)) - balanceBefore;
        if (_impact(spot, bought) > maxImpact || bought < minimum) revert PriceImpactExceeded();
        uint256 supplyBefore = token.totalSupply();
        IStandsBurnable(platformToken).burn(bought);
        if (
            token.totalSupply() != supplyBefore - bought || token.balanceOf(address(this)) != balanceBefore
                || address(this).balance != nativeBefore
        ) revert InvalidBuyback();
        totalSpent += amount;
        totalBurned += bought;
        emit BuybackBurned(task, automatic, amount, bought, configRevision);
    }

    function _impact(uint256 spot, uint256 amount) private pure returns (uint256) {
        if (amount == 0) revert InvalidBuyback();
        return amount >= spot ? 0 : FullMath.mulDivRoundingUp(spot - amount, BPS, amount);
    }
}
