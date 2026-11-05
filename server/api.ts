import {isStandsDeployment} from './config';
import {tokenSummary,tokenDetail,platformStats} from './token-resources';
import type {Store} from '../src/lib/domain';
import { createIpfsHandler, IpfsError } from './ipfs';
import {createDatabaseProjection,ProjectionError,type DatabaseInput} from './database-projection';
import { createXLookup, XLookupError } from './x-users';
import { existsSync } from 'node:fs';
import { authHandler, AuthError, loadAuthConfig, type AuthConfig } from './auth';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { isAddress } from 'viem';
import type { Pool } from 'pg';
import { loadDeployment, integer, type Deployment } from './config';
import { createPool } from './db';
import { handleBoxaDirectory, warmBoxaDirectory } from './boxa-directory';
import { handleRonspadDirectory, warmRonspadDirectory } from './ronspad-directory';
import { handleKleosDirectory, warmKleosDirectory } from './kleos-directory';
import { handleHypePrice, getHypePriceQuote } from './hype-price';
import { handleAscendDirectory, warmAscendDirectory } from './ascend-directory';
import {createSharePreview} from './share-preview';
import {tokenShareContent} from '../src/lib/share-content';
import {bn} from '../src/lib/number';
import {isPlatformToken} from '../src/lib/domain';
import type {BoxaDirectoryToken,ExternalMarketSource} from '../shared/boxa-directory';
export type Projection = {
  chart?:(input:DatabaseInput)=>Promise<unknown>;
  trades?:(input:DatabaseInput&{page:number;anchor?:string|null})=>Promise<unknown>;
  holders?:(input:DatabaseInput)=>Promise<unknown>;
  snapshot: (input: { pool: Pool; deployment: Deployment; address?: string; minimumBlock?: bigint;tokenAddress?:string;purpose?:string }) => Promise<unknown>;
};
const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
};
export function createApi(pool: Pool, deployment?: Deployment, projection?: Projection, authConfig = loadAuthConfig(), lookupX = createXLookup(pool)) {
  const handleAuth = authHandler(pool, authConfig);
  const handleIpfs = createIpfsHandler(pool, authConfig?.origin);
  const projections=new Map<string,{at:number;pending:Promise<unknown>}>();
  const project=(input:Parameters<Projection['snapshot']>[0])=>{
    const key=JSON.stringify([input.tokenAddress?.toLowerCase(),input.address?.toLowerCase(),input.purpose,input.minimumBlock?.toString()]);
    const cached=projections.get(key);
    if(cached&&Date.now()-cached.at<1000)return cached.pending;
    if(projections.size>1000)for(const [key,value] of projections)if(Date.now()-value.at>1000)projections.delete(key);
    const entry={at:Infinity,pending:Promise.resolve(undefined) as Promise<unknown>};
    entry.pending=projection!.snapshot(input).then(value=>{entry.at=Date.now();return value;}).catch(error=>{projections.delete(key);throw error;});projections.set(key,entry);return entry.pending;
  };
  const handleShare=createSharePreview({load:async request=>{
    if(request.source&&request.address){
      const price=await getHypePriceQuote();
      const endpoint=`http://127.0.0.1:${integer(process.env.API_PORT,3001,1)}/api/markets/${request.source}?`+new URLSearchParams({search:request.address,sort:'mcap',window:'24h',offset:'0'});
      const response=await fetch(endpoint,{signal:AbortSignal.timeout(12_000),redirect:'error'});
      const body=await response.json() as {success?:boolean;data?:{items?:BoxaDirectoryToken[]}};
      const token=body.success?body.data?.items?.find(t=>t.address.toLowerCase()===request.address):undefined;
      if(!token)return;
      const usd=(v:unknown)=>price&&typeof v==='number'&&Number.isFinite(v)&&v>=0?bn(v).times(price.price).toNumber():null;
      const mc=usd(token.marketCapHype),change=token.windows?.changePct?.['24h'];
      return {id:token.address,name:token.name||token.address,symbol:token.symbol||'—',source:({boxa:'Boxa',ronspad:'Ronspad',kleos:'Kleos',ascend:'Ascend'} as const)[request.source as ExternalMarketSource],art:'brand',color:'#eee',image:token.marketImage??undefined,
        kind:'market',state:'external',verified:false,valuation:mc===null?'FDV':'MC',valuationUsd:mc??usd(token.fdvHype),change24h:typeof change==='number'&&Number.isFinite(change)?change:null,reward:null,deadline:null};
    }
    if(!deployment||!projection)return;
    const tokenAddress=request.address??(request.platform?(await pool.query("SELECT token_address FROM stands_tokens WHERE deployment_id=$1 AND data #>> '{onchain,platformToken}'='true' ORDER BY launch_id LIMIT 1",[deployment.deploymentId])).rows[0]?.token_address:undefined);
    if(!tokenAddress)return;
    const snapshot=await project({pool,deployment,tokenAddress,purpose:'list'}) as Store;
    const token=snapshot.tokens.find(t=>request.platform?isPlatformToken(t):t.address.toLowerCase()===request.address);
    if(!token)return;
    const price=request.intent==='endorsement'&&token.mode==='invite'&&token.target?null:await getHypePriceQuote();
    return tokenShareContent(token,Date.now(),request.intent,true,!!price&&!!token.onchain?.market,price?.price??NaN);
  }});
  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if(await handleShare(req,res,url))return;
      if (await handleHypePrice(req, res, url)) return;
      if (await handleBoxaDirectory(req, res, url)) return;
      if (await handleRonspadDirectory(req, res, url)) return;
      if (await handleKleosDirectory(req, res, url)) return;
      if (await handleAscendDirectory(req, res, url)) return;
      if (await handleAuth(req, res, url)) return;
      if (await handleIpfs(req, res, url)) return;
      if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); send(res, 405, { success: false, error: { code: 'methodNotAllowed' } }); return; }
      if (url.pathname === '/api/x/users') {
        const data = await lookupX(url.searchParams.get('username') || '');
        send(res, 200, { success: true, data }); return;
      }
      if (!deployment) {
        if (url.pathname === '/api/health') { send(res, 200, { success: true, data: { chainId: authConfig?.chainId ?? null, deploymentId: null, indexedBlock: null, updatedAt: null, projectionReady: false } }); return; }
        send(res, 503, { success: false, error: { code: 'protocolNotConfigured' } }); return;
      }
      const address = url.searchParams.get('address') || undefined;
      if (address && !isAddress(address)) { send(res, 400, { success: false, error: { code: 'invalidAddress' } }); return; }
      if (url.pathname === '/api/health') {
        const { rows } = await pool.query('SELECT block_number,updated_at FROM stands_cursors WHERE deployment_id=$1', [deployment.deploymentId]);
        send(res, 200, { success: true, data: { chainId: deployment.chainId, deploymentId: deployment.deploymentId,
          indexedBlock: rows[0]?.block_number ?? null, updatedAt: rows[0]?.updated_at ?? null, projectionReady: !!projection } }); return;
      }
      if (url.pathname === '/api/events') {
        const rawLimit = url.searchParams.get('limit');
        const limit = rawLimit === null ? 50 : Number(rawLimit);
        const cursor = url.searchParams.get('before');
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || (cursor !== null && !/^\d+:\d+$/.test(cursor))) {
          send(res, 400, { success: false, error: { code: 'invalidPagination' } }); return;
        }
        const [block, index] = cursor?.split(':') || [];
        const { rows } = await pool.query(`SELECT block_number AS "blockNumber",transaction_hash AS "transactionHash",
          log_index AS "logIndex",address,event_name AS "eventName",args FROM stands_events
          WHERE deployment_id=$1 AND ($2::text IS NULL OR address=$2)
          AND ($3::numeric IS NULL OR (block_number,log_index)<($3::numeric,$4::integer))
          ORDER BY block_number DESC,log_index DESC LIMIT $5`, [deployment.deploymentId, address?.toLowerCase() ?? null, block ?? null, index ?? null, limit + 1]);
        const items = rows.slice(0, limit), last = items.at(-1);
        send(res, 200, { success: true, data: { items, nextCursor: rows.length > limit && last ? `${last.blockNumber}:${last.logIndex}` : null } }); return;
      }
      const tokenRoute=url.pathname.match(/^\/api\/tokens\/(0x[0-9a-fA-F]{40})(?:\/(chart|trades|holders))?$/);
      if(url.pathname==='/api/tokens'||url.pathname==='/api/portfolio'||url.pathname==='/api/platform'||tokenRoute){
        if(!projection){send(res,503,{success:false,error:{code:'protocolNotConfigured'}});return;}
        const rawBlock=url.searchParams.get('minBlock');
        if(rawBlock!==null&&!/^\d{1,20}$/.test(rawBlock)){send(res,400,{success:false,error:{code:'invalidBlock'}});return;}
        const rawPage=url.searchParams.get('page')||'1';
        if(tokenRoute?.[2]==='trades'&&(!/^[1-9]\d{0,6}$/.test(rawPage))){send(res,400,{success:false,error:{code:'invalidPagination'}});return;}
        const purpose=tokenRoute?(tokenRoute[2]?'history':'detail'):url.pathname==='/api/tokens'?'list':url.pathname==='/api/portfolio'?'portfolio':'platform';
        if(purpose==='portfolio'&&!address){send(res,400,{success:false,error:{code:'invalidAddress'}});return;}
        const resourceInput={pool,deployment,address,minimumBlock:rawBlock===null?undefined:BigInt(rawBlock),tokenAddress:tokenRoute?.[1],purpose};
        if(tokenRoute?.[2]==='trades'&&projection.trades){
          const anchor=url.searchParams.get('anchor');
          if(anchor!==null&&!/^0x[0-9a-fA-F]{64}:\d+$/.test(anchor)){send(res,400,{success:false,error:{code:'invalidPagination'}});return;}
          send(res,200,{success:true,data:await projection.trades({...resourceInput,page:Number(rawPage),anchor})});return;
        }
        if(tokenRoute?.[2]==='chart'&&projection.chart){send(res,200,{success:true,data:await projection.chart(resourceInput)});return;}
        if(tokenRoute?.[2]==='holders'&&projection.holders){send(res,200,{success:true,data:await projection.holders(resourceInput)});return;}
        const snapshot=await project(resourceInput) as Store;
        if(url.pathname==='/api/tokens'){send(res,200,{success:true,data:{items:snapshot.tokens.map(token=>tokenSummary(token,url.searchParams.get('view')==='markets')),revision:snapshot.revision}});return;}
        if(url.pathname==='/api/portfolio'){send(res,200,{success:true,data:{...snapshot,tokens:snapshot.tokens.map(tokenDetail)}});return;}
        if(url.pathname==='/api/platform'){send(res,200,{success:true,data:platformStats(snapshot)});return;}
        const token=snapshot.tokens.find(t=>t.address.toLowerCase()===tokenRoute?.[1].toLowerCase());
        if(!token){send(res,404,{success:false,error:{code:'tokenNotFound'}});return;}
        const market=token.onchain?.market;
        if(tokenRoute?.[2]==='chart'){send(res,200,{success:true,data:{market:market?{initialSqrtPriceX96:market.initialSqrtPriceX96,sqrtPriceX96:market.sqrtPriceX96,asOf:market.asOf,swaps:market.swaps.map(({amount0,sqrtPriceX96,at})=>({amount0,sqrtPriceX96,at}))}:undefined,createdAt:token.createdAt,revision:snapshot.revision}});return;}
        if(tokenRoute?.[2]==='holders'){send(res,200,{success:true,data:{items:token.onchain?.holders??[],revision:snapshot.revision}});return;}
        if(tokenRoute?.[2]==='trades'){
          const all=[...(market?.swaps??[])].reverse();
          const anchor=url.searchParams.get('anchor');
          if(anchor!==null&&!/^0x[0-9a-fA-F]{64}:\d+$/.test(anchor)){send(res,400,{success:false,error:{code:'invalidPagination'}});return;}
          const start=anchor?all.findIndex(row=>row.txHash+':'+row.logIndex===anchor):0;
          const rows=start<0?[]:all.slice(start);
          const page=Number(rawPage),pageSize=10;
          send(res,200,{success:true,data:{items:rows.slice((page-1)*pageSize,page*pageSize),revision:snapshot.revision,anchor:anchor??(all[0]?all[0].txHash+':'+all[0].logIndex:null),pagination:{page,pageSize,total:rows.length,totalPages:Math.ceil(rows.length/pageSize)}}});return;
        }
        send(res,200,{success:true,data:{token:tokenDetail(token),revision:snapshot.revision}});return;
      }
      send(res, 404, { success: false, error: { code: 'notFound' } });
    } catch (error) {
      if (error instanceof ProjectionError || error instanceof AuthError || error instanceof XLookupError || error instanceof IpfsError) { send(res, error.status, { success: false, error: { code: error.code } }); return; }
      // Do not expose connection strings, RPC credentials or internal SQL to browsers.
      send(res, 503, { success: false, error: { code: 'serviceUnavailable' } });
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const path = process.env.STANDS_DEPLOYMENT_PATH || 'contracts/deployment.json';
  const deployment = existsSync(path) ? loadDeployment(path) : undefined, pool = createPool();
  if (!deployment && !loadAuthConfig()) throw new Error('Configure authentication or a contract deployment before starting the API');
  let projection: Projection | undefined;
  if (process.env.STANDS_PROJECTION_MODULE) {
    projection = await import(pathToFileURL(resolve(process.env.STANDS_PROJECTION_MODULE)).href);
    if (typeof projection?.snapshot !== 'function') throw new Error('Projection module must export snapshot');
  }
  if (!projection && deployment && isStandsDeployment(deployment)) projection = createDatabaseProjection();
  const server = createApi(pool, deployment, projection);
  server.once('close', warmKleosDirectory(process.env.STANDS_KLEOS_SNAPSHOT_FILE));
  server.once('close', warmBoxaDirectory());
  server.once('close', warmRonspadDirectory());
  server.once('close', warmAscendDirectory());
  server.listen(integer(process.env.API_PORT, 3001, 1), process.env.API_HOST || '127.0.0.1', () => console.log('Stands API listening'));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.close(() => { void pool.end(); }); });
}
