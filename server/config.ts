import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { isAddress, type Abi, type Address } from 'viem';
config({ path: resolve('.env.server.local'), quiet: true });
export function integer(raw: string | undefined, fallback: number, min = 0) {
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < min) throw new Error('Invalid numeric configuration');
  return value;
}
export type Deployment = { deploymentId: string; chainId: number; startBlock: string; rpcUrls: string[]; addresses: Address[]; abi: Abi };
export function loadDeployment(path = process.env.STANDS_DEPLOYMENT_PATH || 'contracts/deployment.json'): Deployment {
  const d = JSON.parse(readFileSync(resolve(path), 'utf8')) as Deployment;
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(d.deploymentId) || !Number.isSafeInteger(d.chainId) || d.chainId <= 0 ||
    !/^\d+$/.test(d.startBlock) || !Array.isArray(d.addresses) || !d.addresses.length || !d.addresses.every(a => isAddress(a)) ||
    !Array.isArray(d.rpcUrls) || !d.rpcUrls.length || !d.rpcUrls.every(u => ['http:', 'https:'].includes(new URL(u).protocol)) ||
    !Array.isArray(d.abi)) throw new Error('A real Stands deployment with chain ID, start block, RPCs, contract addresses and an ABI array (empty for raw indexing) is required');
  return d;
}
