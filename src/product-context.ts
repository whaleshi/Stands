import { createContext } from 'react';
import type { Store } from './domain';
export const ProductContext = createContext<{
  store: Store; wallet: boolean; address: string; live: boolean; balanceReady: boolean;
  walletError: boolean; serviceError: string; indexerBlock: string | null; wrongChain: boolean;
  connect: () => void; disconnect: () => void; online: boolean; now: number;
  storageError: boolean; update: (change: (s: Store) => Store) => Store;
}>(null!);
