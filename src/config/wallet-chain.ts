import {MULTICALL3_ADDRESS} from './multicall';
import { defineChain } from 'viem';
import { runtime, type RuntimeConfig } from './runtime';
// Public read fallbacks do not control an injected wallet's transaction relay.
// Advertise only the writable endpoint when adding this network to a wallet.
export const buildWalletChain = (config: RuntimeConfig) => defineChain({
  id: config.chainId || 1, name: config.chainName,
  nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  ...(config.chainId===99901?{contracts:{multicall3:{address:MULTICALL3_ADDRESS}}}:{}),
  rpcUrls: { default: { http: [config.walletRpcUrl] } },
  ...(config.explorerUrl ? {blockExplorers: {default: {name:'Explorer',url:config.explorerUrl}}} : {}),
});
export const walletChain = buildWalletChain(runtime);
