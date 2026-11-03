import { createContext } from 'react';
import type { Store } from '../lib/domain';
export const ProductContext = createContext<{
  store: Store; wallet: boolean; address: string; live: boolean; balanceReady: boolean;
  authenticated: boolean; authBusy: boolean; authError: string; xConfigured: boolean;
  login: () => Promise<unknown>; linkX: () => Promise<void>; unlinkX: () => Promise<void>;
  walletError: boolean; serviceError: string; indexerBlock: string | null; wrongChain: boolean;
  connect: () => void; disconnect: () => void; online: boolean; now: number;
  storageError: boolean; update: (change: (s: Store) => Store) => Store;
}>(null!);
