import type { Identity } from './domain';
import { runtime } from '../config/runtime';
export class ApiError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
// Same /api normalization as ayoo/lib/api.ts. All business requests go through here.
export function buildApiUrl(path: string, base = runtime.apiUrl) {
  const root = base.replace(/\/+$/, '');
  const route = '/' + path.replace(/^\/+/, '');
  return root.endsWith('/api') && (route === '/api' || route.startsWith('/api/'))
    ? root + route.slice(4) : root + route;
}
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  const timeout = AbortSignal.timeout(10_000);
  const response = await fetch(buildApiUrl(path), {
    ...options, headers,
    signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout, cache: 'no-store',
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success === false) throw new ApiError(response.status, body?.error?.code || 'apiUnavailable');
  if (!body || body.success !== true || !('data' in body)) throw new ApiError(502, 'invalidResponse');
  return body.data as T;
}
export type IndexerHealth = { chainId: number; deploymentId: string; indexedBlock: string | null; updatedAt: string | null; projectionReady: boolean };
export type IndexedEvent = { blockNumber: string; transactionHash: string; logIndex: number; address: string; eventName: string | null; args: unknown };
export const api = {
  xUser: (username: string, signal?: AbortSignal) => request<Identity>('/api/x/users?username=' + encodeURIComponent(username), { signal }),
  health: (signal?: AbortSignal) => request<IndexerHealth>('/api/health', { signal }),
  snapshot: (address?: string, signal?: AbortSignal) => request<unknown>('/api/snapshot' + (address ? '?address=' + encodeURIComponent(address) : ''), { signal }),
  events: (address?: string, before?: string) => {
    const query = new URLSearchParams();
    if (address) query.set('address', address);
    if (before) query.set('before', before);
    return request<{ items: IndexedEvent[]; nextCursor: string | null }>('/api/events?' + query);
  },
};
