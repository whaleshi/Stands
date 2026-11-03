import type { ReactNode } from 'react';
import Web3Provider from './Web3Provider';
import LiveProduct from './LiveProductProvider';
export default function LiveProviders({ children }: { children: ReactNode }) {
  return <Web3Provider><LiveProduct>{children}</LiveProduct></Web3Provider>;
}
