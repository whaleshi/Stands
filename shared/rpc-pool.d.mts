import type {Transport} from 'viem';
export const ELYSIUM_RPC_URLS: string[];
export function splitRpcUrls(value: string | readonly string[] | undefined): string[];
export type RpcPoolOptions = {chainId?: number;genesisHash?: string;minIntervalMs?: number;cooldownMs?: number;timeoutMs?: number;onSwitch?:(event:{host:string;reason:string;cooldownMs?:number})=>void};
export function createRpcPoolTransport(urls: readonly string[],options?:RpcPoolOptions):Transport;
