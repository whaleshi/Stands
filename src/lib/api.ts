import {queryClient} from './query-client';
import type {TokenList,TokenDetail,TokenChart,TokenTrades,Portfolio,PlatformStats} from './token-api-types';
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
type ApiRequestOptions = RequestInit & { timeoutMs?: number };
async function rawRequest<T>(path: string, { timeoutMs, ...options }: ApiRequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  const timeout = AbortSignal.timeout(timeoutMs ?? (options.body instanceof FormData ? 35_000 : 10_000));
  const response = await fetch(buildApiUrl(path), {
    ...options, headers,
    signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout, cache: 'no-store',
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success === false) throw new ApiError(response.status, body?.error?.code || 'apiUnavailable');
  if (!body || body.success !== true || !('data' in body)) throw new ApiError(502, 'invalidResponse');
  return body.data as T;
}
export function request<T>(path:string,options:ApiRequestOptions={}):Promise<T>{
 if(!options.method||options.method==='GET')return rawRequest<T>(path,options);
 return queryClient.getMutationCache().build<T,Error,void,unknown>(queryClient,{mutationKey:[options.method,path],mutationFn:()=>rawRequest<T>(path,options),retry:false}).execute(undefined);
}
export type IndexerHealth = { chainId: number; deploymentId: string; indexedBlock: string | null; updatedAt: string | null; projectionReady: boolean };
export type IndexedEvent = { blockNumber: string; transactionHash: string; logIndex: number; address: string; eventName: string | null; args: unknown };
const params=(address?:string,minimumBlock?:bigint)=>{const query=new URLSearchParams();if(address)query.set('address',address);if(minimumBlock!==undefined)query.set('minBlock',minimumBlock.toString());return query;};
export const api = {
 pinMetadata:(data:{name:string;symbol:string;description:string;image?:string;x?:string;telegram?:string;website?:string;launchIdeaId?:string})=>request<{cid:string;uri:string;url:string}>('/api/ipfs/pin-metadata',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),credentials:'same-origin',timeoutMs:35_000}),
 tokens:(view='list',signal?:AbortSignal)=>request<TokenList>('/api/tokens?view='+view,{signal}),
 token:(token:string,address?:string,signal?:AbortSignal,minimumBlock?:bigint)=>request<TokenDetail>('/api/tokens/'+token+'?'+params(address,minimumBlock),{signal}),
 chart:(token:string,signal?:AbortSignal)=>request<TokenChart>('/api/tokens/'+token+'/chart',{signal}),
 trades:(token:string,page=1,anchor?:string|null,signal?:AbortSignal)=>request<TokenTrades>('/api/tokens/'+token+'/trades?'+new URLSearchParams({page:String(page),...(anchor?{anchor}:{})}),{signal}),
 portfolio:(address:string,signal?:AbortSignal,minimumBlock?:bigint)=>request<Portfolio>('/api/portfolio?'+params(address,minimumBlock),{signal}),
 platform:(signal?:AbortSignal)=>request<PlatformStats>('/api/platform',{signal}),
  pinImage: (file: File, signal?: AbortSignal) => {
    const body = new FormData(); body.append('file', file);
    return request<{cid:string;uri:string;url:string}>('/api/ipfs/pin-file', {method:'POST',body,signal,credentials:'same-origin'});
  },
  xUser: (username: string, signal?: AbortSignal) => request<Identity>('/api/x/users?username=' + encodeURIComponent(username), { signal }),
  health: (signal?: AbortSignal) => request<IndexerHealth>('/api/health', { signal }),
  events: (address?: string, before?: string) => {
    const query = new URLSearchParams();
    if (address) query.set('address', address);
    if (before) query.set('before', before);
    return request<{ items: IndexedEvent[]; nextCursor: string | null }>('/api/events?' + query);
  },
};
