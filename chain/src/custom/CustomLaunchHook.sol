// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {BaseHook} from "@uniswap/v4-periphery/src/utils/BaseHook.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {BeforeSwapDelta, toBeforeSwapDelta} from "@uniswap/v4-core/src/types/BeforeSwapDelta.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {CustomLaunchFactory} from "./CustomLaunchFactory.sol";

/// @notice Pool-specific fees are booked as native claims; arbitrary treasuries are only called during payout.
contract CustomLaunchHook is BaseHook, ReentrancyGuard, IUnlockCallback {
    using PoolIdLibrary for PoolKey;
    using StateLibrary for IPoolManager;

    struct Pool {
        uint256 launchId;
        uint256 openingCap;
        address creator;
        address vault;
        address payable treasury;
        uint64 createdAt;
        uint16 buyBps;
        uint16 sellBps;
        uint16 projectBps;
        int24 upperTick;
        bool lpMinted;
    }

    struct FeeRecord {
        address trader; // Router locker on the canonical router, zero on unverified routers.
        uint64 at;
        bool buy;
        uint128 grossHype;
        uint128 projectFee;
        uint256 referral;
    }

    uint256 private constant BPS = 10000;
    bytes4 public constant REFERRAL_TAG = bytes4(keccak256("STANDS_V4_REFERRAL_V1"));
    CustomLaunchFactory public immutable factory;
    mapping(bytes32 => Pool) public pools;
    mapping(bytes32 => uint64) public tradingOpenedAt;
    mapping(bytes32 => mapping(address => uint256)) public openingBought;
    mapping(uint256 => uint256) public feeCount;
    mapping(uint256 => mapping(uint256 => FeeRecord)) public feeRecords;
    mapping(uint256 => uint256) public projectDue;
    uint256 public totalProjectDue;
    uint256 public buybackBudget;
    bool private releasing;

    error Unauthorized();
    error InvalidPool();
    error LiquidityLocked();
    error InvalidSwap();
    error TradingNotOpen();
    error TradingAlreadyOpen();
    error PartialFill();
    error OpeningCap();
    error UnbackedClaim();
    event TradeFees(
        uint256 indexed launchId,
        uint256 indexed sequence,
        bytes32 indexed poolId,
        address trader,
        bool buy,
        uint256 grossHype,
        uint256 fee,
        uint256 projectFee,
        uint256 buybackFee,
        uint256 referral
    );
    event ProjectPaid(uint256 indexed launchId, address indexed treasury, uint256 amount);
    event BuybackReleased(uint256 amount);

    constructor(IPoolManager manager_, CustomLaunchFactory factory_) BaseHook(manager_) {
        if (factory_.manager() != manager_) revert InvalidPool();
        factory = factory_;
    }

    function getHookPermissions() public pure override returns (Hooks.Permissions memory) {
        return
            Hooks.Permissions(true, false, true, false, true, false, true, true, true, false, true, true, false, false);
    }

    function registerPool(uint256 launchId, PoolKey calldata key) external {
        if (msg.sender != address(factory)) revert Unauthorized();
        CustomLaunchFactory.Launch memory launch = factory.getLaunch(launchId);
        bytes32 id = PoolId.unwrap(key.toId());
        if (
            launchId == 0 || pools[id].launchId != 0 || id != launch.poolId || launch.createdAt != block.timestamp
                || Currency.unwrap(key.currency0) != address(0) || Currency.unwrap(key.currency1) != launch.token
                || address(key.hooks) != address(this) || key.fee != 0 || key.tickSpacing != 60
        ) revert InvalidPool();
        pools[id] = Pool(
            launchId,
            launch.supply / 100,
            launch.creator,
            launch.vault,
            launch.treasury,
            launch.createdAt,
            launch.buyBps,
            launch.sellBps,
            launch.projectBps,
            launch.upperTick,
            false
        );
    }

    function openTrading(bytes32 id) external {
        if (msg.sender != address(factory)) revert Unauthorized();
        if (!pools[id].lpMinted) revert InvalidPool();
        if (tradingOpenedAt[id] != 0) revert TradingAlreadyOpen();
        tradingOpenedAt[id] = uint64(block.timestamp);
    }

    function _beforeInitialize(address sender, PoolKey calldata key, uint160 price)
        internal
        view
        override
        returns (bytes4)
    {
        Pool storage pool = pools[PoolId.unwrap(key.toId())];
        if (pool.launchId == 0 || sender != pool.vault || price != TickMath.getSqrtPriceAtTick(pool.upperTick)) {
            revert InvalidPool();
        }
        return this.beforeInitialize.selector;
    }

    function _beforeAddLiquidity(
        address sender,
        PoolKey calldata key,
        ModifyLiquidityParams calldata params,
        bytes calldata
    ) internal override returns (bytes4) {
        Pool storage pool = pools[PoolId.unwrap(key.toId())];
        if (
            sender != pool.vault || pool.lpMinted || params.tickLower != pool.upperTick - 103080
                || params.tickUpper != pool.upperTick || params.salt != bytes32(0) || params.liquidityDelta <= 0
        ) {
            revert LiquidityLocked();
        }
        pool.lpMinted = true;
        return this.beforeAddLiquidity.selector;
    }

    function _beforeRemoveLiquidity(address, PoolKey calldata, ModifyLiquidityParams calldata, bytes calldata)
        internal
        pure
        override
        returns (bytes4)
    {
        revert LiquidityLocked();
    }

    function _beforeDonate(address, PoolKey calldata, uint256, uint256, bytes calldata)
        internal
        pure
        override
        returns (bytes4)
    {
        revert LiquidityLocked();
    }

    function _beforeSwap(address, PoolKey calldata key, SwapParams calldata params, bytes calldata)
        internal
        view
        override
        returns (bytes4, BeforeSwapDelta, uint24)
    {
        PoolId id = key.toId();
        Pool storage pool = pools[PoolId.unwrap(id)];
        if (tradingOpenedAt[PoolId.unwrap(id)] == 0) revert TradingNotOpen();
        (,, uint24 protocolFee, uint24 lpFee) = poolManager.getSlot0(id);
        if (
            !pool.lpMinted || protocolFee != 0 || lpFee != 0 || params.amountSpecified == 0
                || params.amountSpecified < -int256(type(int128).max) || params.amountSpecified > type(int128).max
        ) {
            revert InvalidSwap();
        }
        uint256 fee = _specifiedFee(pool, params);
        return (this.beforeSwap.selector, toBeforeSwapDelta(_delta(fee), 0), 0);
    }

    function _afterSwap(
        address sender,
        PoolKey calldata key,
        SwapParams calldata params,
        BalanceDelta delta,
        bytes calldata data
    ) internal override returns (bytes4, int128) {
        bytes32 id = PoolId.unwrap(key.toId());
        Pool storage pool = pools[id];
        bool buy = params.zeroForOne;
        bool exactIn = params.amountSpecified < 0;
        int128 input = buy ? delta.amount0() : delta.amount1();
        int128 output = buy ? delta.amount1() : delta.amount0();
        if (input >= 0 || output <= 0) revert InvalidSwap();
        uint256 spent = uint256(-int256(input));
        uint256 received = uint256(uint128(output));
        uint256 specified = uint256(exactIn ? -params.amountSpecified : params.amountSpecified);
        uint256 beforeFee = _specifiedFee(pool, params);
        if (exactIn ? spent != specified - beforeFee : received != specified + beforeFee) revert PartialFill();
        if (buy && block.timestamp < uint256(tradingOpenedAt[id]) + 60 && tx.origin != pool.creator) {
            uint256 total = openingBought[id][tx.origin] + received;
            if (total > pool.openingCap) revert OpeningCap();
            openingBought[id][tx.origin] = total;
        }
        uint256 afterFee;
        if (buy != exactIn) {
            uint16 rate = buy ? pool.buyBps : pool.sellBps;
            afterFee = exactIn ? FullMath.mulDiv(received, rate, BPS) : _netFee(spent, rate);
        }
        uint256 fee = beforeFee + afterFee;
        if (fee != 0) _credit(pool, id, sender, data, buy, buy ? spent + fee : received, fee);
        return (this.afterSwap.selector, _delta(afterFee));
    }

    function _specifiedFee(Pool storage pool, SwapParams calldata params) private view returns (uint256) {
        bool exactIn = params.amountSpecified < 0;
        if (params.zeroForOne != exactIn) return 0;
        return exactIn
            ? FullMath.mulDiv(uint256(-params.amountSpecified), pool.buyBps, BPS)
            : _netFee(uint256(params.amountSpecified), pool.sellBps);
    }

    function _netFee(uint256 amount, uint16 rate) private pure returns (uint256) {
        return FullMath.mulDivRoundingUp(amount, rate, BPS - rate);
    }

    function _delta(uint256 amount) private pure returns (int128) {
        if (amount > uint256(uint128(type(int128).max))) revert InvalidSwap();
        return int128(int256(amount));
    }

    function _credit(
        Pool storage pool,
        bytes32 id,
        address sender,
        bytes calldata data,
        bool buy,
        uint256 gross,
        uint256 fee
    ) private {
        if (gross > type(uint128).max) revert InvalidSwap();
        address trader;
        uint256 referral;
        if (sender == address(factory.router())) {
            trader = factory.router().msgSender();
            if (trader == address(factory)) {
                trader = pool.creator;
            } else if (buy && data.length == 36 && bytes4(data[:4]) == REFERRAL_TAG) {
                referral = abi.decode(data[4:], (uint256));
            }
        }
        uint256 budget = FullMath.mulDiv(fee, BPS - pool.projectBps, BPS);
        uint256 project = fee - budget;
        uint256 launchId = pool.launchId;
        poolManager.mint(address(this), 0, fee);
        buybackBudget += budget;
        projectDue[launchId] += project;
        totalProjectDue += project;
        uint256 sequence = ++feeCount[launchId];
        feeRecords[launchId][sequence] =
            FeeRecord(trader, uint64(block.timestamp), buy, uint128(gross), uint128(project), referral);
        emit TradeFees(launchId, sequence, id, trader, buy, gross, fee, project, budget, referral);
    }

    function collectProjectFees(uint256 launchId) external nonReentrant returns (uint256 amount) {
        address payable treasury = factory.getLaunch(launchId).treasury;
        if (treasury == address(0)) revert InvalidPool();
        amount = projectDue[launchId];
        if (amount != 0) {
            projectDue[launchId] = 0;
            totalProjectDue -= amount;
            _release(treasury, amount);
        }
        emit ProjectPaid(launchId, treasury, amount);
    }

    function releaseBuyback(uint256 amount) external nonReentrant {
        if (msg.sender != factory.buyback() || amount == 0 || amount > buybackBudget) revert Unauthorized();
        buybackBudget -= amount;
        _release(msg.sender, amount);
        emit BuybackReleased(amount);
    }

    function solvent() external view returns (bool) {
        return poolManager.balanceOf(address(this), 0) >= totalProjectDue + buybackBudget;
    }

    function _release(address recipient, uint256 amount) private {
        if (poolManager.balanceOf(address(this), 0) < totalProjectDue + buybackBudget + amount) revert UnbackedClaim();
        releasing = true;
        poolManager.unlock(abi.encode(recipient, amount));
        releasing = false;
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(poolManager) || !releasing) revert Unauthorized();
        releasing = false;
        (address recipient, uint256 amount) = abi.decode(data, (address, uint256));
        poolManager.burn(address(this), 0, amount);
        poolManager.take(Currency.wrap(address(0)), recipient, amount);
        return "";
    }
}
