import { request } from './api';
import type { Identity } from '../domain';
export type WalletSession = { authenticated: boolean; address?: string; chainId?: number; csrfToken?: string; xConfigured: boolean; identity?: Identity; signedInAt?: string };
const post = <T>(path: string, data: unknown, csrfToken?: string) => request<T>(path, {
  method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) }, body: JSON.stringify(data),
});
export const authApi = {
  session: (signal?: AbortSignal) => request<WalletSession>('/api/auth/session', { signal, credentials: 'same-origin' }),
  nonce: (address: string) => post<{ message: string }>('/api/auth/nonce', { address }),
  verify: (message: string, signature: string) => post<WalletSession>('/api/auth/verify', { message, signature }),
  logout: (csrfToken: string) => post<null>('/api/auth/logout', {}, csrfToken),
  startX: (csrfToken: string) => post<{ url: string }>('/api/auth/x/start', { popup: true }, csrfToken),
  unlinkX: (csrfToken: string) => post<WalletSession>('/api/auth/x/unlink', {}, csrfToken),
};
