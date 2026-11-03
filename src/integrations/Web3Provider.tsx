import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RainbowKitProvider, connectorsForWallets } from '@rainbow-me/rainbowkit';
import { bitgetWallet, binanceWallet, okxWallet, metaMaskWallet, rainbowWallet, walletConnectWallet } from '@rainbow-me/rainbowkit/wallets';
import { createConfig, WagmiProvider } from 'wagmi';
import { injected } from 'wagmi/connectors';
import { defineChain, fallback, http } from 'viem';
import { runtime } from './config';
import { useI18n } from '../i18n';
import '@rainbow-me/rainbowkit/styles.css';
export const chain = defineChain({
  id: runtime.chainId || 1, name: runtime.chainName,
  nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  rpcUrls: { default: { http: runtime.rpcUrls } },
  ...(runtime.explorerUrl ? { blockExplorers: { default: { name: 'Explorer', url: runtime.explorerUrl } } } : {}),
});
const connectors = runtime.walletConnectProjectId ? connectorsForWallets([
  { groupName: 'Installed', wallets: [bitgetWallet, binanceWallet, okxWallet] },
  { groupName: 'Popular', wallets: [metaMaskWallet, rainbowWallet, walletConnectWallet] },
], { appName: 'Stands.social', projectId: runtime.walletConnectProjectId }) : [injected()];
export const web3Config = createConfig({ chains: [chain], connectors,
  transports: { [chain.id]: fallback(runtime.rpcUrls.map(url => http(url, { timeout: 8000, retryCount: 1 }))) },
});
export default function Web3Provider({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient());
  const { language } = useI18n();
  return <WagmiProvider config={web3Config}><QueryClientProvider client={client}>
    <RainbowKitProvider locale={language === 'zh' ? 'zh-CN' : 'en-US'}>{children}</RainbowKitProvider>
  </QueryClientProvider></WagmiProvider>;
}
