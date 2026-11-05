// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IAscendAccess {
    function revenue() external view returns (address);
    function externalFeeCollectors(address collector) external view returns (bool);
}
interface IAscendRevenue {
    function creditExternalFee() external payable;
}
interface IAscendToken {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
}
interface IAscendWrappedHype {
    function deposit() external payable;
    function withdraw(uint256 amount) external;
}
interface IAscendPermit2 {
    function approve(address token, address spender, uint160 amount, uint48 expiration) external;
}
interface IAscendHook {
    function poolLaunchedAt(bytes32 poolId) external view returns (uint64);
}
interface IAscendStateView {
    function getSlot0(bytes32 poolId) external view returns (uint160, int24, uint24, uint24);
    function getLiquidity(bytes32 poolId) external view returns (uint128);
}
interface IAscendUniversalRouter {
    function poolManager() external view returns (address);
    function execute(bytes calldata commands, bytes[] calldata inputs, uint256 deadline) external payable;
}

/// @notice Exact-input Ascend WHYPE-pool swaps via the official Universal Router.
/// Stands' 1% HYPE fee is credited atomically to the existing Revenue contract.
contract StandsAscendAdapter {
    address public constant HOOK = 0xe0dEF4221b9840a610D4e7d55812a79A6431a8eC;
    address public constant WHYPE = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    address public constant MANAGER = 0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1;
    address public constant ROUTER = 0x1B341FDD55d56F8E08409A2C25DDFad93Eb03C1a;
    address public constant PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    address public constant STATE_VIEW = 0x27eD73aE0652fdCf71d6793412A7525f32bE9dfE;
    IAscendAccess public immutable access;
    IAscendRevenue public immutable revenue;
    bool private swapping;

    struct PoolKey {
        address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks;
    }
    struct ExactInputSingle {
        PoolKey poolKey; bool zeroForOne; uint128 amountIn;
        uint128 amountOutMinimum; uint256 minHopPriceX36; bytes hookData;
    }

    error InvalidConfiguration();
    error UnsupportedPool();
    error InvalidTrade();
    error UnexpectedSettlement();
    error NativePaymentFailed();

    event ExternalTrade(
        address indexed trader, address indexed token, bytes32 indexed poolId, bool buy,
        uint256 tokenAmount, uint256 grossHype, uint256 netHype, uint256 serviceFee
    );

    constructor(IAscendAccess controls) {
        if (block.chainid != 99901 || address(controls).code.length == 0
            || HOOK.codehash != 0x190f4d572cbca47e96519434e6c6dfd537ffd13ce9e5a657fa5fa120a4bad6f1
            || WHYPE.codehash != 0x5706be52f64875fee65a2cec0d80e47a23d8793cbe85d214b48445e2d05f5353
            || MANAGER.codehash != 0xbb5fb2091cfd38e71f56d14a2b6b5e71a22ac2b8e5881faa422ccf92b40df7a1
            || ROUTER.codehash != 0xa3b1ff66d689e45ddfb2f0ba861e5e681a476be3ced9c7376f1952c478dc9f53
            || PERMIT2.codehash != 0xecc8810a534829aab9326a3f868a21ed05f1c62b57dcc82429c8a78b3a27cfdc
            || STATE_VIEW.codehash != 0x213962cb8e24945a420ab6e609f9fee79a539472c952f12b8bfcbbbead5e8eba
            || IAscendUniversalRouter(ROUTER).poolManager() != MANAGER
        ) revert InvalidConfiguration();
        address vault = controls.revenue();
        if (vault.code.length == 0) revert InvalidConfiguration();
        access = controls;
        revenue = IAscendRevenue(vault);
    }

    modifier nonReentrant() {
        if (swapping) revert InvalidTrade();
        swapping = true;
        _;
        swapping = false;
    }
    receive() external payable {
        if (!swapping || msg.sender != WHYPE) revert NativePaymentFailed();
    }

    function poolKey(address token) public pure returns (PoolKey memory) {
        bool first = token < WHYPE;
        return PoolKey(first ? token : WHYPE, first ? WHYPE : token, 0x800000, 200, HOOK);
    }

    function tradablePool(address token) public view returns (bytes32 poolId, uint8 kind, uint128 liquidity) {
        if (token == WHYPE || token.code.length == 0 || !access.externalFeeCollectors(address(this))) return (0, 0, 0);
        poolId = keccak256(abi.encode(poolKey(token)));
        if (IAscendHook(HOOK).poolLaunchedAt(poolId) == 0) return (0, 0, 0);
        (uint160 price,,,) = IAscendStateView(STATE_VIEW).getSlot0(poolId);
        if (price == 0) return (0, 0, 0);
        return (poolId, 1, IAscendStateView(STATE_VIEW).getLiquidity(poolId));
    }

    function buy(address token, uint256 minimumOut, uint256 deadline)
        external payable nonReentrant returns (uint256 output)
    {
        bytes32 poolId = _tradePool(token, msg.value, minimumOut, deadline);
        uint256 fee = _fee(msg.value);
        uint256 input = msg.value - fee;
        uint256 previousHype = address(this).balance - msg.value;
        uint256 previousWrapped = IAscendToken(WHYPE).balanceOf(address(this));
        uint256 previousTokens = IAscendToken(token).balanceOf(address(this));
        IAscendWrappedHype(WHYPE).deposit{value: input}();
        _swap(token, true, input, minimumOut, deadline);
        output = IAscendToken(token).balanceOf(address(this)) - previousTokens;
        if (output < minimumOut || IAscendToken(WHYPE).balanceOf(address(this)) != previousWrapped
            || address(this).balance != previousHype + fee) revert UnexpectedSettlement();
        uint256 previousRecipient = IAscendToken(token).balanceOf(msg.sender);
        if (!IAscendToken(token).transfer(msg.sender, output)
            || IAscendToken(token).balanceOf(msg.sender) != previousRecipient + output
            || IAscendToken(token).balanceOf(address(this)) != previousTokens) revert UnexpectedSettlement();
        revenue.creditExternalFee{value: fee}();
        emit ExternalTrade(msg.sender, token, poolId, true, output, msg.value, input, fee);
    }

    function sell(address token, uint256 input, uint256 minimumOut, uint256 deadline)
        external nonReentrant returns (uint256 output)
    {
        bytes32 poolId = _tradePool(token, input, minimumOut, deadline);
        uint256 previousTokens = IAscendToken(token).balanceOf(address(this));
        uint256 previousWrapped = IAscendToken(WHYPE).balanceOf(address(this));
        uint256 previousHype = address(this).balance;
        if (!IAscendToken(token).transferFrom(msg.sender, address(this), input)
            || IAscendToken(token).balanceOf(address(this)) != previousTokens + input) revert UnexpectedSettlement();
        _swap(token, false, input, minimumOut, deadline);
        uint256 gross = IAscendToken(WHYPE).balanceOf(address(this)) - previousWrapped;
        uint256 fee = _fee(gross);
        output = gross - fee;
        if (output < minimumOut || IAscendToken(token).balanceOf(address(this)) != previousTokens) revert UnexpectedSettlement();
        IAscendWrappedHype(WHYPE).withdraw(gross);
        if (address(this).balance != previousHype + gross
            || IAscendToken(WHYPE).balanceOf(address(this)) != previousWrapped) revert UnexpectedSettlement();
        revenue.creditExternalFee{value: fee}();
        (bool paid,) = msg.sender.call{value: output}("");
        if (!paid) revert NativePaymentFailed();
        emit ExternalTrade(msg.sender, token, poolId, false, input, gross, output, fee);
    }

    function _swap(address token, bool isBuy, uint256 input, uint256 minimumOut, uint256 deadline) private {
        address currencyIn = isBuy ? WHYPE : token;
        address currencyOut = isBuy ? token : WHYPE;
        if (!IAscendToken(currencyIn).approve(PERMIT2, input)) revert UnexpectedSettlement();
        IAscendPermit2(PERMIT2).approve(currencyIn, ROUTER, uint160(input), uint48(deadline));
        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(ExactInputSingle(poolKey(token), currencyIn < currencyOut, uint128(input), uint128(minimumOut), 0, ""));
        params[1] = abi.encode(currencyIn, input);
        params[2] = abi.encode(currencyOut, address(this), uint256(0));
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(hex"060c0e", params); // exact input, SETTLE_ALL, TAKE
        IAscendUniversalRouter(ROUTER).execute(hex"10", inputs, deadline);
        IAscendPermit2(PERMIT2).approve(currencyIn, ROUTER, 0, 0);
        if (!IAscendToken(currencyIn).approve(PERMIT2, 0)) revert UnexpectedSettlement();
    }

    function _tradePool(address token, uint256 input, uint256 minimumOut, uint256 deadline) private view returns (bytes32 poolId) {
        if (input == 0 || input > uint256(uint128(type(int128).max)) || minimumOut == 0 || minimumOut > type(uint128).max
            || deadline < block.timestamp || deadline > type(uint48).max) revert InvalidTrade();
        (poolId,,) = tradablePool(token);
        if (poolId == 0) revert UnsupportedPool();
    }
    function _fee(uint256 amount) private pure returns (uint256 fee) {
        fee = amount / 100;
        if (fee == 0) revert InvalidTrade();
    }
}
