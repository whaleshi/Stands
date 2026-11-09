// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {LiquidityAmounts} from "@uniswap/v4-periphery/src/libraries/LiquidityAmounts.sol";
import {IStandsAccess} from "../interfaces/IStands.sol";
import {IUniversalRouter, UniversalV4} from "../UniversalV4.sol";

interface ICustomLaunchHook {
    function factory() external view returns (address);
    function poolManager() external view returns (IPoolManager);
    function registerPool(uint256 launchId, PoolKey calldata key) external;
    function openTrading(bytes32 poolId) external;
    function tradingOpenedAt(bytes32 poolId) external view returns (uint64);
}

interface ICustomBurnExecutor {
    function feeVault() external view returns (address);
    function access() external view returns (IStandsAccess);
}

contract CustomLaunchToken is ERC20Burnable {
    constructor(string memory name_, string memory symbol_, uint256 supply, address vault) ERC20(name_, symbol_) {
        _mint(vault, supply);
    }
}

/// @notice The creation position and the mint rounding remainder are permanently locked.
contract CustomLaunchLP is IUnlockCallback {
    IPoolManager private immutable manager;
    address private immutable factory;
    IHooks private immutable hook;
    int24 public immutable lowerTick;
    int24 public immutable upperTick;
    uint128 public initialLiquidity;
    uint256 public initialDeposited;
    uint256 public roundingDust;
    CustomLaunchToken public token;
    bool private unlocking;

    error InvalidPosition();

    constructor(IPoolManager manager_, IHooks hook_, int24 upperTick_) {
        manager = manager_;
        factory = msg.sender;
        hook = hook_;
        upperTick = upperTick_;
        lowerTick = upperTick_ - 103080;
    }

    function key(address token_) public view returns (PoolKey memory) {
        return PoolKey(Currency.wrap(address(0)), Currency.wrap(token_), 0, 60, hook);
    }

    function launch(CustomLaunchToken token_) external {
        if (msg.sender != factory || address(token) != address(0)) revert InvalidPosition();
        token = token_;
        PoolKey memory pool = key(address(token_));
        uint160 upper = TickMath.getSqrtPriceAtTick(upperTick);
        uint256 supply = token_.totalSupply();
        initialLiquidity =
            LiquidityAmounts.getLiquidityForAmount1(TickMath.getSqrtPriceAtTick(lowerTick), upper, supply);
        if (initialLiquidity == 0) revert InvalidPosition();
        manager.initialize(pool, upper);
        unlocking = true;
        manager.unlock("");
        unlocking = false;
        roundingDust = token_.balanceOf(address(this));
        initialDeposited = supply - roundingDust;
        if (initialDeposited == 0) revert InvalidPosition();
    }

    function unlockCallback(bytes calldata) external returns (bytes memory) {
        if (msg.sender != address(manager) || !unlocking) revert InvalidPosition();
        PoolKey memory pool = key(address(token));
        (BalanceDelta delta,) = manager.modifyLiquidity(
            pool, ModifyLiquidityParams(lowerTick, upperTick, int256(uint256(initialLiquidity)), bytes32(0)), ""
        );
        if (delta.amount0() != 0 || delta.amount1() >= 0) revert InvalidPosition();
        uint256 amount = uint256(-int256(delta.amount1()));
        manager.sync(pool.currency1);
        if (!token.transfer(address(manager), amount) || manager.settle() != amount) revert InvalidPosition();
        return "";
    }
}

contract CustomLaunchFactory is ReentrancyGuard {
    using PoolIdLibrary for PoolKey;

    struct LaunchConfig {
        string name;
        string symbol;
        string metadataURI;
        uint256 wholeSupply;
        address payable treasury;
        uint16 buyBps;
        uint16 sellBps;
        uint16 projectBps;
    }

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

    uint256 public constant TARGET_FDV = 60 ether;
    uint256 public constant MAX_WHOLE_SUPPLY = uint256(uint128(type(int128).max)) / 1 ether;
    IStandsAccess public immutable access;
    IPoolManager public immutable manager;
    IUniversalRouter public immutable router;
    ICustomLaunchHook public hook;
    address public buyback;
    bool public publicCreation;
    bool public paused;
    uint256 public launchCount;
    mapping(address => bool) public allowlisted;
    mapping(address => uint256) public launchIdOfToken;
    mapping(uint256 => string) public metadataURIOf;
    mapping(uint256 => Launch) private launches;

    error Unauthorized();
    error InvalidLaunch();
    event CreatorAccessChanged(address indexed creator, bool allowed);
    event PublicCreationEnabled();
    event CreationPauseChanged(bool paused);
    event ModulesBound(address indexed hook, address indexed buyback);
    event LaunchCreated(
        uint256 indexed launchId,
        address indexed token,
        address indexed creator,
        address vault,
        address treasury,
        bytes32 poolId,
        uint256 supply,
        uint16 buyBps,
        uint16 sellBps,
        uint16 projectBps,
        int24 upperTick,
        string metadataURI
    );
    event CreationBuy(uint256 indexed launchId, uint256 hypeSpent, uint256 tokensReceived);
    event TradingOpened(uint256 indexed launchId, address indexed creator, uint64 openedAt);

    constructor(IStandsAccess access_, IPoolManager manager_) {
        access = access_;
        manager = manager_;
        router = IUniversalRouter(access_.router());
        if (router.poolManager() != address(manager_)) revert InvalidLaunch();
        allowlisted[access_.owner()] = true;
        emit CreatorAccessChanged(access_.owner(), true);
    }

    modifier onlyOwner() {
        if (msg.sender != access.owner()) revert Unauthorized();
        _;
    }

    function bindModules(ICustomLaunchHook hook_, ICustomBurnExecutor buyback_) external onlyOwner {
        if (
            address(hook) != address(0) || hook_.factory() != address(this) || hook_.poolManager() != manager
                || buyback_.feeVault() != address(hook_) || buyback_.access() != access
        ) revert InvalidLaunch();
        hook = hook_;
        buyback = address(buyback_);
        emit ModulesBound(address(hook_), address(buyback_));
    }

    function setCreator(address creator, bool allowed) external onlyOwner {
        if (creator == address(0)) revert InvalidLaunch();
        allowlisted[creator] = allowed;
        emit CreatorAccessChanged(creator, allowed);
    }

    function openCreation() external onlyOwner {
        if (publicCreation) revert InvalidLaunch();
        publicCreation = true;
        emit PublicCreationEnabled();
    }

    function setPaused(bool value) external onlyOwner {
        paused = value;
        emit CreationPauseChanged(value);
    }

    function canCreate(address creator) public view returns (bool) {
        return creator != address(0) && address(hook) != address(0) && !paused && !access.newLaunchPaused()
            && (publicCreation || allowlisted[creator]);
    }

    function getLaunch(uint256 id) external view returns (Launch memory) {
        return launches[id];
    }

    function poolKey(uint256 id) external view returns (PoolKey memory) {
        Launch storage launch = launches[id];
        if (launch.token == address(0)) revert InvalidLaunch();
        return CustomLaunchLP(launch.vault).key(launch.token);
    }

    function openingPrice(uint256 wholeSupply) public pure returns (int24 upperTick, uint160 sqrtPriceX96) {
        if (wholeSupply == 0 || wholeSupply > MAX_WHOLE_SUPPLY) revert InvalidLaunch();
        uint160 target = uint160(Math.sqrt(FullMath.mulDiv(wholeSupply * 1 ether, 1 << 192, TARGET_FDV)));
        int24 tick = TickMath.getTickAtSqrtPrice(target);
        int24 lower = tick - tick % 60;
        if (tick < 0 && tick % 60 != 0) lower -= 60;
        upperTick = target >= TickMath.getSqrtPriceAtTick(lower + 30) ? lower + 60 : lower;
        sqrtPriceX96 = TickMath.getSqrtPriceAtTick(upperTick);
    }

    function create(LaunchConfig calldata config, uint128 minimumOut, uint256 deadline)
        external
        payable
        nonReentrant
        returns (uint256 id, address token)
    {
        (id, token) = _create(config, deadline);
        _openAndBuy(id, launches[id], minimumOut, deadline);
    }

    function createPending(LaunchConfig calldata config, uint256 deadline)
        external
        nonReentrant
        returns (uint256 id, address token)
    {
        return _create(config, deadline);
    }

    function tradingOpenedAt(uint256 id) external view returns (uint64) {
        return hook.tradingOpenedAt(launches[id].poolId);
    }

    function openTrading(uint256 id, uint128 minimumOut, uint256 deadline) external payable nonReentrant {
        Launch storage launch = launches[id];
        if (launch.creator != msg.sender) revert Unauthorized();
        _openAndBuy(id, launch, minimumOut, deadline);
    }

    function _create(LaunchConfig calldata config, uint256 deadline) private returns (uint256 id, address token) {
        if (!canCreate(msg.sender)) revert Unauthorized();
        bytes calldata uri = bytes(config.metadataURI);
        if (
            block.timestamp > deadline || bytes(config.name).length == 0 || bytes(config.name).length > 160
                || bytes(config.symbol).length == 0 || bytes(config.symbol).length > 24 || uri.length <= 7
                || uri.length > 512 || bytes7(uri) != "ipfs://" || config.treasury == address(0)
                || config.treasury == address(hook) || config.treasury == buyback || config.treasury == address(manager)
                || config.treasury == address(this) || !_validFee(config.buyBps) || !_validFee(config.sellBps)
                || config.projectBps > 10000
        ) revert InvalidLaunch();

        (int24 upperTick,) = openingPrice(config.wholeSupply);
        uint256 supply = config.wholeSupply * 1 ether;
        CustomLaunchLP vault = new CustomLaunchLP(manager, IHooks(address(hook)), upperTick);
        CustomLaunchToken created = new CustomLaunchToken(config.name, config.symbol, supply, address(vault));
        token = address(created);
        PoolKey memory key = vault.key(token);
        id = ++launchCount;
        bytes32 poolId = PoolId.unwrap(key.toId());
        launches[id] = Launch(
            token,
            msg.sender,
            address(vault),
            config.treasury,
            poolId,
            supply,
            uint64(block.timestamp),
            config.buyBps,
            config.sellBps,
            config.projectBps,
            upperTick
        );
        launchIdOfToken[token] = id;
        metadataURIOf[id] = config.metadataURI;
        hook.registerPool(id, key);
        vault.launch(created);
        emit LaunchCreated(
            id,
            token,
            msg.sender,
            address(vault),
            config.treasury,
            poolId,
            supply,
            config.buyBps,
            config.sellBps,
            config.projectBps,
            upperTick,
            config.metadataURI
        );
    }

    function _openAndBuy(uint256 id, Launch storage launch, uint128 minimumOut, uint256 deadline) private {
        if (block.timestamp > deadline || (msg.value == 0 ? minimumOut != 0 : minimumOut == 0)) {
            revert InvalidLaunch();
        }
        hook.openTrading(launch.poolId);
        emit TradingOpened(id, launch.creator, uint64(block.timestamp));
        if (msg.value == 0) return;
        CustomLaunchToken token = CustomLaunchToken(launch.token);
        uint256 before = token.balanceOf(launch.creator);
        PoolKey memory key = CustomLaunchLP(launch.vault).key(launch.token);
        UniversalV4.buy(router, key, msg.value, minimumOut, launch.creator, deadline, "");
        uint256 received = token.balanceOf(launch.creator) - before;
        if (received < minimumOut) revert InvalidLaunch();
        emit CreationBuy(id, msg.value, received);
    }

    function _validFee(uint16 bps) private pure returns (bool) {
        return bps >= 100 && bps <= 1000 && bps % 100 == 0;
    }
}
