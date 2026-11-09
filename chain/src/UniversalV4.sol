// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";

interface IUniversalRouter {
    function poolManager() external view returns (address);
    function msgSender() external view returns (address);
    function execute(bytes calldata commands, bytes[] calldata inputs, uint256 deadline) external payable;
}

library UniversalV4 {
    uint8 private constant V4_SWAP = 0x10;
    bytes1 internal constant BUYBACK = 0x01;
    bytes1 internal constant BUYBACK_QUOTE = 0x02;

    struct ExactInputSingle {
        PoolKey poolKey;
        bool zeroForOne;
        uint128 amountIn;
        uint128 amountOutMinimum;
        uint256 minHopPriceX36;
        bytes hookData;
    }

    error InvalidAmount();

    function buy(
        IUniversalRouter router,
        PoolKey memory key,
        uint256 amount,
        uint256 minimumOut,
        address recipient,
        uint256 deadline,
        bytes memory hookData
    ) internal {
        if (amount == 0 || amount > uint256(uint128(type(int128).max)) || minimumOut > type(uint128).max) {
            revert InvalidAmount();
        }
        bytes memory actions = abi.encodePacked(
            uint8(Actions.SWAP_EXACT_IN_SINGLE), uint8(Actions.SETTLE_ALL), uint8(Actions.TAKE)
        );
        bytes[] memory params = new bytes[](3);
        params[0] = abi.encode(ExactInputSingle(key, true, uint128(amount), uint128(minimumOut), 0, hookData));
        params[1] = abi.encode(key.currency0, amount);
        // Zero tells TAKE to send the entire positive delta.
        params[2] = abi.encode(key.currency1, recipient, uint256(0));
        bytes[] memory inputs = new bytes[](1);
        inputs[0] = abi.encode(actions, params);
        router.execute{value: amount}(abi.encodePacked(V4_SWAP), inputs, deadline);
    }
}
