// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IRonsAccess {
    function revenue() external view returns (address);
    function externalFeeCollectors(address collector) external view returns (bool);
}

interface IRonsRevenue {
    function creditExternalFee() external payable;
}

interface IRonsPad {
    function poolOfToken(address token) external view returns (address);
    function buy(address token, uint256 input, uint256 minOut, address recipient, uint256 deadline)
        external payable returns (uint256);
    function sell(address token, uint256 input, uint256 minOut, address recipient, bool unwrap, uint256 deadline)
        external returns (uint256);
}

interface IRonsV3Factory {
    function getPool(address tokenA, address tokenB, uint24 fee) external view returns (address);
}

interface IRonsV3Pool {
    function token0() external view returns (address);
    function token1() external view returns (address);
    function fee() external view returns (uint24);
    function liquidity() external view returns (uint128);
    function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool);
}

interface IRonsToken {
    function balanceOf(address account) external view returns (uint256);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
}

/// @notice Trades through the launchpad's own registered WHYPE pool and preserves its fee distribution.
contract StandsRonspadAdapter {
    address public constant PAD = 0x371811b06bd66c93b46F2F1FfD45b65455A2D2a2;
    address public constant V3_FACTORY = 0x24e21E3F2b0bB0C166ec3EAFf1e615aB14cDD85F;
    address public constant WHYPE = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    IRonsAccess public immutable access;
    IRonsRevenue public immutable revenue;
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

    constructor(IRonsAccess controls) {
        if (block.chainid != 99901 || address(controls).code.length == 0
            || PAD.codehash != 0xe192bcdaf0c377b0d86ba583a8f3dd47c0b0ee941951404119107163eee547dd
            || V3_FACTORY.codehash != 0x313eecf59e5b30b5b2b947e489d0e171778475f5acb4da089ef18f3c755b975d
            || WHYPE.codehash != 0x5706be52f64875fee65a2cec0d80e47a23d8793cbe85d214b48445e2d05f5353) {
            revert InvalidConfiguration();
        }
        address vault = controls.revenue();
        if (vault.code.length == 0) revert InvalidConfiguration();
        access = controls;
        revenue = IRonsRevenue(vault);
    }

    modifier nonReentrant() {
        if (swapping) revert InvalidTrade();
        swapping = true;
        _;
        swapping = false;
    }

    receive() external payable {
        if (!swapping || msg.sender != PAD) revert NativePaymentFailed();
    }

    function tradablePool(address token) public view returns (bytes32 poolId, uint8 kind, uint128 liquidity) {
        if (token == WHYPE || token.code.length == 0 || !access.externalFeeCollectors(address(this))) return (0, 0, 0);
        address pool = IRonsPad(PAD).poolOfToken(token);
        if (pool == address(0)) return (0, 0, 0);
        IRonsV3Pool v3 = IRonsV3Pool(pool);
        address first = token < WHYPE ? token : WHYPE;
        address second = token < WHYPE ? WHYPE : token;
        if (v3.token0() != first || v3.token1() != second
            || IRonsV3Factory(V3_FACTORY).getPool(first, second, v3.fee()) != pool) return (0, 0, 0);
        (uint160 price,,,,,,) = v3.slot0();
        if (price == 0) return (0, 0, 0);
        liquidity = v3.liquidity();
        // A funded launch position can start just outside the active tick.
        if (liquidity == 0 && IRonsToken(token).balanceOf(pool) == 0 && IRonsToken(WHYPE).balanceOf(pool) == 0) {
            return (0, 0, 0);
        }
        return (bytes32(uint256(uint160(pool))), 4, liquidity);
    }

    function buy(address token, uint256 minTokensOut, uint256 deadline)
        external payable nonReentrant returns (uint256 output)
    {
        bytes32 poolId = _tradePool(token, minTokensOut, deadline);
        uint256 fee = _fee(msg.value);
        uint256 netHype = msg.value - fee;
        uint256 priorHype = address(this).balance - msg.value;
        uint256 priorTokens = IRonsToken(token).balanceOf(msg.sender);
        output = IRonsPad(PAD).buy{value: netHype}(token, netHype, minTokensOut, msg.sender, deadline);
        if (output < minTokensOut || IRonsToken(token).balanceOf(msg.sender) != priorTokens + output
            || address(this).balance != priorHype + fee) revert UnexpectedSettlement();
        revenue.creditExternalFee{value: fee}();
        emit ExternalTrade(msg.sender, token, poolId, true, output, msg.value, netHype, fee);
    }

    function sell(address token, uint256 input, uint256 minHypeOut, uint256 deadline)
        external nonReentrant returns (uint256 output)
    {
        bytes32 poolId = _tradePool(token, minHypeOut, deadline);
        if (input == 0) revert InvalidTrade();
        IRonsToken asset = IRonsToken(token);
        uint256 priorTokens = asset.balanceOf(address(this));
        uint256 priorHype = address(this).balance;
        if (!asset.transferFrom(msg.sender, address(this), input) || asset.balanceOf(address(this)) != priorTokens + input
            || !asset.approve(PAD, input)) revert UnexpectedSettlement();
        uint256 grossHype = IRonsPad(PAD).sell(token, input, minHypeOut, address(this), true, deadline);
        if (!asset.approve(PAD, 0) || asset.balanceOf(address(this)) != priorTokens
            || address(this).balance != priorHype + grossHype) revert UnexpectedSettlement();
        uint256 fee = _fee(grossHype);
        output = grossHype - fee;
        if (output < minHypeOut) revert UnexpectedSettlement();
        revenue.creditExternalFee{value: fee}();
        (bool paid,) = msg.sender.call{value: output}("");
        if (!paid) revert NativePaymentFailed();
        emit ExternalTrade(msg.sender, token, poolId, false, input, grossHype, output, fee);
    }

    function _tradePool(address token, uint256 minOut, uint256 deadline) private view returns (bytes32 id) {
        if (minOut == 0 || deadline < block.timestamp) revert InvalidTrade();
        (id,,) = tradablePool(token);
        if (id == 0) revert UnsupportedPool();
    }

    function _fee(uint256 gross) private pure returns (uint256 fee) {
        fee = gross / 100;
        if (fee == 0) revert InvalidTrade();
    }
}
