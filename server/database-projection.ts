import type {Pool,PoolClient} from 'pg';
import {formatEther} from 'viem';
import {customLaunchDeployments,isHookLaunchDeployment,type Deployment} from './config';
import type {Store,Token,Withdrawal} from '../src/lib/domain';
import type {PoolMarket} from '../src/lib/token-market';
import type {TokenChart,TokenTrades} from '../src/lib/token-api-types';
import {mergePlatformFunding,type PlatformFunding} from '../src/lib/platform-funding';
import {xAvatarUrl} from './x-users';
export type DatabaseInput={pool:Pool;deployment:Deployment;address?:string;minimumBlock?:bigint;tokenAddress?:string;purpose?:string};
export class ProjectionError extends Error{constructor(public status:number,public code:string){super(code);}}
// These on-chain launches were used to test the issuance and opening UI.
const hiddenHookTokens=[
 '0x337810241af1bb594c0e9c12d30ca392f57b945e',
 '0xdc023cccf385ed2bbe5cb8e44c7616e9b7c612bc',
 '0x3500482fde1a5e21b6142152499455d50ca3b419',
];
async function forToken(input:DatabaseInput):Promise<DatabaseInput>{
 const custom=customLaunchDeployments(input.deployment);
 const address=input.tokenAddress?.toLowerCase();
 if(!custom.length||!address)return input;
 if(hiddenHookTokens.includes(address))throw new ProjectionError(404,'tokenNotFound');
 const {rows}=await input.pool.query('SELECT deployment_id FROM stands_tokens WHERE deployment_id=ANY($1::text[]) AND token_address=$2',[custom.map(d=>d.deploymentId),address]);
 const deployment=custom.find(d=>d.deploymentId===rows[0]?.deployment_id);
 return deployment?{...input,deployment}:input;
}
async function read<T>(input:DatabaseInput,fn:(db:PoolClient,state:{block_number:string;block_timestamp:string},resolved:DatabaseInput)=>Promise<T>){
 const db=await input.pool.connect();
 try{
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const state=(await db.query(`SELECT s.* FROM stands_read_model_state s JOIN stands_cursors c USING(deployment_id) WHERE s.deployment_id=$1 AND s.version=3 AND s.block_number=c.block_number`,[input.deployment.deploymentId])).rows[0];
  if(!state||input.minimumBlock!==undefined&&BigInt(state.block_number)<input.minimumBlock)throw new ProjectionError(503,'indexerCatchingUp');
  const value=await fn(db,state,input);await db.query('COMMIT');return value;
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
const display=(raw:string)=>Number(formatEther(BigInt(raw)));
async function tokenRow(db:PoolClient,input:DatabaseInput){
 const row=(await db.query('SELECT data,token_address,deployment_id FROM stands_tokens WHERE deployment_id=$1 AND token_address=$2',[input.deployment.deploymentId,input.tokenAddress!.toLowerCase()])).rows[0];
 if(!row)throw new ProjectionError(404,'tokenNotFound');return row as {data:Token;token_address:string;deployment_id:string};
}
async function windows(db:PoolClient,deployment:string,addresses:string[],asOf:number){
 if(!addresses.length)return new Map<string,PoolMarket['windows']>();
 const {rows}=await db.query(`SELECT t.token_address,w.hours,
  COALESCE(v.volume,0)::text AS volume,COALESCE(v.buys,0)::integer AS buys,COALESCE(v.sells,0)::integer AS sells,p.sqrt_price_x96
  FROM stands_tokens t CROSS JOIN (VALUES (1),(6),(24)) w(hours)
  LEFT JOIN LATERAL (SELECT SUM(abs(amount0)) AS volume,COUNT(*) FILTER(WHERE amount0<0) AS buys,COUNT(*) FILTER(WHERE amount0>0) AS sells
   FROM stands_swaps WHERE deployment_id=t.deployment_id AND token_address=t.token_address AND event_timestamp>$3::bigint-w.hours*3600000::bigint AND event_timestamp<=$3) v ON true
  LEFT JOIN LATERAL (SELECT sqrt_price_x96 FROM stands_swaps WHERE deployment_id=t.deployment_id AND token_address=t.token_address AND event_timestamp<=$3::bigint-w.hours*3600000::bigint ORDER BY block_number DESC,log_index DESC LIMIT 1) p ON true
  WHERE t.deployment_id=$1 AND t.token_address=ANY($2::text[])`,[deployment,addresses,asOf]);
 const result=new Map<string,NonNullable<PoolMarket['windows']>>();
 for(const row of rows){const value=result.get(row.token_address)??{};value[row.hours]={volumeWei:row.volume,buys:row.buys,sells:row.sells,referenceSqrtPriceX96:row.sqrt_price_x96};result.set(row.token_address,value);}
 return result;
}
function snapshot(input:DatabaseInput):Promise<Store>{
 return read(input,async(db,state)=>{
  const d=input.deployment.deploymentId,address=input.address?.toLowerCase()??null;
  const {rows}=await db.query(`SELECT t.*,m.description,m.image,m.x_url,m.telegram_url,m.website_url,m.token_address AS metadata_address,
   x.username,x.name AS x_name,x.avatar_url
   FROM stands_tokens t LEFT JOIN stands_token_metadata m ON m.chain_id=$2 AND m.token_address=t.token_address
   LEFT JOIN stands_x_users x ON x.x_user_id=t.target_x_id
   WHERE t.deployment_id=$1 AND ($3::text IS NULL OR t.token_address=$3) AND t.token_address<>ALL($6::text[])
   AND ($4::boolean=false OR t.creator=$5 OR t.recipient_wallet=$5
    OR t.target_x_id=(SELECT x_user_id FROM stands_x_bindings WHERE wallet_address=$5)
    OR EXISTS(SELECT 1 FROM stands_holders h WHERE h.deployment_id=t.deployment_id AND h.token_address=t.token_address AND h.wallet=$5 AND h.amount>0))
   ORDER BY t.launch_id`,[d,input.deployment.chainId,input.tokenAddress?.toLowerCase()??null,input.purpose==='portfolio',address,isHookLaunchDeployment(input.deployment)?hiddenHookTokens:[]]);
  const asOf=Number(state.block_timestamp)*1000;
  const stats=await windows(db,d,rows.map(r=>r.token_address),asOf);
  const tokens:Token[]=[];
  for(const row of rows){
   const token=row.data as Token;
   token.description=row.description??token.description;token.image=row.image??token.image;token.xUrl=row.x_url??token.xUrl;token.telegramUrl=row.telegram_url??token.telegramUrl;token.websiteUrl=row.website_url??token.websiteUrl;
   if(row.target_x_id!=='0')token.target={id:row.target_x_id,handle:row.username??row.target_x_id,name:row.x_name??('X #'+row.target_x_id),avatarUrl:xAvatarUrl(row.avatar_url),art:'brand',color:'#eee'};
   if(token.onchain){
    token.onchain.blockNumber=state.block_number;token.onchain.metadataReady=!!row.metadata_address||token.onchain.metadataReady;
    if(token.onchain.market){
     const market=token.onchain.market;market.asOf=asOf;market.windows=stats.get(row.token_address);
     for(const window of Object.values(market.windows??{}))window.referenceSqrtPriceX96??=market.initialSqrtPriceX96;
    }
    {
     const holders=(await db.query('SELECT wallet,amount::text,count(*) OVER() AS total FROM stands_holders WHERE deployment_id=$1 AND token_address=$2 AND amount>0 ORDER BY amount DESC,wallet LIMIT 10',[d,row.token_address])).rows;
     token.onchain.holders=holders.map(h=>({address:h.wallet,amount:display(h.amount),creator:h.wallet===row.creator}));token.onchain.holderCount=Number(holders[0]?.total??0);
    }
   }
   tokens.push(token);
  }
  const withdrawals:Withdrawal[]=[];
  if(input.purpose==='portfolio'&&address){
   const claims=(await db.query('SELECT * FROM stands_claims WHERE deployment_id=$1 AND wallet=$2 ORDER BY block_number DESC,log_index DESC,role',[d,address])).rows;
   for(const c of claims)withdrawals.push({id:c.transaction_hash+':'+c.log_index+':'+c.role,tokenId:c.launch_id,wallet:c.wallet,role:c.role,amount:display(c.amount),at:Number(c.event_timestamp)});
  }
  let platformFunding:PlatformFunding|undefined;
  if(input.purpose==='platform'){
   const ids=[d,...customLaunchDeployments(input.deployment).map(deployment=>deployment.deploymentId)];
   const {rows}=await db.query<{deployment_id:string;data:PlatformFunding}>(`SELECT f.deployment_id,f.data FROM stands_platform_funding f
    JOIN stands_read_model_state s USING(deployment_id) JOIN stands_cursors c USING(deployment_id)
    WHERE f.deployment_id=ANY($1::text[]) AND s.version=3 AND s.block_number=c.block_number
    ORDER BY array_position($1::text[],f.deployment_id)`,[ids]);
   const core=rows.find(row=>row.deployment_id===d);
   if(core)platformFunding=mergePlatformFunding(core.data,rows.filter(row=>row.deployment_id!==d).map(row=>row.data));
  }
  return {platformFunding,version:2,revision:Number(state.block_number),tokens,balance:0,holdings:{},withdrawals,events:[]};
 });
}
export function createDatabaseProjection(){return {
 snapshot:async(input:DatabaseInput):Promise<Store>=>{
  if(input.tokenAddress)return snapshot(await forToken(input));
  const custom=customLaunchDeployments(input.deployment);
  if(!custom.length||input.purpose!=='list')return snapshot(input);
  const [core,...hooks]=await Promise.all([
   snapshot(input),
   ...custom.map(deployment=>snapshot({...input,deployment}).catch(error=>{
    if(error instanceof ProjectionError&&error.code==='indexerCatchingUp')return;
    throw error;
   })),
  ]);
  return hooks.reduce<Store>((store,hook)=>hook?{
   ...store,revision:Math.max(store.revision,hook.revision),tokens:[...store.tokens,...hook.tokens],
  }:store,core);
 },
 chart:async(input:DatabaseInput):Promise<TokenChart>=>read(await forToken(input),async(db,state,resolved)=>{
  const row=await tokenRow(db,resolved),market=row.data.onchain?.market;
  if(!market)return {market:undefined,createdAt:row.data.createdAt,revision:Number(state.block_number)};
  const swaps=(await db.query('SELECT amount0::text,sqrt_price_x96,event_timestamp FROM stands_swaps WHERE deployment_id=$1 AND token_address=$2 ORDER BY block_number,log_index',[row.deployment_id,row.token_address])).rows;
  return {market:{initialSqrtPriceX96:market.initialSqrtPriceX96,sqrtPriceX96:market.sqrtPriceX96,asOf:Number(state.block_timestamp)*1000,swaps:swaps.map(s=>({amount0:s.amount0,sqrtPriceX96:s.sqrt_price_x96,at:Number(s.event_timestamp)}))},createdAt:row.data.createdAt,revision:Number(state.block_number)};
 }),
 trades:async(input:DatabaseInput&{page:number;anchor?:string|null}):Promise<TokenTrades>=>read(await forToken(input),async(db,state,resolved)=>{
  const row=await tokenRow(db,resolved),d=row.deployment_id;
  let anchorBlock:string|null=null,anchorIndex:number|null=null;
  if(input.anchor){
   const [hash,index]=input.anchor.split(':');
   const anchor=(await db.query('SELECT block_number,log_index FROM stands_swaps WHERE deployment_id=$1 AND token_address=$2 AND transaction_hash=$3 AND log_index=$4',[d,row.token_address,hash,Number(index)])).rows[0];
   if(!anchor)throw new ProjectionError(400,'invalidPagination');anchorBlock=anchor.block_number;anchorIndex=anchor.log_index;
  }
  const values=[d,row.token_address,anchorBlock,anchorIndex];
  const where='deployment_id=$1 AND token_address=$2 AND ($3::numeric IS NULL OR (block_number,log_index)<=($3::numeric,$4::integer))';
  const total=Number((await db.query('SELECT count(*) AS total FROM stands_swaps WHERE '+where,values)).rows[0].total);
  const rows=(await db.query('SELECT * FROM stands_swaps WHERE '+where+' ORDER BY block_number DESC,log_index DESC LIMIT 10 OFFSET $5',[...values,(input.page-1)*10])).rows;
  const items:TokenTrades['items']=rows.map(s=>({amount0:s.amount0,amount1:s.amount1??undefined,sqrtPriceX96:s.sqrt_price_x96,at:Number(s.event_timestamp),account:s.account??undefined,txHash:s.transaction_hash,logIndex:s.log_index,fee:s.fee??undefined}));
  return {items,revision:Number(state.block_number),anchor:input.anchor??(rows[0]?rows[0].transaction_hash+':'+rows[0].log_index:null),pagination:{page:input.page,pageSize:10,total,totalPages:Math.ceil(total/10)}};
 }),
 holders:async(input:DatabaseInput)=>read(await forToken(input),async(db,state,resolved)=>{
  const row=await tokenRow(db,resolved);
  const holders=(await db.query('SELECT wallet,amount::text FROM stands_holders WHERE deployment_id=$1 AND token_address=$2 AND amount>0 ORDER BY amount DESC,wallet',[row.deployment_id,row.token_address])).rows;
  return {items:holders.map(h=>({address:h.wallet,amount:display(h.amount),creator:h.wallet===row.data.creator.toLowerCase()})),revision:Number(state.block_number)};
 }),
};}
