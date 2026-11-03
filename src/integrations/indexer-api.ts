import { request } from './api';
import type { Token, Withdrawal } from '../domain';
// ayoo-style routing/envelopes; data is Stands-specific, not an AYOO token cast.
export const indexerApi = {
  launches: (chainId: number, { page = 1, limit = 20, query = '' } = {}) => request<{
    items: Token[]; nextCursor: string | null;
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  }>(`/api/launches/${chainId}?` + new URLSearchParams({ page: String(page), limit: String(limit), query })),
  launch: (chainId: number, token: string) => request<Token>(`/api/launches/${chainId}/${encodeURIComponent(token)}`),
  events: (chainId: number, token: string) => request<{ events: Token['trades']; nextCursor: string | null }>(`/api/launches/${chainId}/${encodeURIComponent(token)}/events`),
  walletLaunches: (chainId: number, address: string) => request<{ items: Token[] }>(`/api/wallets/${chainId}/${encodeURIComponent(address)}/launches`),
  walletFees: (chainId: number, address: string) => request<{ claims: Withdrawal[] }>(`/api/wallets/${chainId}/${encodeURIComponent(address)}/fees`),
  walletPositions: (chainId: number, address: string) => request<{ holdings: Record<string, number> }>(`/api/wallets/${chainId}/${encodeURIComponent(address)}/positions`),
};
