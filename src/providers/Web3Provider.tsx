import {MULTICALL_BATCH} from '../config/multicall';
import { type ReactNode } from 'react';
import { RainbowKitProvider, getDefaultConfig, lightTheme } from '@rainbow-me/rainbowkit';
import { injectedWallet, bitgetWallet, binanceWallet, okxWallet, metaMaskWallet, rainbowWallet, walletConnectWallet } from '@rainbow-me/rainbowkit/wallets';
import { WagmiProvider } from 'wagmi';
import { fallback, http } from 'viem';
import { runtime } from '../config/runtime';
import { useI18n } from '../hooks/useI18n';
import '@rainbow-me/rainbowkit/styles.css';
import { walletChain as chain } from '../config/wallet-chain';
export { walletChain as chain } from '../config/wallet-chain';
export const web3Config = getDefaultConfig({
  appName: 'Stands.social',
  batch:{multicall:MULTICALL_BATCH},
  projectId: runtime.walletConnectProjectId,
  chains: [chain],
  wallets: runtime.walletConnectProjectId ? [
    { groupName: 'Installed', wallets: [bitgetWallet, binanceWallet, okxWallet] },
    { groupName: 'Popular', wallets: [metaMaskWallet, rainbowWallet, walletConnectWallet] },
  ] : [{ groupName: 'Installed', wallets: [injectedWallet] }],
  transports: { [chain.id]: fallback(runtime.rpcUrls.map(url => http(url, { timeout: 8000, retryCount: 1 }))) },
});
export default function Web3Provider({ children }: { children: ReactNode }) {
  const { language } = useI18n();
  return <WagmiProvider config={web3Config}>
    <RainbowKitProvider locale={language === 'zh' ? 'zh-CN' : 'en-US'} theme={lightTheme({ accentColor: '#11120f', accentColorForeground: '#ffffff' })}>{children}</RainbowKitProvider>
  </WagmiProvider>;
}
