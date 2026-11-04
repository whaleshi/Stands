import { encodeAbiParameters, parseAbi, parseAbiParameters, type Address } from 'viem';
import type { PoolKey } from './stands-client';

const poolKey = '(address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks)';
const exactInputSingle = parseAbiParameters(`(${poolKey} poolKey, bool zeroForOne, uint128 amountIn, uint128 amountOutMinimum, uint256 minHopPriceX36, bytes hookData)`);
const currencyAmount = parseAbiParameters('address currency, uint256 amount');
const actionsAndParameters = parseAbiParameters('bytes actions, bytes[] params');

export const universalRouterAbi = parseAbi(['function execute(bytes commands, bytes[] inputs, uint256 deadline) payable']);
export const v4QuoterAbi = parseAbi([
  `function quoteExactInputSingle((${poolKey} poolKey, bool zeroForOne, uint128 exactAmount, bytes hookData) params) returns (uint256 amountOut, uint256 gasEstimate)`,
]);
export const permit2Abi = parseAbi([
  'function allowance(address owner, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)',
  'function approve(address token, address spender, uint160 amount, uint48 expiration)',
]);
export const MAX_SWAP_AMOUNT = (1n << 127n) - 1n;

export function universalSwapInput(key: PoolKey, buy: boolean, amount: bigint, minimumOut: bigint) {
  if (amount <= 0n || amount > MAX_SWAP_AMOUNT || minimumOut <= 0n || minimumOut > MAX_SWAP_AMOUNT) throw new Error('amount');
  const inputCurrency: Address = buy ? key.currency0 : key.currency1;
  const outputCurrency: Address = buy ? key.currency1 : key.currency0;
  return encodeAbiParameters(actionsAndParameters, ['0x060c0f', [
    encodeAbiParameters(exactInputSingle, [{
      poolKey: key, zeroForOne: buy, amountIn: amount, amountOutMinimum: minimumOut, minHopPriceX36: 0n, hookData: '0x',
    }]),
    encodeAbiParameters(currencyAmount, [inputCurrency, amount]),
    encodeAbiParameters(currencyAmount, [outputCurrency, minimumOut]),
  ]]);
}
