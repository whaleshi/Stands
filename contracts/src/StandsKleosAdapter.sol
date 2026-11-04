// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IKleosAccess {
    function revenue() external view returns (address);
    function externalFeeCollectors(address collector) external view returns (bool);
}
interface IKleosRevenue {
    function creditExternalFee() external payable;
}
interface IKleosAsset {
    function balanceOf(address account) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}
interface IKleosWrappedHype {
    function withdraw(uint256 amount) external;
}
interface IKleosV3Launcher {
    struct Launch {
        address creator; uint64 createdAt; uint64 createdBlock; bool tokenIsToken0;
        uint16 creatorShareBps; uint16 buybackBps; uint64 windowEndsAt; address pool;
        uint256 positionId; int24 tickLower; int24 tickUpper; uint256 startMarketCap;
    }
    function getLaunch(address token) external view returns (Launch memory);
}
interface IKleosV3Factory {
    function getPool(address tokenA, address tokenB, uint24 fee) external view returns (address);
}
interface IKleosV3Pool {
    function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool);
    function liquidity() external view returns (uint128);
}
interface IKleosV3Router {
    struct ExactInputSingle {
        address tokenIn; address tokenOut; uint24 fee; address recipient;
        uint256 deadline; uint256 amountIn; uint256 amountOutMinimum; uint160 sqrtPriceLimitX96;
    }
    function exactInputSingle(ExactInputSingle calldata swap) external payable returns (uint256);
}
interface IKleosV4Launcher {
    struct Launch {
        address creator; uint64 createdAt; uint64 createdBlock; uint64 windowEndsAt;
        int24 tickLower; int24 tickUpper; uint128 liquidity; bytes32 poolId; uint256 startMarketCap;
    }
    struct Config {
        address quote; address hook; uint32 hookVersion; address[2] rewards; uint16[2] rewardBps;
    }
    function getLaunch(address token) external view returns (Launch memory);
    function launchConfigOf(address token) external view returns (Config memory);
}
interface IKleosPoolManager {
    function extsload(bytes32 slot) external view returns (bytes32);
}
interface IKleosV4Router {
    function buy(address token, uint256 minOut, address recipient, uint256 deadline)
        external payable returns (uint256);
    function sell(address token, uint256 input, uint256 minOut, address recipient, uint256 deadline)
        external returns (uint256);
}
interface IKleosV5Router {
    function buy(address token, uint24 hopFee, uint256 minOut, address recipient, uint256 deadline)
        external payable returns (uint256);
    function sell(address token, uint256 input, uint24 hopFee, uint256 minOut, address recipient, uint256 deadline)
        external returns (uint256);
}

/// @notice HYPE trades through the canonical launch pools of the pinned Kleos deployments.
contract StandsKleosAdapter {
    address private constant V3_CURRENT = 0x6E3AFDdc49f5D43858a1FDD48184426deD11029b;
    address private constant V3_LEGACY = 0x7700Cb672BbD853CF57e82Ea14C3ebBaAc3ec470;
    address private constant V3_FACTORY = 0x809ff79945FfFbf9B8Df33Bb3B62872CEB2efaF1;
    address private constant V3_ROUTER = 0x03c291D55Cc178B8Fc3e20607125b8F6e9D12687;
    address private constant WHYPE = 0x0269031ace34a7821e9D9980d087c35cE7c19EEF;
    address private constant KLEOS_MANAGER = 0xb308B5df891c300a5f5a5b8fdBC30108bA842490;
    address private constant UNI_MANAGER = 0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1;
    address private constant V4_LAUNCHER = 0x893217cBF5c054FD6EE56893B313a4b98C4403E4;
    address private constant V4_ROUTER = 0xbA0b2699A9d21a2a138C494db82DFD2fFce3344c;
    address private constant V4_HOOK = 0x0c835e6A51717a514144d95c7F0a1C640179E0Cc;
    address private constant V5_LAUNCHER = 0x1c24B6d08220c9584DF1e3D8A15AD7B0D9BC2E6A;
    address private constant V5_ROUTER = 0x15c7Ee481CE8c57461bC8620adC5Fb784374c240;
    address private constant V5_HOOK = 0x0fa71294c909b11A0b805df4763Ba576c69c2acC;
    address private constant V5_OLD_LAUNCHER = 0x2dA68edFF4588A77B55A829689C382F2acB39502;
    address private constant V5_OLD_ROUTER = 0xB15D5A0159Fc11BF1a1F9E383b0DE76440Ec6FC3;
    address private constant V5_OLD_HOOK = 0xD5068e7f4e2D70d5eFbaC6fD28A8407252E1EAcC;
    uint24 private constant V3_FEE = 10000;
    IKleosAccess public immutable access;
    IKleosRevenue public immutable revenue;
    bool private swapping;

    error InvalidConfiguration();
    error UnsupportedPool();
    error InvalidTrade();
    error UnexpectedSettlement();
    error NativePaymentFailed();

    event ExternalTrade(
        address indexed trader, address indexed token, bytes32 indexed poolId, bool buy,
        uint256 tokenAmount, uint256 grossHype, uint256 netHype, uint256 serviceFee
    );

    constructor(IKleosAccess controls) {
        if (block.chainid != 99901 || address(controls).code.length == 0) revert InvalidConfiguration();
        _verifyCode();
        address vault = controls.revenue();
        if (vault.code.length == 0) revert InvalidConfiguration();
        access = controls;
        revenue = IKleosRevenue(vault);
    }

    function _verifyCode() private view {
        if (
            V3_CURRENT.codehash != 0x8e445758f223c68628ccd2c5aa1130e22e58cbbfaf72bc879e171e2ab9db8ba7
            || V3_LEGACY.codehash != 0xf6206ec32518392592d6569380f74f4fdff82648be5716638d4796d11749c0cb
            || V3_FACTORY.codehash != 0x9971819e7de50153af82adb67632dea8733a0f572dd00956e3c64ada4cdb5807
            || V3_ROUTER.codehash != 0x88a1bb8e7b1bb4fd377089898508e863595591ab03db2bb21c3317aac427edbd
            || WHYPE.codehash != 0x23f3f981d15bf930aba7a686978ae5c6177a1701b02c967c8cce3fdb23bd6a3d
            || KLEOS_MANAGER.codehash != 0x3779ef18b25dc9becd6ccebb4f7363af0308349a73bc250e0e32bacccf95e774
            || UNI_MANAGER.codehash != 0xbb5fb2091cfd38e71f56d14a2b6b5e71a22ac2b8e5881faa422ccf92b40df7a1
            || V4_LAUNCHER.codehash != 0xf67ccaeff5c9b481a59772c9982004922f540e1799ba80d1c5779d3ff394c4bc
            || V4_ROUTER.codehash != 0xcbc29b253d37dc3e4c472c560d8130ad67c2a79f17143fd026d860325041a91e
            || V4_HOOK.codehash != 0xaf16a01031be47d7e640b63afd04fd8e6d5bc28d9711e83aca70734cc65b1633
            || V5_LAUNCHER.codehash != 0x570238f1099aa7a39ff554ca9067cad1b151fa08d7a68d299aa82ad35a52cfec
            || V5_ROUTER.codehash != 0x86f9cf11210563c48562f932c22e71c15dfa830ceb12b337fed3dddd720c7621
            || V5_HOOK.codehash != 0x5953588a651a4f7832020a4cc69be9db52ad0589713358b2413ed127ad6d0459
            || V5_OLD_LAUNCHER.codehash != 0x570238f1099aa7a39ff554ca9067cad1b151fa08d7a68d299aa82ad35a52cfec
            || V5_OLD_ROUTER.codehash != 0x18d69778937c39d428b8eed1e6ff053d39cdb3f4a85c889633f33b3edeab0e22
            || V5_OLD_HOOK.codehash != 0x8e43719af855137925a6e23aa7de68e5088043482d96c4e671b84a692fca3874
        ) revert InvalidConfiguration();
    }

    modifier nonReentrant() {
        if (swapping) revert InvalidTrade();
        swapping = true;
        _;
        swapping = false;
    }

    receive() external payable {
        if (!swapping || (msg.sender != WHYPE && msg.sender != V3_ROUTER && msg.sender != V4_ROUTER
            && msg.sender != V5_ROUTER && msg.sender != V5_OLD_ROUTER
            && msg.sender != KLEOS_MANAGER && msg.sender != UNI_MANAGER)) revert NativePaymentFailed();
    }

    /// @notice 1 is native V4, 2 is current native V5, 3 is older native V5 and 4 is WHYPE V3.
    function tradablePool(address token) public view returns (bytes32 poolId, uint8 kind, uint128 liquidity) {
        if (!_eligible(token)) return (0, 0, 0);
        for (uint8 version = 1; version <= 4; ++version) {
            (poolId, liquidity) = _pool(token, version);
            if (poolId != 0) return (poolId, version, liquidity);
        }
    }

    /// @notice Checks a catalogue's suggested route without trusting it or searching unrelated launchers.
    function marketPool(address token, uint8 kind) external view returns (bytes32 poolId, uint128 liquidity) {
        if (!_eligible(token) || kind < 1 || kind > 4) return (0, 0);
        return _pool(token, kind);
    }

    function _eligible(address token) private view returns (bool) {
        return token != WHYPE && token.code.length > 0 && access.externalFeeCollectors(address(this));
    }

    function _pool(address token, uint8 kind) private view returns (bytes32 poolId, uint128 liquidity) {
        if (kind == 4) {
            address pool = IKleosV3Factory(V3_FACTORY).getPool(token, WHYPE, V3_FEE);
            if (pool == address(0) || (!_isV3Launch(V3_CURRENT, token, pool) && !_isV3Launch(V3_LEGACY, token, pool))) {
                return (0, 0);
            }
            (uint160 price,,,,,,) = IKleosV3Pool(pool).slot0();
            liquidity = IKleosV3Pool(pool).liquidity();
            if (price == 0 || (liquidity == 0 && IKleosAsset(token).balanceOf(pool) == 0
                && IKleosAsset(WHYPE).balanceOf(pool) == 0)) return (0, 0);
            return (bytes32(uint256(uint160(pool))), liquidity);
        }

        (address launcher, address hook, address manager,) = _route(kind);
        IKleosV4Launcher.Launch memory launch;
        try IKleosV4Launcher(launcher).getLaunch(token) returns (IKleosV4Launcher.Launch memory found) {
            launch = found;
        } catch { return (0, 0); }
        if (launch.creator == address(0) || launch.liquidity == 0) return (0, 0);
        if (kind != 1) {
            try IKleosV4Launcher(launcher).launchConfigOf(token) returns (IKleosV4Launcher.Config memory config) {
                if (config.quote != address(0) || config.hook != hook) return (0, 0);
            } catch { return (0, 0); }
        }
        poolId = keccak256(abi.encode(address(0), token, uint24(0), int24(200), hook));
        if (poolId != launch.poolId) return (0, 0);
        bytes32 slot = keccak256(abi.encode(poolId, uint256(6)));
        if (uint160(uint256(IKleosPoolManager(manager).extsload(slot))) == 0) return (0, 0);
        return (poolId, launch.liquidity);
    }

    function _isV3Launch(address launcher, address token, address pool) private view returns (bool) {
        try IKleosV3Launcher(launcher).getLaunch(token) returns (IKleosV3Launcher.Launch memory launch) {
            return launch.creator != address(0) && launch.pool == pool;
        } catch { return false; }
    }

    function _route(uint8 kind) private pure returns (address launcher, address hook, address manager, address router) {
        if (kind == 1) return (V4_LAUNCHER, V4_HOOK, KLEOS_MANAGER, V4_ROUTER);
        if (kind == 2) return (V5_LAUNCHER, V5_HOOK, UNI_MANAGER, V5_ROUTER);
        return (V5_OLD_LAUNCHER, V5_OLD_HOOK, KLEOS_MANAGER, V5_OLD_ROUTER);
    }

    function buy(address token, uint256 minOut, uint256 deadline) external payable nonReentrant returns (uint256 output) {
        (bytes32 id, uint8 kind) = _tradePool(token, minOut, deadline);
        uint256 fee = _fee(msg.value);
        uint256 netHype = msg.value - fee;
        uint256 priorHype = address(this).balance - msg.value;
        uint256 priorTokens = IKleosAsset(token).balanceOf(msg.sender);
        if (kind == 4) {
            output = IKleosV3Router(V3_ROUTER).exactInputSingle{value: netHype}(
                IKleosV3Router.ExactInputSingle(WHYPE, token, V3_FEE, msg.sender, deadline, netHype, minOut, 0)
            );
        } else {
            (,,, address router) = _route(kind);
            output = kind == 1
                ? IKleosV4Router(router).buy{value: netHype}(token, minOut, msg.sender, deadline)
                : IKleosV5Router(router).buy{value: netHype}(token, 0, minOut, msg.sender, deadline);
        }
        if (output < minOut || IKleosAsset(token).balanceOf(msg.sender) != priorTokens + output
            || address(this).balance != priorHype + fee) revert UnexpectedSettlement();
        revenue.creditExternalFee{value: fee}();
        emit ExternalTrade(msg.sender, token, id, true, output, msg.value, netHype, fee);
    }

    function sell(address token, uint256 input, uint256 minOut, uint256 deadline)
        external nonReentrant returns (uint256 output)
    {
        (bytes32 id, uint8 kind) = _tradePool(token, minOut, deadline);
        if (input == 0) revert InvalidTrade();
        uint256 gross;
        {
            IKleosAsset asset = IKleosAsset(token);
            uint256 priorTokens = asset.balanceOf(address(this));
            uint256 priorHype = address(this).balance;
            if (!asset.transferFrom(msg.sender, address(this), input) || asset.balanceOf(address(this)) != priorTokens + input) {
                revert UnexpectedSettlement();
            }
            gross = _sell(token, input, minOut, deadline, kind);
            if (asset.balanceOf(address(this)) != priorTokens || address(this).balance != priorHype + gross) {
                revert UnexpectedSettlement();
            }
        }
        uint256 fee = _fee(gross);
        output = gross - fee;
        if (output < minOut) revert UnexpectedSettlement();
        revenue.creditExternalFee{value: fee}();
        (bool paid,) = msg.sender.call{value: output}("");
        if (!paid) revert NativePaymentFailed();
        emit ExternalTrade(msg.sender, token, id, false, input, gross, output, fee);
    }

    function _sell(address token, uint256 input, uint256 minOut, uint256 deadline, uint8 kind) private returns (uint256 gross) {
        (,,, address router) = _route(kind);
        if (kind == 4) router = V3_ROUTER;
        if (!IKleosAsset(token).approve(router, input)) revert UnexpectedSettlement();
        if (kind == 4) {
            uint256 priorWrapped = IKleosAsset(WHYPE).balanceOf(address(this));
            gross = IKleosV3Router(router).exactInputSingle(
                IKleosV3Router.ExactInputSingle(token, WHYPE, V3_FEE, address(this), deadline, input, minOut, 0)
            );
            if (IKleosAsset(WHYPE).balanceOf(address(this)) != priorWrapped + gross) revert UnexpectedSettlement();
            IKleosWrappedHype(WHYPE).withdraw(gross);
        } else {
            gross = kind == 1
                ? IKleosV4Router(router).sell(token, input, minOut, address(this), deadline)
                : IKleosV5Router(router).sell(token, input, 0, minOut, address(this), deadline);
        }
        if (!IKleosAsset(token).approve(router, 0)) revert UnexpectedSettlement();
    }

    function _tradePool(address token, uint256 minOut, uint256 deadline) private view returns (bytes32 id, uint8 kind) {
        if (minOut == 0 || deadline < block.timestamp) revert InvalidTrade();
        (id, kind,) = tradablePool(token);
        if (id == 0) revert UnsupportedPool();
    }

    function _fee(uint256 gross) private pure returns (uint256 fee) {
        fee = gross / 100;
        if (fee == 0) revert InvalidTrade();
    }
}
