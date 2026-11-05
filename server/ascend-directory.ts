import type { IncomingMessage, ServerResponse } from 'node:http';
import { encodeAbiParameters, isAddress, keccak256, toEventSelector, type Address, type Hex } from 'viem';
import routes from '../contracts/ascend-routes.json';
import { normalizeProjectLink, type ProjectLinkKind } from '../src/lib/project-links';
import { externalMarketAdapter, verifyAscend, boxaHypeAbi } from '../src/lib/boxa';
import { stands } from '../src/lib/contracts';
import { MULTICALL3_ADDRESS } from '../src/config/multicall';
import { DirectoryCache } from './directory-cache';
import { getServerRpc } from './rpc';
import type { BoxaCandle, BoxaDirectoryToken, BoxaMarketTrade, BoxaMarketWindow } from '../shared/boxa-directory';

const prefix = '/api/markets/ascend';
const periods = ['1h', '6h', '24h'] as const;
const sorts = ['volume', 'change', 'liquidity', 'newest', 'mcap'];
const swapTopic = toEventSelector('Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)');
const catalogue = new DirectoryCache<Candidate[]>(45_000, 300_000);
const histories = new DirectoryCache<BoxaCandle[]>(25_000, 120_000);
const tradeCache = new DirectoryCache<BoxaMarketTrade[]>(20_000, 120_000);
const metrics = new DirectoryCache<BoxaDirectoryToken[]>(45_000, 180_000);
type Json = Record<string, unknown>;
type Candidate = { token: Address; id: Hex; raw: Json; row: BoxaDirectoryToken };
const object = (value: unknown): Json => value && typeof value === 'object' ? value as Json : {};
const str = (value: unknown) => typeof value === 'string' ? value : '';
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
function address(value: unknown) {
  const lower = str(value).toLowerCase();
  return isAddress(lower) ? lower : undefined;
}
function link(value: unknown, kind: ProjectLinkKind) {
  try { return normalizeProjectLink(str(value).slice(0, 2048), kind); } catch { return undefined; }
}
function art(value: unknown) {
  const raw = str(value).trim();
  if (/^https:\/\//i.test(raw)) return raw;
  const cid = raw.replace(/^ipfs:\/\//, '');
  if (/^(?:baf[a-z2-7]{20,120}|Qm[1-9A-HJ-NP-Za-km-z]{44})$/.test(cid)) return 'https://app.ascendlaunch.xyz/token-art/' + cid;
}
export function ascendCandidate(value: unknown): Candidate | null {
  const raw = object(value), token = address(raw.token), quote = address(raw.quote), id = str(raw.pool_id).toLowerCase();
  if (!token || quote !== routes.whype.toLowerCase() || token === quote || raw.quote_decimals !== 18
    || address(raw.pool_manager) !== routes.manager.toLowerCase() || raw.tick_spacing !== routes.tickSpacing
    || !/^0x[\da-f]{64}$/.test(id) || !address(raw.creator) || !number(raw.launched_at)) return null;
  const first = token < quote;
  const expected = keccak256(encodeAbiParameters([
    {type:'address'},{type:'address'},{type:'uint24'},{type:'int24'},{type:'address'},
  ], [first ? token : quote, first ? quote : token, routes.fee, routes.tickSpacing, routes.hook as Address]));
  if (id !== expected) return null;
  const price = number(raw.last_price), supply = str(raw.total_supply);
  const fdv = /^\d+$/.test(supply) && price != null ? Number(supply) / 1e18 * price : undefined;
  return {
    token, id: expected, raw,
    row: {
      address: token, pool: expected, poolVersion: 'v4', quoteAsset: quote, creator: address(raw.creator),
      name: str(raw.name).slice(0, 150), symbol: str(raw.symbol).slice(0, 50), createdAt: number(raw.launched_at),
      marketImage: art(raw.image), description: str(raw.description).trim().slice(0, 1000) || undefined,
      websiteUrl: link(raw.website, 'website'), xUrl: link(raw.twitter, 'x'), telegramUrl: link(raw.telegram, 'telegram'),
      priceHype: price, marketCapHype: number(raw.mcap), fdvHype: fdv, holders: number(raw.holders),
      windows: { volumeHype: {'24h': number(raw.volume_24h)}, changePct: {'24h': number(raw.change_24h)} },
    },
  };
}
async function upstream(path: string) {
  const url = new URL(routes.indexer + path);
  url.searchParams.set('deployment', routes.chainId + ':' + routes.hook.toLowerCase());
  url.searchParams.set('g', '2');
  const load = () => fetch(url, { headers: {Accept:'application/json'}, redirect:'error', signal:AbortSignal.timeout(10_000) });
  let response = await load();
  if ([429, 502, 503, 504].includes(response.status)) {
    await response.body?.cancel();
    await new Promise(resolve => setTimeout(resolve, 500));
    response = await load();
  }
  if (!response.ok || response.headers.get('x-ascend-chain-id') !== String(routes.chainId)
    || response.headers.get('x-ascend-launchpad')?.toLowerCase() !== routes.hook.toLowerCase()
    || response.headers.get('x-ascend-readiness') !== 'ready') throw Error('Ascend index unavailable (' + response.status + ')');
  return response;
}
async function allCandidates() {
  const seen = new Set<string>(), rows = new Map<Hex, Candidate>();
  let cursor = '';
  for (let pages = 0; pages < 20; pages++) {
    const response = await upstream('/pools?' + new URLSearchParams({limit:'500', cursor}));
    const body: unknown = await response.json(), next = response.headers.get('x-ascend-next-cursor');
    if (!Array.isArray(body) || body.length > 500 || !response.headers.get('x-ascend-snapshot')) throw Error('Invalid Ascend directory');
    for (const raw of body) {
      const candidate = ascendCandidate(raw);
      if (candidate) rows.set(candidate.id, candidate);
    }
    if (next === 'end') return [...rows.values()];
    if (!next || seen.has(next) || !body.length) throw Error('Invalid Ascend pagination');
    seen.add(next); cursor = next;
  }
  throw Error('Ascend directory exceeded page limit');
}
async function loadTop() {
  const ranked = (await allCandidates()).sort((a,b) => (b.row.marketCapHype ?? -Infinity) - (a.row.marketCapHype ?? -Infinity) || a.token.localeCompare(b.token));
  await verifyAscend(getServerRpc());
  const checked: Candidate[] = [], tokens = new Set<Address>();
  for (let offset = 0; offset < ranked.length && checked.length < routes.topLimit; offset += 100) {
    const batch = ranked.slice(offset, offset + 100);
    const results = await getServerRpc().multicall({
      multicallAddress: MULTICALL3_ADDRESS, allowFailure: false, batchSize: 16_384,
      contracts: batch.map(({token})=>({address:externalMarketAdapter('ascend'),abi:boxaHypeAbi,functionName:'tradablePool',args:[token]})),
    });
    for (let i = 0; i < batch.length && checked.length < routes.topLimit; i++) {
      const item = batch[i];
      if (results[i][1] === 1 && results[i][0].toLowerCase() === item.id && !tokens.has(item.token)) {
        checked.push(item); tokens.add(item.token);
      }
    }
  }
  return checked;
}
const top = () => catalogue.get('top100', loadTop);
const selected = async (token: Address) => (await top()).find(row=>row.token===token) ?? null;

async function bars(row: Candidate, day: boolean) {
  return histories.get(row.id + ':' + day, async () => {
    const tf = day ? '5m' : '1m', width = day ? 300 : 120;
    const response = await upstream('/pools/' + row.id + '/candles?' + new URLSearchParams({tf,limit:day?'300':'400'}));
    const body: unknown = await response.json();
    if (!Array.isArray(body) || body.length > 3000) throw Error('Invalid Ascend candles');
    const now = Math.floor(Date.now()/1000), since = Math.floor((now - (day?86_400:21_600))/width)*width;
    const result = new Map<number,BoxaCandle>();
    for (const raw of [...body].sort((a,b)=>(number(object(a).t)??0)-(number(object(b).t)??0))) {
      const r = object(raw), at=number(r.t), open=number(r.o), high=number(r.h), low=number(r.l), close=number(r.c), volume=number(r.v);
      if (!at || !Number.isSafeInteger(at) || at<since || at>now+60 || at%(day?300:60)!==0
        || !open || !high || !low || !close || Math.min(open,high,low,close)<=0
        || high<Math.max(open,close) || low>Math.min(open,close) || volume==null || volume<0) continue;
      const time=Math.floor(at/width)*width, old=result.get(time);
      if (old) {old.high=Math.max(old.high,high);old.low=Math.min(old.low,low);old.close=close;old.volumeHype+=volume;}
      else result.set(time,{time,open,high,low,close,volumeHype:volume});
    }
    return [...result.values()];
  });
}
async function recent(row: Candidate) {
  return tradeCache.get(row.id,async()=>{
    const response=await upstream('/pools/'+row.id+'/swaps?limit=12');
    const body: unknown=await response.json();
    if(!Array.isArray(body)||body.length>100)throw Error('Invalid Ascend trades');
    const result=new Map<string,BoxaMarketTrade>();
    let eligible=0,receipts=0;
    await Promise.all(body.slice(0,12).map(async raw=>{
      const r=object(raw),hash=str(r.tx_hash) as Hex,at=number(r.timestamp),index=number(r.log_index);
      const hype=number(r.volume_quote),tokenRaw=str(r.amount_token),side=r.is_buy;
      if(str(r.pool_id).toLowerCase()!==row.id || !/^0x[\da-f]{64}$/i.test(hash) || !at || !Number.isSafeInteger(at)
        || index==null || !Number.isSafeInteger(index) || index<0 || !hype || hype<=0
        || !/^\d+$/.test(tokenRaw) || !/[1-9]/.test(tokenRaw) || (side!==0&&side!==1))return;
      eligible++;
      const receipt=await getServerRpc().getTransactionReceipt({hash}).catch(()=>null);
      if(receipt)receipts++;
      if(receipt?.status!=='success'||!receipt.logs.some(log=>log.logIndex===index
        &&log.address.toLowerCase()===routes.manager.toLowerCase()&&log.topics[0]===swapTopic&&log.topics[1]?.toLowerCase()===row.id))return;
      result.set(hash+':'+index,{hash,logIndex:index,at:at*1000,side:side===1?'buy':'sell',hype,tokens:Number(tokenRaw)/1e18,trader:address(r.trader)});
    }));
    if(eligible&&!receipts)throw Error('Ascend trade receipts unavailable');
    return [...result.values()].sort((a,b)=>b.at-a.at||b.logIndex-a.logIndex);
  });
}

async function periodRows(period: BoxaMarketWindow) {
  const ranked=await top();
  if(period==='24h')return {rows:ranked.map(row=>row.row),pending:false};
  const loading=metrics.get(period,async()=>{
    // The official rollup exposes 24h metrics only. Derive shorter volume and
    // price changes from real candles instead of relabeling its 24h figures.
    const result: BoxaDirectoryToken[]=Array(ranked.length);
    let next=0;
    const since=Math.floor(Date.now()/1000)-(period==='1h'?3600:21600);
    await Promise.all(Array.from({length:3},async()=>{
      for(;;){
        const i=next++; if(i>=ranked.length)return;
        const row=ranked[i],history=await bars(row,false).catch(()=>null);
        if(!history){result[i]=row.row;continue;}
        const active=history.filter(bar=>bar.time>=since);
        const prior=history.filter(bar=>bar.time<=since).at(-1);
        const enough=prior || (row.row.createdAt!=null && row.row.createdAt>=since);
        const open=prior?.close??active[0]?.open,close=active.at(-1)?.close;
        result[i]={...row.row,windows:{
          ...row.row.windows,
          volumeHype:{...row.row.windows?.volumeHype,[period]:enough?active.reduce((sum,bar)=>sum+bar.volumeHype,0):undefined},
          changePct:{...row.row.windows?.changePct,[period]:enough&&open&&close?(close/open-1)*100:undefined},
        }};
      }
    }));
    return result;
  });
  // Populate the list immediately while optional shorter-period metrics load.
  // Frontend polling fills the figures in without blanking the token catalogue.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      loading.then(rows=>({rows,pending:false})),
      new Promise<{rows:BoxaDirectoryToken[];pending:boolean}>(resolve=>{
        timer=setTimeout(()=>resolve({rows:ranked.map(row=>row.row),pending:true}),350);
      }),
    ]);
  }finally{clearTimeout(timer);}
}
export function warmAscendDirectory() {
  if(!stands.ascendAdapter)return()=>{};
  const warm=()=>{void top().catch(()=>undefined);};
  warm();
  const timer=setInterval(warm,15_000);timer.unref();
  return()=>clearInterval(timer);
}
export async function handleAscendDirectory(req: IncomingMessage,res:ServerResponse,url:URL) {
  const resource=url.pathname.match(/^\/api\/markets\/ascend\/(0x[\da-f]{40})\/(trades|candles)$/i);
  if(url.pathname!==prefix&&!resource)return false;
  const send=(status:number,data:unknown)=>{
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(JSON.stringify(status===200?{success:true,data}:{success:false,error:{code:data}}));
  };
  if(req.method!=='GET'){res.setHeader('Allow','GET');send(405,'methodNotAllowed');return true;}
  if(!stands.ascendAdapter){send(404,'ascendUnavailable');return true;}
  try{
    if(resource){
      const row=await selected(resource[1].toLowerCase() as Address);
      if(!row){send(404,'ascendPoolUnavailable');return true;}
      if(resource[2].toLowerCase()==='trades')send(200,{items:await recent(row)});
      else{
        const span=url.searchParams.get('span')??'6h';
        if(span!=='6h'&&span!=='24h'){send(400,'invalidMarketQuery');return true;}
        send(200,{candles:await bars(row,span==='24h'),observedAt:Math.floor(Date.now()/1000),candleWidth:span==='24h'?300:120});
      }
      return true;
    }
    const search=(url.searchParams.get('search')??'').trim().toLowerCase(),sort=url.searchParams.get('sort')??'mcap';
    const period=(url.searchParams.get('window')??'24h') as BoxaMarketWindow,offset=url.searchParams.get('offset')??'0';
    if(search.length>100||!sorts.includes(sort)||!periods.includes(period)||!/^\d{1,7}$/.test(offset)){send(400,'invalidMarketQuery');return true;}
    const data=await periodRows(period);
    const rows=data.rows.filter(row=>[row.name,row.symbol,row.address].some(value=>value?.toLowerCase().includes(search)));
    const metric=(row:BoxaDirectoryToken)=>(sort==='volume'?row.windows?.volumeHype?.[period]:sort==='change'?row.windows?.changePct?.[period]
      :sort==='newest'?row.createdAt:sort==='liquidity'?row.tvlHype:row.marketCapHype)??-Infinity;
    rows.sort((a,b)=>metric(b)-metric(a)||a.address.localeCompare(b.address));
    const start=Number(offset),items=rows.slice(start,start+50);
    send(200,{items,total:rows.length,nextOffset:start+items.length<rows.length?start+items.length:null,metricsPending:data.pending||undefined});
  }catch(error){
    console.warn('Ascend market request failed:',error instanceof Error?error.message.split('\n')[0]:'unknown');
    send(502,'ascendUnavailable');
  }
  return true;
}
