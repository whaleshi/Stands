import {createPublicClient,type PublicClient} from 'viem';
import {createRpcPoolTransport,ELYSIUM_RPC_URLS,splitRpcUrls} from '../shared/rpc-pool.mjs';
import {createStandsClient} from '../src/lib/stands-client';
import {stands} from '../src/lib/contracts';
import {MULTICALL_BATCH} from '../src/config/multicall';
let client:PublicClient|undefined;
export function getServerRpc():PublicClient {
  return client??=createPublicClient({chain:createStandsClient().chain,batch:{multicall:MULTICALL_BATCH},transport:createRpcPoolTransport(
    process.env.RPC_URLS?splitRpcUrls(process.env.RPC_URLS):ELYSIUM_RPC_URLS,
    {chainId:stands.chainId,genesisHash:stands.genesisHash,minIntervalMs:Number(process.env.RPC_MIN_INTERVAL_MS||250),
      cooldownMs:Number(process.env.RPC_COOLDOWN_MS||30000),onSwitch:event=>console.warn(JSON.stringify({service:'api',rpc:event}))})});
}
