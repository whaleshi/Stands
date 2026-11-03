import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RainbowKitProvider, getDefaultConfig, lightTheme } from '@rainbow-me/rainbowkit';
import { injectedWallet, bitgetWallet, binanceWallet, okxWallet, metaMaskWallet, rainbowWallet, walletConnectWallet } from '@rainbow-me/rainbowkit/wallets';
import { WagmiProvider } from 'wagmi';
import { defineChain, fallback, http } from 'viem';
import { runtime } from '../config/runtime';
import { useI18n } from '../hooks/useI18n';
import '@rainbow-me/rainbowkit/styles.css';
export const chain = defineChain({
  id: runtime.chainId || 1, name: runtime.chainName,
  nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  rpcUrls: { default: { http: runtime.rpcUrls } },
  ...(runtime.explorerUrl ? { blockExplorers: { default: { name: 'Explorer', url: runtime.explorerUrl } } } : {}),
});
export const web3Config = getDefaultConfig({
  appName: 'Stands.social',
  projectId: runtime.walletConnectProjectId,
  chains: [chain],
  wallets: runtime.walletConnectProjectId ? [
    { groupName: 'Installed', wallets: [bitgetWallet, binanceWallet, okxWallet] },
    { groupName: 'Popular', wallets: [metaMaskWallet, rainbowWallet, walletConnectWallet] },
  ] : [{ groupName: 'Installed', wallets: [injectedWallet] }],
  transports: { [chain.id]: fallback(runtime.rpcUrls.map(url => http(url, { timeout: 8000, retryCount: 1 }))) },
});
export default function Web3Provider({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient());
  const { language } = useI18n();
  return <WagmiProvider config={web3Config}><QueryClientProvider client={client}>
    <RainbowKitProvider locale={language === 'zh' ? 'zh-CN' : 'en-US'} theme={lightTheme({ accentColor: '#11120f', accentColorForeground: '#ffffff' })}>{children}</RainbowKitProvider>
  </QueryClientProvider></WagmiProvider>;
}
