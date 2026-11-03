import { useWalletAuth } from '../hooks/useWalletAuth';
import { useEffect, useState, type ReactNode } from 'react';
import { useAccount, useBalance, useDisconnect } from 'wagmi';
import { useChainModal, useConnectModal } from '@rainbow-me/rainbowkit';
import { formatEther } from 'viem';
import { ProductContext } from '../stores/product-context';
import { ProductError, type Store } from '../lib/domain';
import { api, type IndexerHealth } from '../lib/api';
import { runtime } from '../config/runtime';
import { validLiveSnapshot } from '../lib/snapshot';
const blank = (): Store => ({ version: 2, revision: 0, tokens: [], balance: 0, holdings: {}, withdrawals: [], events: [] });
export default function LiveProduct({ children }: { children: ReactNode }) {
  const account = useAccount(), { disconnect } = useDisconnect(), { openConnectModal } = useConnectModal();
  const auth = useWalletAuth(account.address);
  const { openChainModal } = useChainModal();
  const { data: balance } = useBalance({ address: account.address, chainId: runtime.chainId, query: { refetchInterval: 15000 } });
  const [store, setStore] = useState(blank), [now, setNow] = useState(Date.now());
  const [online, setOnline] = useState(navigator.onLine), [serviceError, setServiceError] = useState(''), [health, setHealth] = useState<IndexerHealth>();
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000), connection = () => setOnline(navigator.onLine);
    window.addEventListener('online', connection); window.addEventListener('offline', connection);
    return () => { clearInterval(id); window.removeEventListener('online', connection); window.removeEventListener('offline', connection); };
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    setStore(blank()); setServiceError('loading'); setHealth(undefined);
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const nextHealth = await api.health(abort.signal);
        if (nextHealth.chainId !== runtime.chainId) throw new Error('chainMismatch');
        if (!abort.signal.aborted) setHealth(nextHealth);
        if (!nextHealth.projectionReady) throw new Error('protocolNotConfigured');
        const next = await api.snapshot(account.address, abort.signal);
        if (!validLiveSnapshot(next)) throw new Error('invalidResponse');
        if (!abort.signal.aborted) { setStore(next); setServiceError(''); }
      } catch (error) {
        if (!abort.signal.aborted) { setStore(blank()); setServiceError(error instanceof Error ? error.message : 'serviceUnavailable'); }
      } finally { if (!abort.signal.aborted) timer = setTimeout(refresh, 10000); }
    }
    void refresh();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [account.address, online]);
  const wrongChain = account.isConnected && account.chainId !== runtime.chainId;
  return <ProductContext.Provider value={{ store: { ...store, identity: auth.identity, payoutWallet: auth.authenticated ? account.address : undefined, balance: balance ? Number(formatEther(balance.value)) : 0 },
    authenticated: auth.authenticated, authBusy: auth.busy, authError: auth.error, xConfigured: auth.xConfigured, login: auth.login, linkX: auth.linkX, unlinkX: auth.unlinkX,
    wallet: account.isConnected, address: account.address || '', live: true, balanceReady: !!balance, walletError: false, serviceError,
    indexerBlock: health?.indexedBlock ?? null, wrongChain, now, online, storageError: false,
    connect: () => {
      if (!account.isConnected) openConnectModal?.();
      else if (wrongChain) openChainModal?.();
    },
    disconnect: () => { void auth.logout().catch(() => {}); disconnect(); setStore(blank()); },
    update: () => { throw new ProductError('protocolNotConfigured'); },
  }}>{children}</ProductContext.Provider>;
}
