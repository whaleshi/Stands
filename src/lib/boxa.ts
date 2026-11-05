import {decodeEventLog,erc20Abi,encodeAbiParameters,keccak256,parseAbi,zeroAddress,type Address,type Hex,type PublicClient,type WalletClient} from 'viem';
import routes from '../../contracts/boxa-routes.json';
import {abis,stands} from './contracts';
import {bn,BigNumber} from './number';
import {verifyStandsChain} from './stands-client';
import type {ExternalMarketSource} from '../../shared/boxa-directory';
export const BOXA=routes;
export const boxaAdapter = stands.boxaHypeAdapter?.address ?? stands.addresses.boxaAdapter;
export function externalMarketAdapter(source: ExternalMarketSource = 'boxa') {
  if (source === 'boxa') return boxaAdapter;
  const deployed = stands[`${source}Adapter`];
  if (!deployed) throw Error(`${source}-unavailable`);
  return deployed.address;
}
const externalAdapterAbi = (source: ExternalMarketSource) => abis[`${source}Adapter`];
export const boxaHypeAbi = parseAbi(['function tradablePool(address) view returns (bytes32 poolId,uint8 kind,uint128 liquidity)']);
const launcherAbi=parseAbi(['function poolKey(address) view returns ((address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks))']);
const hookAbi=parseAbi(['function poolOf(address) view returns (bytes32)']);
const stateAbi=parseAbi(['function getSlot0(bytes32) view returns (uint160,int24,uint24,uint24)','function getLiquidity(bytes32) view returns (uint128)']);
const same=(a:unknown,b:unknown)=>String(a).toLowerCase()===String(b).toLowerCase();
const verified=new WeakMap<object,{at:number;pending:Promise<void>}>();
export async function verifyBoxa(client:PublicClient){
 const cached=verified.get(client);if(cached&&Date.now()-cached.at<300000)return cached.pending;
 const pending=(async()=>{
  await verifyStandsChain(client);
  const checks: [Address, string][] = [
   [boxaAdapter, stands.boxaHypeAdapter?.codeHash ?? stands.codeHashes.boxaAdapter],
   [stands.addresses.access, stands.codeHashes.access],
   [stands.addresses.revenue, stands.codeHashes.revenue],
  ];
  if (!stands.boxaHypeAdapter) checks.push(...([
   [BOXA.v4Native.launcher,BOXA.v4Native.runtimeHashes.launcher],[BOXA.v4Native.router,BOXA.v4Native.runtimeHashes.router],
   [BOXA.v4Native.hook,BOXA.v4Native.runtimeHashes.hook],[BOXA.v4Native.stateView,BOXA.v4Native.runtimeHashes.stateView],
  ] as [Address, string][]));
  for(const [address,hash] of checks){
   const code=await client.getBytecode({address});if(!code||!same(keccak256(code),hash))throw Error('boxa-code-mismatch');
  }
  const bindings = [['access',stands.addresses.access],['revenue',stands.addresses.revenue]];
  if (!stands.boxaHypeAdapter) bindings.push(['launcher',BOXA.v4Native.launcher],['router',BOXA.v4Native.router]);
  for(const [name,expected] of bindings){
   const actual=await client.readContract({address:boxaAdapter,abi:abis.boxaAdapter,functionName:name});if(!same(actual,expected))throw Error('boxa-binding-mismatch');
  }
 })();verified.set(client,{at:Date.now(),pending});try{await pending;}catch(e){verified.delete(client);throw e;}
}
export type BoxaPool={token:Address;symbol:string;decimals:number;poolId:Hex;enabled:boolean;authorized:boolean;ready:boolean;buybackReady:boolean;liquidity:string;version?:3|4};
type PinnedSource = Exclude<ExternalMarketSource, 'boxa'>;
const pinned = { ronspad: new WeakMap<PublicClient, { at: number; pending: Promise<void> }>(),
  kleos: new WeakMap<PublicClient, { at: number; pending: Promise<void> }>(),
  ascend: new WeakMap<PublicClient, { at: number; pending: Promise<void> }>() };
async function verifyPinnedAdapter(client: PublicClient, source: PinnedSource) {
  const cache = pinned[source];
  const previous = cache.get(client);
  if (previous && Date.now() - previous.at < 300_000) return previous.pending;
  const adapter = externalMarketAdapter(source);
  const abi = externalAdapterAbi(source);
  const pending = (async () => {
    await verifyStandsChain(client);
    const [code, access, revenue] = await Promise.all([
      client.getBytecode({ address: adapter }),
      client.readContract({ address: adapter, abi, functionName: 'access' }),
      client.readContract({ address: adapter, abi, functionName: 'revenue' }),
    ]);
    if (!code || !same(keccak256(code), stands[`${source}Adapter`]!.codeHash)
      || !same(access, stands.addresses.access) || !same(revenue, stands.addresses.revenue)) throw Error(`${source}-binding-mismatch`);
  })();
  cache.set(client, { at: Date.now(), pending });
  try { await pending; } catch (error) { cache.delete(client); throw error; }
}
export const verifyRonspad = (client: PublicClient) => verifyPinnedAdapter(client, 'ronspad');
export const verifyKleos = (client: PublicClient) => verifyPinnedAdapter(client, 'kleos');
export const verifyAscend = (client: PublicClient) => verifyPinnedAdapter(client, 'ascend');
export async function inspectExternalPool(client: PublicClient, token: Address, source: ExternalMarketSource) {
  if (source === 'boxa') return inspectBoxaPool(client, token);
  await verifyPinnedAdapter(client, source);
  const [[poolId, kind, liquidity], symbol, decimals, configured] = await Promise.all([
    client.readContract({address:externalMarketAdapter(source),abi:boxaHypeAbi,functionName:'tradablePool',args:[token]}),
    client.readContract({address:token,abi:erc20Abi,functionName:'symbol'}),
    client.readContract({address:token,abi:erc20Abi,functionName:'decimals'}),
    client.readContract({address:stands.addresses.buyback,abi:abis.buyback,functionName:'platformConfiguredAt'}),
  ]);
  if (kind < (source === 'ronspad' ? 4 : 1) || kind > 4 || decimals !== 18) throw Error(`${source}-unavailable`);
  return {token,symbol,decimals,poolId,enabled:true,authorized:true,ready:true,version:kind===4?3:4,buybackReady:typeof configured==='bigint'&&configured>0n,liquidity:String(liquidity)} satisfies BoxaPool;
}
export async function inspectBoxaPool(client:PublicClient,token:Address):Promise<BoxaPool>{
 await verifyBoxa(client);
 if (stands.boxaHypeAdapter) {
  const [[poolId, kind, liquidity], symbol, decimals, configured] = await Promise.all([
   client.readContract({address:boxaAdapter,abi:boxaHypeAbi,functionName:'tradablePool',args:[token]}),
   client.readContract({address:token,abi:erc20Abi,functionName:'symbol'}),
   client.readContract({address:token,abi:erc20Abi,functionName:'decimals'}),
   client.readContract({address:stands.addresses.buyback,abi:abis.buyback,functionName:'platformConfiguredAt'}),
  ]);
  if (kind < 1 || kind > 4 || liquidity === 0n) throw Error('boxa-unavailable');
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw Error('boxa-token-decimals');
  return {token,symbol,decimals,poolId,enabled:true,authorized:true,ready:true,version:kind===4?3:4,buybackReady:typeof configured==='bigint'&&configured>0n,liquidity:String(liquidity)};
 }
 const key=await client.readContract({address:BOXA.v4Native.launcher as Address,abi:launcherAbi,functionName:'poolKey',args:[token]});
 if(!same(key.currency0,zeroAddress)||!same(key.currency1,token)||!same(key.hooks,BOXA.v4Native.hook))throw Error('boxa-native-v4-only');
 const poolId=keccak256(encodeAbiParameters([{type:'address'},{type:'address'},{type:'uint24'},{type:'int24'},{type:'address'}],[key.currency0,key.currency1,key.fee,key.tickSpacing,key.hooks]));
 const registeredPool=await client.readContract({address:BOXA.v4Native.hook as Address,abi:hookAbi,functionName:'poolOf',args:[token]});
 if(!same(registeredPool,poolId))throw Error('boxa-native-v4-only');
 const [slot,liquidity,symbol,decimals,enabled,authorized,configured]=await Promise.all([
  client.readContract({address:BOXA.v4Native.stateView as Address,abi:stateAbi,functionName:'getSlot0',args:[poolId]}),
  client.readContract({address:BOXA.v4Native.stateView as Address,abi:stateAbi,functionName:'getLiquidity',args:[poolId]}),
  client.readContract({address:token,abi:erc20Abi,functionName:'symbol'}),client.readContract({address:token,abi:erc20Abi,functionName:'decimals'}),
  client.readContract({address:boxaAdapter,abi:abis.boxaAdapter,functionName:'enabledTokens',args:[token]}),
  client.readContract({address:stands.addresses.access,abi:abis.access,functionName:'externalFeeCollectors',args:[boxaAdapter]}),
  client.readContract({address:stands.addresses.buyback,abi:abis.buyback,functionName:'platformConfiguredAt'}),
 ]);
 if(!Number.isInteger(decimals)||decimals<0||decimals>36)throw Error('boxa-token-decimals');
 return {token,symbol,decimals,poolId,enabled:enabled===true,authorized:authorized===true,ready:slot[0]>0n&&liquidity>0n,buybackReady:typeof configured==='bigint'&&configured>0n,liquidity:String(liquidity)};
}
export function parseBoxaAmount(value:string,decimals:number):bigint {
 if(!Number.isInteger(decimals)||decimals<0||decimals>36||!/^\d+(\.\d+)?$/.test(value))throw Error('amount');
 const raw=bn(value).shiftedBy(decimals);if(!raw.isFinite()||!raw.isInteger()||raw.lte(0))throw Error('amount');
 return BigInt(raw.toFixed(0));
}
export type BoxaQuote={token:Address;account:Address;buy:boolean;input:bigint;minimum:bigint;output:bigint;deadline:bigint;poolId:Hex};
export async function quoteBoxa(client:PublicClient,pool:BoxaPool,account:Address,buy:boolean,input:bigint,slippageBps:number,source:ExternalMarketSource='boxa'):Promise<BoxaQuote>{
 if(!pool.enabled||!pool.authorized||!pool.ready||input<=0n||!Number.isInteger(slippageBps)||slippageBps<10||slippageBps>5000)throw Error('boxa-unavailable');
 const block=await client.getBlock();const deadline=block.timestamp+120n;
 const args=buy?[pool.token,1n,deadline]:[pool.token,input,1n,deadline];
 const result=await client.simulateContract({address:externalMarketAdapter(source),abi:externalAdapterAbi(source),functionName:buy?'buy':'sell',args,account,value:buy?input:0n});
 const output=result.result as bigint;
 if(typeof output!=='bigint'||output<=0n)throw Error('boxa-empty-quote');
 const minimum=BigInt(bn(output).times(bn(10000).minus(slippageBps)).div(10000).integerValue(BigNumber.ROUND_DOWN).toFixed(0));
 if(minimum<=0n)throw Error('boxa-empty-quote');
 return {token:pool.token,account,buy,input,output,minimum,deadline,poolId:pool.poolId};
}
async function checkWallet(wallet:WalletClient,account:Address){
 if(!wallet.account||!same(wallet.account.address,account)||wallet.chain?.id!==stands.chainId||await wallet.getChainId()!==stands.chainId||!same((await wallet.getAddresses())[0],account))throw Error('accountChanged');
}
export async function approveBoxa(client:PublicClient,wallet:WalletClient,token:Address,account:Address,amount:bigint,source:ExternalMarketSource='boxa'){
 await checkWallet(wallet,account);
 if(amount<=0n)throw Error('amount');
 const pool=await inspectExternalPool(client,token,source);
 if(!pool.enabled||!pool.authorized||!pool.ready)throw Error('boxa-unavailable');
 const request=await client.simulateContract({address:token,abi:erc20Abi,functionName:'approve',args:[externalMarketAdapter(source),amount],account});
 return wallet.writeContract({...request.request,account:wallet.account!,chain:wallet.chain});
}
export async function submitBoxa(client:PublicClient,wallet:WalletClient,quote:BoxaQuote,source:ExternalMarketSource='boxa'){
 if(quote.input<=0n||quote.minimum<=0n||quote.minimum>quote.output)throw Error('boxa-empty-quote');
 await checkWallet(wallet,quote.account);const pool=await inspectExternalPool(client,quote.token,source);
 if(!pool.enabled||!pool.authorized||!pool.ready||!same(pool.poolId,quote.poolId)||(await client.getBlock()).timestamp>=quote.deadline)throw Error('boxa-quote-expired');
 const request=await client.simulateContract({address:externalMarketAdapter(source),abi:externalAdapterAbi(source),functionName:quote.buy?'buy':'sell',args:quote.buy?[quote.token,quote.minimum,quote.deadline]:[quote.token,quote.input,quote.minimum,quote.deadline],account:quote.account,value:quote.buy?quote.input:0n});
 return wallet.writeContract({...request.request,account:wallet.account!,chain:wallet.chain});
}

export function boxaTradeResult(receipt:{logs:readonly {address:Address;data:Hex;topics:readonly Hex[]}[]},quote:BoxaQuote,source:ExternalMarketSource='boxa'){
 const adapter=externalMarketAdapter(source);
 for(const log of receipt.logs){
  if(!same(log.address,adapter))continue;
  let event;try{event=decodeEventLog({abi:externalAdapterAbi(source),data:log.data,topics:log.topics as [Hex,...Hex[]]});}catch{continue;}
  if(event.eventName!=='ExternalTrade')continue;
  const a=event.args as unknown as {trader:Address;token:Address;poolId:Hex;buy:boolean;tokenAmount:bigint;grossHype:bigint;netHype:bigint;serviceFee:bigint};
  if(!same(a.trader,quote.account)||!same(a.token,quote.token)||!same(a.poolId,quote.poolId)||a.buy!==quote.buy)continue;
  if((quote.buy?a.grossHype:a.tokenAmount)!==quote.input||a.serviceFee!==a.grossHype/100n||a.netHype+a.serviceFee!==a.grossHype||(quote.buy?a.tokenAmount:a.netHype)<quote.minimum)throw Error('boxa-receipt-mismatch');
  return a;
 }
 throw Error('boxa-trade-event-missing');
}
