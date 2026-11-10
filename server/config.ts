import {abis,hookLaunch,hookLaunchOpening,stands} from '../src/lib/contracts';
import {splitRpcUrls} from '../shared/rpc-pool.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { EnvHttpProxyAgent, setGlobalDispatcher } from 'undici';
import { isAddress, type Abi, type Address } from 'viem';
config({ path: resolve('.env'), quiet: true });
// Node fetch does not inherit macOS system proxy settings. Honor explicit server proxy env.
if (process.env.HTTPS_PROXY || process.env.HTTP_PROXY || process.env.https_proxy || process.env.http_proxy) {
  setGlobalDispatcher(new EnvHttpProxyAgent());
}
export function integer(raw: string | undefined, fallback: number, min = 0) {
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < min) throw new Error('Invalid numeric configuration');
  return value;
}
export type Deployment = { deploymentId: string; chainId: number; startBlock: string; rpcUrls: string[]; addresses: Address[]; abi: Abi; factoryAddress?: Address; genesisHash?: `0x${string}` };
export function loadDeployment(path = process.env.STANDS_DEPLOYMENT_PATH || 'contracts/deployment.json'): Deployment {
  const d = JSON.parse(readFileSync(resolve(path), 'utf8')) as Deployment;
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(d.deploymentId) || !Number.isSafeInteger(d.chainId) || d.chainId <= 0 ||
    !/^\d+$/.test(d.startBlock) || !Array.isArray(d.addresses) || !d.addresses.length || !d.addresses.every(a => isAddress(a)) ||
    !Array.isArray(d.rpcUrls) || !d.rpcUrls.length || !d.rpcUrls.every(u => ['http:', 'https:'].includes(new URL(u).protocol)) ||
    (d.factoryAddress !== undefined && !isAddress(d.factoryAddress)) || (d.genesisHash !== undefined && !/^0x[0-9a-fA-F]{64}$/.test(d.genesisHash)) ||
    !Array.isArray(d.abi)) throw new Error('A real Stands deployment with chain ID, start block, RPCs, contract addresses and an ABI array (empty for raw indexing) is required');
  if(process.env.RPC_URLS)d.rpcUrls=splitRpcUrls(process.env.RPC_URLS);
  return d;
}

export const isStandsDeployment = (d:Deployment) => d.chainId===stands.chainId && d.factoryAddress?.toLowerCase()===stands.addresses.factory.toLowerCase();
const matchesHookLaunch = (d:Deployment, release:typeof hookLaunch) =>
  d.chainId===release.chainId && d.factoryAddress?.toLowerCase()===release.addresses.factory.toLowerCase();
export const isHookOpeningDeployment = (d:Deployment) => !!hookLaunchOpening && matchesHookLaunch(d,hookLaunchOpening);
export const isHookLaunchDeployment = (d:Deployment) => matchesHookLaunch(d,hookLaunch)||isHookOpeningDeployment(d);
export const hookReleaseForDeployment = (d:Deployment) =>
  isHookOpeningDeployment(d) ? hookLaunchOpening! : matchesHookLaunch(d,hookLaunch) ? hookLaunch : undefined;
export function customLaunchDeployment(core:Deployment, opening = false):Deployment|undefined {
  const release = opening ? hookLaunchOpening : hookLaunch;
  if(!isStandsDeployment(core)||!release)return;
  if(release.chainId!==stands.chainId||release.genesisHash!==stands.genesisHash)throw new Error('Custom launch network mismatch');
  return { deploymentId:opening?'stands-elysium-hook-launch-opening':'stands-elysium-hook-launch-v1',
    chainId:release.chainId,startBlock:String(release.activationBlock),rpcUrls:core.rpcUrls,genesisHash:release.genesisHash,
    addresses:[release.addresses.factory,release.addresses.hook,stands.addresses.manager],
    factoryAddress:release.addresses.factory,abi:[...abis.hookLaunchFactory,...abis.hookLaunchHook,...abis.manager,...abis.token] };
}
export const customLaunchDeployments = (core:Deployment) =>
  [customLaunchDeployment(core),customLaunchDeployment(core,true)].filter((d):d is Deployment=>!!d);
