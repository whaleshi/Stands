import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAddress, padHex, parseAbi, toEventSelector, type Address } from 'viem';
import { MULTICALL3_ADDRESS } from '../src/config/multicall';
import { boxaHypeAbi, externalMarketAdapter, verifyRonspad } from '../src/lib/boxa';
import { stands } from '../src/lib/contracts';
import { normalizeProjectLink, type ProjectLinkKind } from '../src/lib/project-links';
import type { BoxaCandle, BoxaDirectoryToken, BoxaMarketTrade, BoxaMarketWindow } from '../shared/boxa-directory';
import { getServerRpc } from './rpc';
import { DirectoryCache } from './directory-cache';

const prefix = '/api/markets/ronspad';
const upstream = 'https://ronspad.fun/api/v1';
const pad = '0x371811b06bd66c93b46f2f1ffd45b65455a2d2a2';
const factory = '0x24e21e3f2b0bb0c166ec3eaff1e615ab14cdd85f';
const whype = '0xba876237b0f021a6c6d852d6c26e107997cc5e81';
const swap = toEventSelector('Swap(address,address,int256,int256,uint160,uint128,int24)');
const logo = parseAbi(['function logo() view returns (string)']);
const windows = ['1h', '6h', '24h'] as const;
const sorts = ['volume', 'change', 'liquidity', 'newest', 'mcap'];
const pageSize = 50;
type Json = Record<string, unknown>;
type RonsRow = { token: Address; pool: Address; row: Json };
type Cache<T> = Map<string, { until: number; value: Promise<T> }>;
const directories = new DirectoryCache<BoxaDirectoryToken[]>();
const details: Cache<BoxaDirectoryToken | null> = new Map();
const trades: Cache<BoxaMarketTrade[] | null> = new Map();
const charts: Cache<{ candles: BoxaCandle[]; observedAt: number; candleWidth: number } | null> = new Map();
const icons: Cache<{ data: Buffer; mime: string } | null> = new Map();

function cached<T>(cache: Cache<T>, key: string, ms: number, load: () => Promise<T>) {
  const entry = cache.get(key);
  if (entry && entry.until > Date.now()) return entry.value;
  if (cache.size >= 128) cache.delete(cache.keys().next().value!);
  const item = { until: Infinity, value: load() };
  cache.set(key, item);
  void item.value.then(
    () => { item.until = Date.now() + ms; },
    () => { if (cache.get(key) === item) cache.delete(key); },
  );
  return item.value;
}

function object(value: unknown): Json {
  return value && typeof value === 'object' ? value as Json : {};
}
const str = (value: unknown) => typeof value === 'string' ? value : '';
const num = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
function address(value: unknown): Address | undefined {
  const lower = str(value).toLowerCase();
  if (isAddress(lower)) return lower;
}
function projectLink(value: unknown, kind: ProjectLinkKind) {
  try { return normalizeProjectLink(str(value).slice(0, 2048), kind); } catch { return undefined; }
}
async function request(path: string) {
  return fetch(upstream + path, { redirect: 'error', signal: AbortSignal.timeout(7000) });
}
async function json(path: string) {
  const response = await request(path);
  if (response.status === 404) return {};
  if (!response.ok) throw new Error('Ronspad index unavailable');
  return object(await response.json());
}

function launch(row: Json): RonsRow | null {
  const terms = object(row.pad), token = address(row.address), pool = address(row.pool);
  if (!token || !pool || row.venue !== 'rons' || row.version !== 'v3' || row.decimals !== 18
    || address(row.factory) !== factory || address(row.whype) !== whype || address(terms.factory) !== pad
    || address(terms.pool) !== pool) return null;
  return { token, pool, row };
}

async function checked(rows: RonsRow[]) {
  if (!rows.length) return [];
  const client = getServerRpc();
  await verifyRonspad(client);
  const result = await client.multicall({
    multicallAddress: MULTICALL3_ADDRESS, batchSize: 8192, allowFailure: false,
    contracts: rows.map(({token}) => ({ address: externalMarketAdapter('ronspad'), abi: boxaHypeAbi, functionName: 'tradablePool', args: [token] })),
  });
  return rows.filter(({pool}, i) => {
    const [id, kind] = result[i];
    return kind === 4 && id.toLowerCase() === padHex(pool, { size: 32 });
  });
}

function market({token, pool, row}: RonsRow, window: BoxaMarketWindow): BoxaDirectoryToken {
  const terms = object(row.pad), flags = object(row.flags), links = object(row.links);
  return {
    address: token, pool, poolVersion: 'v3', quoteAsset: whype,
    name: str(row.name).slice(0, 150), symbol: str(row.symbol).slice(0, 50),
    creator: address(terms.creator), createdAt: num(object(terms.launched).ts),
    description: str(row.description).trim().slice(0, 1000) || undefined,
    marketImage: str(row.icon).startsWith('/api/v1/img/' + token) ? prefix + '/' + token + '/icon' : undefined,
    websiteUrl: projectLink(links.website, 'website'), xUrl: projectLink(links.x, 'x'), telegramUrl: projectLink(links.telegram, 'telegram'),
    priceHype: num(row.priceHype), fdvHype: num(row.fdvHype), tvlHype: num(row.liquidityHype),
    holders: num(row.holders), top10Pct: num(flags.top10Pct),
    windows: {
      volumeHype: { [window]: num(row.volumeHype) }, changePct: { [window]: num(row.change) },
      buys: { [window]: num(row.buys) }, sells: { [window]: num(row.sells) },
    },
  };
}

async function list(window: BoxaMarketWindow) {
  const rows = new Map<Address, RonsRow>();
  let offset = 0;
  do {
    const body = await json(`/tokens?venue=rons&window=${window}&limit=100&offset=${offset}`);
    const total = num(body.total);
    if (!Array.isArray(body.tokens) || total === undefined || total > 2000 || (!body.tokens.length && offset < total)) {
      throw new Error('Invalid Ronspad directory');
    }
    for (const item of body.tokens) {
      const row = launch(object(item));
      if (row) rows.set(row.token, row);
    }
    offset += body.tokens.length;
    if (offset >= total) break;
  } while (true);
  return (await checked([...rows.values()])).map(row => market(row, window));
}

export function warmRonspadDirectory() {
  if (!stands.ronspadAdapter) return () => {};
  const warm = () => { void directories.get('24h', () => list('24h')).catch(() => undefined); };
  warm();
  const timer = setInterval(warm, 15_000);
  timer.unref();
  return () => clearInterval(timer);
}

function detail(token: Address) {
  return cached(details, token, 45_000, async () => {
    const candidate = launch(await json('/token/' + token));
    if (!candidate || candidate.token !== token) return null;
    const [row] = await checked([candidate]);
    if (!row) return null;
    const meta = await json('/token/' + token + '/meta').catch(() => ({}));
    return market({ ...row, row: { ...row.row, ...(address(object(meta).address) === token ? meta : {}) } }, '24h');
  });
}

async function recent(token: Address) {
  const row = await detail(token);
  if (!row?.pool) return null;
  const pool = row.pool;
  const body = await json(`/trades/${token}?limit=12&pool=${pool}`);
  if (!Array.isArray(body.trades)) throw new Error('Invalid Ronspad trades');
  const client = getServerRpc(), results = new Map<string, BoxaMarketTrade>();
  let eligible = 0, receipts = 0;
  await Promise.all(body.trades.slice(0, 12).map(async value => {
    const item = object(value), hash = str(item.tx) as `0x${string}`, ts = num(item.ts), index = num(item.logIndex);
    const hype = num(item.hype), tokens = num(item.amount), side = item.side;
    if (!/^0x[\da-f]{64}$/i.test(hash) || address(item.token) !== token || address(item.pool) !== pool || item.version !== 'v3'
      || ts === undefined || !Number.isSafeInteger(ts) || ts <= 0 || index === undefined || !Number.isSafeInteger(index) || index < 0
      || hype === undefined || hype <= 0 || tokens === undefined || tokens <= 0 || (side !== 'buy' && side !== 'sell')) return;
    eligible++;
    const receipt = await client.getTransactionReceipt({ hash }).catch(() => null);
    if (receipt) receipts++;
    if (receipt?.status !== 'success' || !receipt.logs.some(log => log.logIndex === index
      && log.address.toLowerCase() === pool && log.topics[0] === swap)) return;
    results.set(`${hash}:${index}`, { hash, logIndex: index, at: ts * 1000, side, hype, tokens, trader: address(item.trader) });
  }));
  if (eligible && !receipts) throw new Error('Ronspad trade receipts unavailable');
  return [...results.values()].sort((a, b) => b.at - a.at || b.logIndex - a.logIndex);
}

async function candles(token: Address, day: boolean) {
  const row = await detail(token);
  if (!row?.pool) return null;
  const tf = day ? '5m' : '1m', candleWidth = day ? 300 : 120;
  const body = await json(`/candles/${token}?pool=${row.pool}&tf=${tf}&unit=price&quote=hype&limit=${day ? 289 : 361}`);
  const observed = num(body.indexedTs);
  if (address(body.token) !== token || address(body.pool) !== row.pool || body.tf !== tf || body.unit !== 'price'
    || body.quote !== 'hype' || !Array.isArray(body.candles) || body.candles.length > 400 || !observed) throw new Error('Invalid Ronspad candles');
  const bars = new Map<number, BoxaCandle>();
  const byTime = body.candles.map(object).sort((a, b) => (num(a.time) ?? 0) - (num(b.time) ?? 0));
  let observedAt = observed;
  for (const row of byTime) {
    const at = num(row.time), open = num(row.open), high = num(row.high), low = num(row.low);
    const close = num(row.close), volumeHype = num(row.volume);
    if (!at || !Number.isSafeInteger(at) || at > observed + 60 || at % (day ? 300 : 60) !== 0
      || !open || !high || !low || !close || Math.min(open, high, low, close) <= 0
      || low > Math.min(open, close) || high < Math.max(open, close) || volumeHype === undefined || volumeHype < 0) continue;
    observedAt = Math.max(at, observedAt);
    const time = Math.floor(at / candleWidth) * candleWidth, bar = bars.get(time);
    if (bar) {
      bar.high = Math.max(bar.high, high); bar.low = Math.min(bar.low, low); bar.close = close; bar.volumeHype += volumeHype;
    } else bars.set(time, { time, open, high, low, close, volumeHype });
  }
  return { candles: [...bars.values()], observedAt, candleWidth };
}

async function icon(token: Address) {
  const client = getServerRpc();
  await verifyRonspad(client);
  const [, kind] = await client.readContract({
    address: externalMarketAdapter('ronspad'), abi: boxaHypeAbi, functionName: 'tradablePool', args: [token],
  });
  if (kind !== 4) return null;
  const uri = await client.readContract({ address: token, abi: logo, functionName: 'logo' });
  if (uri.length > 690_000) return null;
  const match = uri.match(/^data:(image\/(?:png|jpeg|webp|gif|avif));base64,([\w+/]+={0,2})$/);
  return match ? { data: Buffer.from(match[2], 'base64'), mime: match[1] } : null;
}

export async function handleRonspadDirectory(req: IncomingMessage, res: ServerResponse, url: URL) {
  const resource = url.pathname.match(/^\/api\/markets\/ronspad\/(0x[\da-f]{40})\/(trades|candles|icon)$/i);
  if (url.pathname !== prefix && !resource) return false;
  const send = (status: number, data: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(status === 200 ? { success: true, data } : { success: false, error: { code: data } }));
  };
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    send(405, 'methodNotAllowed');
    return true;
  }
  if (!stands.ronspadAdapter) { send(404, 'ronspadUnavailable'); return true; }
  try {
    if (resource) {
      const token = resource[1].toLowerCase() as Address, kind = resource[2].toLowerCase();
      if (kind === 'icon') {
        const image = await cached(icons, token, 3_600_000, () => icon(token));
        if (!image) send(404, 'ronspadIconUnavailable');
        else {
          res.writeHead(200, { 'Content-Type': image.mime, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
          res.end(image.data);
        }
      } else if (kind === 'trades') {
        const items = await cached(trades, token, 25_000, () => recent(token));
        if (items) send(200, { items }); else send(404, 'ronspadPoolUnavailable');
      } else {
        const span = url.searchParams.get('span') ?? '6h';
        if (span !== '6h' && span !== '24h') { send(400, 'invalidMarketQuery'); return true; }
        const data = await cached(charts, token + ':' + span, 25_000, () => candles(token, span === '24h'));
        if (data) send(200, data); else send(404, 'ronspadPoolUnavailable');
      }
      return true;
    }
    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    const window = (url.searchParams.get('window') ?? '24h') as BoxaMarketWindow;
    const sort = url.searchParams.get('sort') ?? 'volume', offset = url.searchParams.get('offset') ?? '0';
    if (search.length > 100 || !windows.includes(window) || !sorts.includes(sort) || !/^\d{1,7}$/.test(offset)) {
      send(400, 'invalidMarketQuery');
      return true;
    }
    const token = address(search);
    const all = token && window === '24h'
      ? [await detail(token)].filter(row => row !== null)
      : await directories.get(window, () => list(window));
    const matches = all.filter(row => [row.name, row.symbol, row.address].some(value => value?.toLowerCase().includes(search)));
    const metric = (row: BoxaDirectoryToken) => (sort === 'volume' ? row.windows?.volumeHype?.[window]
      : sort === 'change' ? row.windows?.changePct?.[window] : sort === 'liquidity' ? row.tvlHype
      : sort === 'newest' ? row.createdAt : row.fdvHype) ?? -Infinity;
    matches.sort((a, b) => metric(b) - metric(a) || a.address.localeCompare(b.address));
    const start = Number(offset), items = matches.slice(start, start + pageSize);
    send(200, { items, total: matches.length, nextOffset: start + items.length < matches.length ? start + items.length : null });
  } catch (error) {
    console.warn('Ronspad market request failed:', error instanceof Error ? error.message.split('\n')[0] : 'unknown');
    send(502, 'ronspadUnavailable');
  }
  return true;
}
