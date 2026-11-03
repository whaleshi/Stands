import type {TokenSummary} from '../lib/token-api-types';
import type { Endorsement } from '../lib/contracts';
import { createContext } from 'react';
import type { Store } from '../lib/domain';
export const ProductContext = createContext<{
  summaries?:TokenSummary[]; store: Store; wallet: boolean; address: string; live: boolean; balanceReady: boolean; balanceExact?: string;
  authenticated: boolean; authBusy: boolean; authError: string; xConfigured: boolean;
  login: () => Promise<unknown>; linkX: () => Promise<void>; unlinkX: () => Promise<void>;
  walletError: boolean; serviceError: string; indexerBlock: string | null; wrongChain: boolean;
  connect: () => void; disconnect: () => void; online: boolean; now: number;
  issueEndorsement?: (launchId: string) => Promise<{payload:Endorsement;signature:`0x${string}`} >;
  refresh?: (minimumBlock?: bigint, tokenAddress?:string) => Promise<Store>;
  storageError: boolean; update: (change: (s: Store) => Store) => Store;
}>(null!);
