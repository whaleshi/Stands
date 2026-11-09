import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { getAddress, isAddress, zeroAddress } from 'viem';
import { networkPolicy, assertRpcUrl } from './network.mjs';

export function loadConfig(path) {
  const absolute=resolve(path),c=JSON.parse(readFileSync(absolute,'utf8'));
  const deployment=c.deploymentFile?JSON.parse(readFileSync(resolve(dirname(absolute),c.deploymentFile),'utf8')):c;
  const config={...deployment,...c,addresses:{...deployment.addresses,...c.addresses}};
  const policy=networkPolicy(config);
  config.network=policy.network;config.chainId=policy.chainId;
  assertRpcUrl(config.rpcUrl,policy.network);
  for(const name of ['factory','revenue','buyback','access']) {
    const a=config.addresses?.[name];
    if(typeof a!=='string'||!isAddress(a)||a.toLowerCase()===zeroAddress)throw new Error(`Missing local deployment address: ${name}`);
    config.addresses[name]=getAddress(a);
  }
  config.startBlock=Number(config.startBlock??deployment.deploymentBlock??0);
  config.activationBlock=Number(config.activationBlock??deployment.transactions?.find(tx=>tx.name==='bindCore')?.blockNumber??config.startBlock);
  config.confirmations=Number(config.confirmations??2);
  config.pollMs=Number(config.pollMs??10000);
  if(!Number.isSafeInteger(config.startBlock)||config.startBlock<0||!Number.isSafeInteger(config.activationBlock)||config.activationBlock<0||!Number.isInteger(config.confirmations)||config.confirmations<1||!Number.isInteger(config.pollMs)||config.pollMs<100)throw new Error('Invalid keeper timing configuration');
  config.activationBlock=Math.max(config.startBlock,config.activationBlock);
  config.database=resolve(dirname(absolute),config.database??'runtime/keeper.sqlite');
  config.keystoreFile=config.keystoreFile?resolve(dirname(absolute),config.keystoreFile):null;
  config.passwordFile=config.passwordFile?resolve(dirname(absolute),config.passwordFile):null;
  config.minGasBalance=BigInt(config.minGasBalance??'100000000000000');
  if(config.minGasBalance<0n)throw new Error('Invalid gas reserve');
  if(config.customLaunchFile)config.customLaunch=loadCustomLaunch(resolve(dirname(absolute),config.customLaunchFile),config);
  if(config.additionalCustomLaunchFiles)config.additionalCustomLaunches=config.additionalCustomLaunchFiles.map(file=>loadCustomLaunch(resolve(dirname(absolute),file),config));
  return config;
}
export function loadCustomLaunch(path, deployment, {optional=false}={}) {
  const manifest=JSON.parse(readFileSync(path,'utf8'));
  if(optional&&manifest===null)return null;
  if(!manifest)throw new Error('Custom launch manifest is empty');
  if(Number(manifest.chainId)!==Number(deployment.chainId)||!isAddress(manifest.platformToken??'')||manifest.platformToken===zeroAddress) {
    throw new Error('Custom launch manifest has the wrong chain or platform token');
  }
  if(!Number.isSafeInteger(manifest.activationBlock)||manifest.activationBlock<0||
    (deployment.genesisHash&&manifest.genesisHash!==deployment.genesisHash)) {
    throw new Error('Custom launch manifest has an invalid activation block or genesis');
  }
  for(const role of ['factory','hook','buyback']) {
    const address=manifest.addresses?.[role];
    if(!isAddress(address??'')||address===zeroAddress||!/^0x[0-9a-f]{64}$/i.test(manifest.codeHashes?.[role]??'')) {
      throw new Error('Invalid custom launch manifest: '+role);
    }
    manifest.addresses[role]=getAddress(address);
  }
  return manifest;
}
export function assertLocalRpc(value) {
  assertRpcUrl(value,'local');
}
