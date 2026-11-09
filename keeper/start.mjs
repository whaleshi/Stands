import {splitRpcUrls} from '../shared/rpc-pool.mjs';
import {config as loadEnv} from 'dotenv';
import {fileURLToPath} from 'node:url';
import {privateKeyToAccount} from 'viem/accounts';
import {KeeperStore,encode} from './store.mjs';
import {KeeperRuntime,rpcErrorDetail} from './runtime.mjs';
import {ViemKeeperAdapter} from './viem-adapter.mjs';
import {loadCustomLaunch} from './config.mjs';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
loadEnv({path:fileURLToPath(new URL('../.env',import.meta.url)),quiet:true});
const key=process.env.KEEPER_PRIVATE_KEY?.trim();
if(!key||!/^(0x)?[a-fA-F0-9]{64}$/.test(key))throw Error('KEEPER_PRIVATE_KEY missing or invalid');
const deployment=JSON.parse(readFileSync(fileURLToPath(new URL('../contracts/elysium.json',import.meta.url)),'utf8'));
const c={...deployment,network:'elysium',rpcUrl:process.env.KEEPER_RPC_URL||deployment.rpcUrl,startBlock:deployment.deploymentBlock,activationBlock:deployment.transactions.find(tx=>tx.name==='bindCore')?.blockNumber??deployment.deploymentBlock,database:resolve(process.env.KEEPER_DATABASE_PATH||'keeper/runtime/keeper-production-20261105-99901.sqlite'),confirmations:2,pollMs:10000,minGasBalance:100000000000000n};
const defaultCustomManifest=fileURLToPath(new URL('../contracts/elysium-custom-launch.json',import.meta.url));
const customManifest=process.env.KEEPER_CUSTOM_MANIFEST||(existsSync(defaultCustomManifest)?defaultCustomManifest:null);
if(customManifest)c.customLaunch=loadCustomLaunch(customManifest,deployment);
const openingManifest=fileURLToPath(new URL('../contracts/elysium-custom-launch-opening.json',import.meta.url));
const opening=loadCustomLaunch(openingManifest,deployment,{optional:true});
if(opening)c.additionalCustomLaunches=[opening];
const account=privateKeyToAccount(key.startsWith('0x')?key:'0x'+key);
delete process.env.KEEPER_PRIVATE_KEY;
const adapter=new ViemKeeperAdapter({...c,account,broadcastRpcUrls:splitRpcUrls(process.env.KEEPER_BROADCAST_RPC_URLS||process.env.KEEPER_BROADCAST_RPC_URL||deployment.rpcUrl),rpcUrls:splitRpcUrls(process.env.KEEPER_RPC_URLS||process.env.RPC_URLS),minIntervalMs:Number(process.env.KEEPER_RPC_MIN_INTERVAL_MS||process.env.RPC_MIN_INTERVAL_MS||250),cooldownMs:Number(process.env.RPC_COOLDOWN_MS||30000)});
await adapter.assertNetwork();
await adapter.assertCustomDeployment();
const accessAbi=[{type:'function',name:'keeper',stateMutability:'view',inputs:[],outputs:[{name:'',type:'address'}]}];
const expected=await adapter.public.readContract({address:c.addresses.access,abi:accessAbi,functionName:'keeper'});
if(expected.toLowerCase()!==account.address.toLowerCase())throw Error('KEEPER_PRIVATE_KEY does not match Access.keeper()');
if(/keeper-(v2|platform-fees|universal-v4)-99901\.sqlite$/.test(c.database))throw Error('Production deployment requires a separate Keeper database; use keeper-production-20261105-99901.sqlite');
const store=new KeeperStore(c.database),runtime=new KeeperRuntime({store,adapter,executeLocal:process.env.KEEPER_EXECUTE==='true',network:c.network,chainId:c.chainId,maxScan:Number(process.env.KEEPER_BLOCK_CHUNK||1000),confirmations:c.confirmations,startBlock:c.startBlock,activationBlock:c.activationBlock,minGasBalance:c.minGasBalance});
console.log(JSON.stringify({state:'started',executionEnabled:process.env.KEEPER_EXECUTE==='true',address:account.address,chainId:c.chainId,startBlock:c.startBlock,customFactories:adapter.customReleases.map(release=>release.addresses.factory)}));
let stopping=false;
for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>{stopping=true;});
try{
 while(!stopping){
  let delay=c.pollMs;
  try{
   const result=await runtime.runOnce();console.log(encode(result));
   if(result.state==='halted'&&!result.recoverable){process.exitCode=1;break;}
   if(result.state==='halted')delay=60000;
   if(result.state==='indexing'||result.state==='accounting-recovered')delay=1000;
  }catch(e){console.error(JSON.stringify({state:'error',message:rpcErrorDetail(e)}));delay=Math.min(60000,c.pollMs*2**Math.min(store.get('service')?.consecutiveFailures??0,5));}
  if(stopping)break;
  await new Promise(resolve=>{const stop=()=>{clearTimeout(timer);process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);resolve();};const timer=setTimeout(stop,delay);process.once('SIGINT',stop);process.once('SIGTERM',stop);});
 }
}finally{store.close();}
