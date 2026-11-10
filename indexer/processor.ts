import {hookReleaseForDeployment,isHookOpeningDeployment,isStandsDeployment} from '../server/config';
import {processFunding} from './funding';
import {readIpfsMetadata,type IpfsMetadata} from '../server/token-metadata';
import type {PoolClient} from 'pg';
import {formatEther,zeroAddress,type Address,type PublicClient} from 'viem';
import {abis,stands} from '../src/lib/contracts';
import {emptyLedger,short,type Token} from '../src/lib/domain';
import type {Deployment} from '../server/config';
import {poolMarket,type MarketEvent} from '../server/pool-market';
import {launchHistory,indexedTokenBalance} from '../server/launch-history';
export type TimedEvent=MarketEvent&{block_timestamp:string};
const display=(value:bigint)=>Number(formatEther(value));
const integer=(value:unknown)=>{if(typeof value!=='string'||!/^\d+$/.test(value))throw new Error('Invalid indexed integer');return BigInt(value);};
export function revenueState(events:MarketEvent[],launchId:string){
 let creator=0n,creatorWithdrawn=0n,recipient=0n,recipientWithdrawn=0n,pending=0n,expired=0n,platform=0n,buyback=0n;
 let lastRoute:MarketEvent|undefined;
 let recipientWallet:string|undefined,endorsedAt:number|undefined;
 for(const event of events){
  if(event.address.toLowerCase()!==stands.addresses.revenue.toLowerCase()||event.args.launchId!==launchId)continue;
  const a=event.args;
  if(event.event_name==='FeeCredited'){
   creator+=integer(a.creator);platform+=integer(a.platform);
   const reward=integer(a.reward);
   if(a.rewardPending===true)pending+=reward;
   else if(recipientWallet)recipient+=reward;
   else expired+=reward;
  }
  if(event.event_name==='BuybackRouted'){
   if(a.toBudget===true)buyback+=integer(a.amount);
   lastRoute=event;
  }
  if(event.event_name==='ExpiredSettled'){const amount=integer(a.amount);pending-=amount;expired+=amount;if(lastRoute?.transaction_hash===event.transaction_hash&&lastRoute?.args.source==='2'&&lastRoute.args.toBudget===false&&integer(lastRoute.args.amount)===amount)platform+=amount;}
  if(event.event_name==='EndorsementConfirmed'){
   recipientWallet=String(a.recipientWallet);endorsedAt=Number(a.endorsedAt)*1000;
   const amount=integer(a.vested);pending-=amount;recipient+=amount;
  }
  if(event.event_name==='FeesClaimed'){creatorWithdrawn+=integer(a.creatorAmount);recipientWithdrawn+=integer(a.endorserAmount);}
 }
 if(pending<0n||creatorWithdrawn>creator||recipientWithdrawn>recipient)throw new Error('Incomplete indexed revenue history');
 return {recipientWallet,endorsedAt,ledger:{creator:display(creator),creatorWithdrawn:display(creatorWithdrawn),recipient:display(recipient),recipientWithdrawn:display(recipientWithdrawn),pending:display(pending),expired:display(expired),platform:display(platform),buyback:display(buyback)}};
}
async function basics(db:PoolClient,d:Deployment,launch:TimedEvent,rpc:PublicClient,custom:boolean){
 const a=launch.args,token=String(a.token).toLowerCase();
 const existing=await db.query('SELECT data FROM stands_token_basics WHERE deployment_id=$1 AND token_address=$2',[d.deploymentId,token]);
 const cached=existing.rows[0]?.data as {name:string;symbol:string;position:{liquidity:string;lowerTick:number};metadata?:IpfsMetadata;launchHash?:string}|undefined;
 if(cached&&(!custom||cached.launchHash===launch.transaction_hash))return cached;
 // These fields are fixed when this non-upgradeable token/vault is created.
 // Read once from current state; pruned RPC nodes cannot serve creation-block storage.
 // Balances, swaps and revenue continue to come only from canonical indexed events.
 const [name,symbol,liquidity,lower]=await Promise.all([
  rpc.readContract({address:token as Address,abi:abis.token,functionName:'name',blockTag:'latest'}),
  rpc.readContract({address:token as Address,abi:abis.token,functionName:'symbol',blockTag:'latest'}),
  rpc.readContract({address:String(a.vault) as Address,abi:custom?abis.hookLaunchVault:abis.vault,functionName:'initialLiquidity',blockTag:'latest'}),
  rpc.readContract({address:String(a.vault) as Address,abi:custom?abis.hookLaunchVault:abis.vault,functionName:custom?'lowerTick':'LOWER',blockTag:'latest'}),
 ]);
 const metadata=await readIpfsMetadata(a.metadataURI);
 const value={name:String(name),symbol:String(symbol),position:{liquidity:String(liquidity),lowerTick:Number(lower)},metadata,launchHash:custom?launch.transaction_hash:undefined};
 await db.query('INSERT INTO stands_token_basics VALUES($1,$2,$3) ON CONFLICT(deployment_id,token_address) DO UPDATE SET data=EXCLUDED.data',[d.deploymentId,token,JSON.stringify(value)]);
 return value;
}
function projectFees(events:TimedEvent[],id:string,hook:string){
 let total=0n,project=0n,paid=0n,buyback=0n;
 for(const event of events){
  if(event.address!==hook.toLowerCase()||event.args?.launchId!==id)continue;
  if(event.event_name==='TradeFees'){
   total+=integer(event.args.fee);
   project+=integer(event.args.projectFee);
   buyback+=integer(event.args.buybackFee);
  }else if(event.event_name==='ProjectPaid')paid+=integer(event.args.amount);
 }
 return {total:display(total),project:display(project),paid:display(paid),buyback:display(buyback)};
}
// Runs in the same transaction as raw events and the cursor. Only launches touched
// by a new batch are replayed; API requests never replay events or query the chain.
export async function processReadModel(db:PoolClient,d:Deployment,through:bigint,at:bigint,rpc:PublicClient,from?:bigint){
 const release=hookReleaseForDeployment(d),custom=!!release;
 if(!custom&&!isStandsDeployment(d))return;
 const manualCapable=isHookOpeningDeployment(d);
 const addresses=release?.addresses??stands.addresses;
 const factory=addresses.factory.toLowerCase();
 const hook=addresses.hook;
 const launches=(await db.query("SELECT * FROM stands_events WHERE deployment_id=$1 AND address=$2 AND event_name='LaunchCreated' AND block_number<=$3 ORDER BY block_number,log_index",[d.deploymentId,factory,through.toString()])).rows as TimedEvent[];
 let changed:TimedEvent[]|undefined;
 if(from!==undefined)changed=(await db.query('SELECT * FROM stands_events WHERE deployment_id=$1 AND block_number BETWEEN $2 AND $3',[d.deploymentId,from.toString(),through.toString()])).rows;
 if(from===undefined)await db.query('DELETE FROM stands_tokens WHERE deployment_id=$1',[d.deploymentId]);
 for(const launch of launches){
  const a=launch.args,id=String(a.launchId),token=String(a.token).toLowerCase(),poolId=String(a.poolId).toLowerCase();
  const touched=!changed||changed.some(e=>e.args?.launchId===id||e.address.toLowerCase()===token||String(e.args?.id).toLowerCase()===poolId);
  if(!touched)continue;
  const events=(await db.query(`SELECT * FROM stands_events WHERE deployment_id=$1 AND block_number<=$2 AND (address=$3 OR args->>'launchId'=$4 OR lower(args->>'id')=$5) ORDER BY block_number,log_index`,[d.deploymentId,through.toString(),token,id,poolId])).rows as TimedEvent[];
  if(events.some(e=>e.block_timestamp===null||e.block_timestamp===undefined))throw new Error('Event timestamps need backfill');
  const creator=String(custom?a.creator:a.dev);
  const createdAt=Number(custom?launch.block_timestamp:a.createdAt)*1000;
  const info=await basics(db,d,launch,rpc,custom);
  const fees=custom?projectFees(events,id,hook):undefined;
  const opened=manualCapable?events.find(e=>e.address===factory&&e.event_name==='TradingOpened'&&e.args.launchId===id):undefined;
  const state=fees?{ledger:{...emptyLedger(),buyback:fees.buyback},recipientWallet:undefined}:revenueState(events,id);
  const history=launchHistory(events.filter(e=>e.event_name==='Transfer'?e.address===token:e.event_name==='CreationBuy'?e.address===factory:e.address===stands.addresses.revenue.toLowerCase()),token as Address,creator as Address,String(a.vault) as Address,stands.addresses.manager,id);
  const market=await poolMarket(events,stands.addresses.manager,poolId,Number(at)*1000,createdAt,async event=>Number((event as TimedEvent).block_timestamp)*1000,{token,hook,launchId:id,custom});
  if(market)market.position=info.position;
  const data:Token={id:manualCapable?'hook-opening:'+id:custom?'hook:'+id:id,name:info.name,symbol:info.symbol,address:token,creator,creatorName:short(creator),mode:custom||Number(a.mode)===0?'self':'invite',createdAt,...state,
   hookLaunch:fees?{supply:formatEther(integer(a.supply)),treasury:String(a.treasury),projectBps:Number(a.projectBps),projectFees:fees.project,projectPaid:fees.paid,
    tradingOpenedAt:manualCapable?Number(opened?.args.openedAt??0)*1000:undefined}:undefined,
   buyTax:Number(a.buyBps)/100,sellTax:Number(a.sellBps)/100,metadataURI:String(a.metadataURI),description:'',art:'brand',color:'#eee',sold:0,volume:0,totalVolume:0,change:0,firstBuy:history.firstBuy,creatorHolding:display(indexedTokenBalance(events,token,creator)),trades:[],openingBought:{},...info.metadata,
   onchain:{platformToken:Number(a.mode)===2,platformConfiguredAt:events.filter(e=>e.address===stands.addresses.buyback.toLowerCase()&&e.event_name==='PlatformConfigured').map(e=>Number(e.args.configuredAt)*1000).at(-1),launchId:id,blockNumber:through.toString(),metadataReady:!!info.metadata,historyReady:true,totalFees:fees?.total??history.fees,poolTokens:display(indexedTokenBalance(events,token,stands.addresses.manager)),burned:display(indexedTokenBalance(events,token,'0x000000000000000000000000000000000000dEaD')),market:market?{...market,swaps:[]}:undefined},
  };
  await db.query(`INSERT INTO stands_tokens VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(deployment_id,token_address) DO UPDATE SET recipient_wallet=$6,data=$8`,[d.deploymentId,id,token,creator.toLowerCase(),custom?'0':String(a.targetXId),state.recipientWallet?.toLowerCase()??null,launch.block_number,JSON.stringify(data)]);
  await db.query('DELETE FROM stands_holders WHERE deployment_id=$1 AND token_address=$2',[d.deploymentId,token]);
  for(const holder of history.holders)await db.query('INSERT INTO stands_holders VALUES($1,$2,$3,$4)',[d.deploymentId,token,holder.address,indexedTokenBalance(events,token,holder.address).toString()]);
  await db.query('DELETE FROM stands_swaps WHERE deployment_id=$1 AND token_address=$2',[d.deploymentId,token]);
  for(const swap of market?.swaps??[]){
   const source=events.find(e=>e.transaction_hash===swap.txHash&&e.log_index===swap.logIndex)!;
   await db.query('INSERT INTO stands_swaps VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[d.deploymentId,token,swap.txHash,swap.logIndex,source.block_number,swap.at,swap.amount0,swap.amount1??null,swap.sqrtPriceX96,swap.account??null,swap.fee??null]);
  }
  await db.query('DELETE FROM stands_claims WHERE deployment_id=$1 AND token_address=$2',[d.deploymentId,token]);
  for(const event of events){
   if(event.event_name!=='FeesClaimed'||event.address!==stands.addresses.revenue.toLowerCase())continue;
   for(const [role,amount] of [['creator',event.args.creatorAmount],['recipient',event.args.endorserAmount]] as const){
    if(integer(amount)===0n)continue;
    await db.query('INSERT INTO stands_claims VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[d.deploymentId,token,id,String(event.args.wallet).toLowerCase(),event.transaction_hash,event.log_index,event.block_number,Number(event.block_timestamp)*1000,role,String(amount)]);
   }
  }
 }
 const fundingContracts={vault:release?.addresses.hook??stands.addresses.revenue,buyback:addresses.buyback,custom};
 if(!changed||from===BigInt(d.startBlock)||changed.some(e=>e.address===fundingContracts.vault.toLowerCase()||e.address===fundingContracts.buyback.toLowerCase())){
  await processFunding(db,d.deploymentId,through,at,fundingContracts);
 }else await db.query('UPDATE stands_platform_funding SET data=jsonb_set(data,\'{updatedAt}\',to_jsonb($2::bigint)) WHERE deployment_id=$1',[d.deploymentId,Number(at)*1000]);
 await db.query(`INSERT INTO stands_read_model_state VALUES($1,$2,$3,3,now()) ON CONFLICT(deployment_id) DO UPDATE SET block_number=$2,block_timestamp=$3,version=3,updated_at=now()`,[d.deploymentId,through.toString(),at.toString()]);
}

export async function rebuildReadModel(db:PoolClient,d:Deployment,through:bigint,rpc:PublicClient){
 const header=await rpc.getBlock({blockNumber:through});
 const missing=(await db.query('SELECT DISTINCT block_number,block_hash FROM stands_events WHERE deployment_id=$1 AND block_timestamp IS NULL',[d.deploymentId])).rows;
 for(let start=0;start<missing.length;start+=12){
  const batch=await Promise.all(missing.slice(start,start+12).map(async row=>{
   const block=await rpc.getBlock({blockNumber:BigInt(row.block_number)});
   if(block.hash!==row.block_hash)throw new Error('Noncanonical indexed timestamp');
   return {...row,timestamp:block.timestamp.toString()};
  }));
  for(const row of batch)await db.query('UPDATE stands_events SET block_timestamp=$3 WHERE deployment_id=$1 AND block_number=$2 AND block_hash=$4',[d.deploymentId,row.block_number,row.timestamp,row.block_hash]);
 }
 await processReadModel(db,d,through,header.timestamp,rpc);
 if((await rpc.getBlock({blockNumber:through})).hash!==header.hash)throw new Error('Chain changed during read-model rebuild');
}
