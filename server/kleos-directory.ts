import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { isAddress, padHex, parseAbi, toEventSelector, zeroAddress, type Address, type Hex } from 'viem';
import { MULTICALL3_ADDRESS } from '../src/config/multicall';
import { externalMarketAdapter, verifyKleos } from '../src/lib/boxa';
import { stands } from '../src/lib/contracts';
import routes from '../contracts/kleos-routes.json';
import { normalizeProjectLink, type ProjectLinkKind } from '../src/lib/project-links';
import type { BoxaCandle, BoxaDirectoryToken, BoxaMarketTrade, BoxaMarketWindow } from '../shared/boxa-directory';
import { getServerRpc } from './rpc';

const base = 'https://www.thekleos.pro';
const tapeBase = 'https://rpc.thekleos.pro/tape';
const path = '/api/markets/kleos';
const routeAbi = parseAbi(['function marketPool(address token,uint8 kind) view returns (bytes32 poolId,uint128 liquidity)']);
const v3Swap = toEventSelector('Swap(address,address,int256,int256,uint160,uint128,int24)');
const v4Swap = toEventSelector('Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)');
const windows = ['1h', '6h', '24h'] as const;
const sorts = ['volume', 'change', 'liquidity', 'newest', 'mcap'];
const pageSize = 50;
const ttl = 45_000;
const maxSnapshotAge = 5 * 60_000;
const maxSnapshotBytes = 8 * 1024 * 1024;
type Json = Record<string, unknown>;
type Candidate = { row: BoxaDirectoryToken; address: Address; pool: Hex; kind: number; emitter: string };
type Stats = { volume: number; buys: number; sells: number; firstPrice?: number; firstAt: number };
type TradeIndex = { at: number; oldest: number; tokens: Map<Address, Record<BoxaMarketWindow, Stats>> };
type Cache<T> = Map<string, { until: number; result: Promise<T> }>;
const boardCache: Cache<Candidate[]> = new Map();
const statsCache: Cache<TradeIndex> = new Map();
const previews: Cache<ReturnType<typeof pageFrom>> = new Map();
const marketCache: Cache<Candidate | null> = new Map();
const assetCache: Cache<Json> = new Map();
const editsCache: Cache<Json> = new Map();
const tapeCache: Cache<Json> = new Map();
const tradesCache: Cache<BoxaMarketTrade[] | null> = new Map();
let verified: { at: number; rows: Candidate[] } | undefined;
let verification: Promise<Candidate[]> | undefined;
let tradeIndex: TradeIndex | undefined;
let snapshotFile: string | undefined;
let restoring: Promise<void> | undefined;
let retryAt = 0;

function cached<T>(cache: Cache<T>, key: string, ms: number, load: () => Promise<T>) {
  const found = cache.get(key);
  if (found && found.until > Date.now()) return found.result;
  if (cache.size >= 128) cache.delete(cache.keys().next().value!);
  const entry = { until: Infinity, result: load() };
  cache.set(key, entry);
  void entry.result.then(
    () => { entry.until = Date.now() + ms; },
    () => { if (cache.get(key) === entry) cache.delete(key); },
  );
  return entry.result;
}

const str = (value: unknown) => typeof value === 'string' ? value : '';
const num = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const obj = (value: unknown): Json => value && typeof value === 'object' ? value as Json : {};
const address = (value: unknown) => {
  const lower = str(value).toLowerCase();
  return isAddress(lower) ? lower : undefined;
};
const numberTag = (value: unknown) => /^\d+$/.test(str(obj(value).$n)) ? Number(obj(value).$n) : undefined;
function projectLink(value: unknown, kind: ProjectLinkKind) {
  try { return normalizeProjectLink(str(value).slice(0, 2048), kind); } catch { return undefined; }
}
function image(value: unknown) {
  const raw = str(value).trim();
  if (/^https:\/\//i.test(raw)) return raw;
  if (/^\/(?:brand\/|api\/img[/?])/.test(raw)) return base + raw;
}
async function upstream(resource: string) {
  const response = await fetch(base + resource, { redirect: 'error', signal: AbortSignal.timeout(12_000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Kleos index unavailable');
  return await response.json() as unknown;
}

function candidate(value: unknown): Candidate | null {
  const item = obj(value), launch = obj(item.launch), v4 = obj(launch.v4), v5 = obj(v4.v5);
  const token = address(item.address), creator = address(launch.creator);
  if (!token || !creator || creator === zeroAddress || v4.pair) return null;
  let kind = 4, pool: Hex, emitter: string;
  const manager = address(launch.pool);
  if (!manager) return null;
  if (launch.v4) {
    const id = str(v4.poolId).toLowerCase();
    if (!/^0x[\da-f]{64}$/.test(id)) return null;
    if (!v4.v5 && manager === routes.KLEOS_MANAGER) kind = 1;
    else if (address(v5.quote) !== zeroAddress) return null;
    else if (address(v5.launcher) === routes.V5_LAUNCHER && address(v5.hook) === routes.V5_HOOK && manager === routes.UNI_MANAGER) kind = 2;
    else if (address(v5.launcher) === routes.V5_OLD_LAUNCHER && address(v5.hook) === routes.V5_OLD_HOOK && manager === routes.KLEOS_MANAGER) kind = 3;
    else return null;
    pool = id as Hex;
    emitter = manager;
  } else {
    pool = manager;
    emitter = manager;
  }
  const price = num(launch.price);
  const row: BoxaDirectoryToken = {
    address: token, pool, poolVersion: kind === 4 ? 'v3' : 'v4', quoteAsset: kind === 4 ? routes.WHYPE : zeroAddress,
    creator, name: str(item.name).slice(0, 150), symbol: str(item.symbol).slice(0, 50), marketImage: image(item.image),
    createdAt: numberTag(launch.createdAt), priceHype: price, fdvHype: price === undefined ? undefined : price * 1e9,
    reserveHype: num(launch.liquidityHype),
  };
  return { address: token, pool, kind, row, emitter };
}
function board() {
  return cached(boardCache, 'board', ttl, async () => {
    const body = await upstream('/api/board');
    if (!Array.isArray(body) || body.length > 10_000) throw new Error('Invalid Kleos directory');
    const rows = new Map<Address, Candidate>();
    for (const value of body) {
      const row = candidate(value);
      if (row) rows.set(row.address, row);
    }
    return [...rows.values()];
  });
}
async function check(rows: Candidate[]) {
  if (!rows.length) return [];
  const client = getServerRpc();
  await verifyKleos(client);
  const adapter = externalMarketAdapter('kleos'), matches: Candidate[] = [];
  // Submit one batch at a time so the full catalogue does not monopolize the shared RPC queue.
  for (let start = 0; start < rows.length; start += 160) {
    const batch = rows.slice(start, start + 160);
    const results = await client.multicall({
      multicallAddress: MULTICALL3_ADDRESS, batchSize: 16_384, allowFailure: false,
      contracts: batch.map(row => ({ address: adapter, abi: routeAbi, functionName: 'marketPool', args: [row.address, row.kind] })),
    });
    matches.push(...batch.filter((row, i) => results[i][0].toLowerCase() === (row.kind === 4 ? padHex(row.pool, { size: 32 }) : row.pool)));
  }
  return matches;
}
const currentIndex = () => tradeIndex && Date.now() - tradeIndex.at * 1000 < maxSnapshotAge ? tradeIndex : undefined;
const snapshotIdentity = () => `${stands.chainId}:${stands.kleosAdapter?.address}:${stands.kleosAdapter?.codeHash}`;
async function saveSnapshot(file: string, snapshot: NonNullable<typeof verified>) {
  const temporary = file + '.' + process.pid + '.tmp';
  const index = currentIndex();
  const rows = index ? snapshot.rows.map(item => ({ ...item, row: withStats(item.row, index) })) : snapshot.rows;
  const body = JSON.stringify({ version: 1, deployment: snapshotIdentity(), at: snapshot.at, rows });
  if (Buffer.byteLength(body) > maxSnapshotBytes) return;
  try {
    await writeFile(temporary, body, { mode: 0o600 });
    await rename(temporary, file);
  } finally { await rm(temporary, { force: true }); }
}
async function restoreSnapshot(file: string) {
  try {
    if ((await stat(file)).size > maxSnapshotBytes) return;
    const snapshot = obj(JSON.parse(await readFile(file, 'utf8')));
    const at = num(snapshot.at), now = Date.now();
    if (snapshot.version !== 1 || snapshot.deployment !== snapshotIdentity() || !at || at > now || now - at >= maxSnapshotAge
      || !Array.isArray(snapshot.rows) || snapshot.rows.length > 10_000 || verified) return;
    verified = { at, rows: snapshot.rows as Candidate[] };
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') console.warn('Could not restore Kleos market snapshot');
  }
}
function refresh(load: () => Promise<Candidate[]>) {
  if (verification) return verification;
  if (Date.now() < retryAt) return;
  const result = load();
  verification = result;
  void result.then(rows => {
    const snapshot = { at: Date.now(), rows };
    verified = snapshot;
    verification = undefined;
    if (snapshotFile) void saveSnapshot(snapshotFile, snapshot).catch(() => console.warn('Could not save Kleos market snapshot'));
  }, error => {
    verification = undefined;
    retryAt = Date.now() + 6000;
    console.warn('Kleos directory refresh failed:', error instanceof Error ? error.message.split('\n')[0] : 'unknown');
  });
  return result;
}

function stats() {
  return cached(statsCache, 'stats', ttl, async () => {
    const body = obj(await upstream('/api/index?part=trades'));
    const at = num(body.updatedAt);
    if (!at || body.chainId !== 99901 || address(body.launchpad) !== routes.V3_CURRENT || !Array.isArray(body.trades) || body.trades.length > 50_000) {
      throw new Error('Invalid Kleos trade index');
    }
    const totals = new Map<Address, Record<BoxaMarketWindow, Stats>>();
    const seen = new Set<string>();
    let oldest = Infinity;
    for (const value of body.trades) {
      const trade = obj(value), token = address(trade.token), time = num(trade.ts), hype = num(trade.hype), id = str(trade.id);
      const side = trade.side;
      if (!token || !time || !hype || hype < 0 || !id || seen.has(id) || (side !== 'buy' && side !== 'sell')) continue;
      seen.add(id);
      oldest = Math.min(oldest, time);
      const blank = (): Stats => ({ volume: 0, buys: 0, sells: 0, firstAt: Infinity });
      const row = totals.get(token) ?? {'1h':blank(), '6h':blank(), '24h':blank()};
      for (const window of windows) {
        if (time <= at / 1000 - Number(window.slice(0, -1)) * 3600) continue;
        const group = row[window];
        group.volume += hype;
        if (side === 'buy') group.buys++; else group.sells++;
        if (time < group.firstAt) { group.firstAt = time; group.firstPrice = num(trade.priceBefore); }
      }
      totals.set(token, row);
    }
    return tradeIndex = { tokens: totals, at: at / 1000, oldest };
  });
}
function withStats(row: BoxaDirectoryToken, index: TradeIndex | undefined) {
  if (!index) return row;
  const groups = index.tokens.get(row.address as Address);
  const windowsOf: NonNullable<BoxaDirectoryToken['windows']> = { volumeHype: {}, changePct: {}, buys: {}, sells: {} };
  for (const window of windows) {
    const since = Math.max(index.at - Number(window.slice(0, -1)) * 3600, row.createdAt ?? 0);
    if (since < index.oldest) continue;
    const group = groups?.[window], prior = group?.firstPrice;
    windowsOf.volumeHype![window] = group?.volume ?? 0;
    windowsOf.buys![window] = group?.buys ?? 0;
    windowsOf.sells![window] = group?.sells ?? 0;
    if (prior && prior > 0 && row.priceHype) windowsOf.changePct![window] = (row.priceHype / prior - 1) * 100;
  }
  return { ...row, windows: windowsOf };
}
function pageFrom(rows: BoxaDirectoryToken[], offset: number, complete = true) {
  const items = rows.slice(offset, offset + pageSize);
  return { items, total: complete ? rows.length : null,
    nextOffset: complete && offset + items.length < rows.length ? offset + items.length : null };
}
function selectedMarket(token: Address) {
  return cached(marketCache, token, ttl, async () => {
    const row = (await board()).find(row => row.address === token);
    if (!row) return null;
    return (await check([row]))[0] ?? null;
  });
}
function marketAsset(token: Address, interval: '1m' | '5m') {
  return cached(assetCache, token + ':' + interval, 30_000, async () =>
    obj(await upstream(`/api/asset?address=${token}&interval=${interval}`)));
}
function exactAsset(row: Candidate, data: Json) {
  return address(data.address) === row.address && str(obj(data.pool).id).toLowerCase() === row.pool
    && obj(data.pool).v4 === (row.kind !== 4);
}
function tape(token: Address, resource: string) {
  return cached(tapeCache, token + ':' + resource, 30_000, async () => {
    const response = await fetch(`${tapeBase}/token/${token}/${resource}`, { redirect: 'error', signal: AbortSignal.timeout(7500) });
    if (!response.ok) throw new Error('Kleos trade feed unavailable');
    const data = obj(await response.json());
    if (address(data.token) !== token) throw new Error('Wrong token in Kleos trade feed');
    return data;
  });
}

async function detail(row: Candidate, summary: BoxaDirectoryToken): Promise<BoxaDirectoryToken> {
  const [source, edits] = await Promise.all([
    marketAsset(row.address, '1m').catch((): Json => ({})),
    cached(editsCache, row.address, 90_000, async () => obj(await upstream('/api/coin-info?token=' + row.address))).catch((): Json => ({})),
  ]);
  const asset: Json = exactAsset(row, source) ? source : {};
  const about = { ...obj(asset.about), ...Object.fromEntries(Object.entries(obj(obj(edits.edit).info)).filter(([, value]) => str(value).trim())) };
  const price = num(asset.priceHype) ?? summary.priceHype;
  const supply = num(asset.supply);
  const top = Array.isArray(asset.topHolders) ? asset.topHolders.map(holder => num(obj(holder).bps)) : [];
  return {
    ...summary, priceHype: price, fdvHype: supply && price ? supply * price : summary.fdvHype,
    reserveHype: num(asset.liquidityHype) ?? summary.reserveHype,
    holders: num(asset.holders), top10Pct: top.length && top.every(x => x !== undefined) ? top.reduce<number>((sum, x) => sum + (x ?? 0), 0) / 100 : undefined,
    description: str(about.description).trim().slice(0, 1000) || undefined,
    websiteUrl: projectLink(about.website, 'website'), xUrl: projectLink(about.x, 'x'), telegramUrl: projectLink(about.telegram, 'telegram'),
    marketImage: image(about.image) ?? image(asset.image) ?? summary.marketImage,
    windows: {
      ...summary.windows,
      volumeHype: {...summary.windows?.volumeHype, '24h':num(asset.volumeHype) ?? summary.windows?.volumeHype?.['24h']},
      changePct: {...summary.windows?.changePct, '1h':num(asset.change1h) ?? summary.windows?.changePct?.['1h'],
        '24h':num(asset.change24h) ?? summary.windows?.changePct?.['24h']},
    },
  };
}

async function directory(search: string, sort: string, window: BoxaMarketWindow, offset: number) {
  void stats().catch(() => undefined);
  await restoring;
  const map = (rows: Candidate[]) => {
    const index = currentIndex();
    return rows.map(({ row }) => withStats(row, index));
  };
  const token = address(search);
  if (token) {
    const row = await selectedMarket(token);
    if (!row) return pageFrom([], offset);
    return pageFrom([await detail(row, withStats(row.row, currentIndex()))], offset);
  }
  const matching = (row: BoxaDirectoryToken) => [row.name, row.symbol, row.address].some(value => value?.toLowerCase().includes(search));
  const metric = (row: BoxaDirectoryToken) => (sort === 'volume' ? currentIndex() || row.windows ? row.windows?.volumeHype?.[window] : row.reserveHype
    : sort === 'change' ? row.windows?.changePct?.[window] : sort === 'liquidity' ? row.reserveHype
    : sort === 'newest' ? row.createdAt : row.fdvHype) ?? -Infinity;
  const order = (a: BoxaDirectoryToken, b: BoxaDirectoryToken) => metric(b) - metric(a) || a.address.localeCompare(b.address);
  const snapshot = verified;
  if (snapshot && Date.now() - snapshot.at < maxSnapshotAge) {
    if (Date.now() - snapshot.at >= ttl) refresh(async () => check(await board()));
    return pageFrom(map(snapshot.rows).filter(matching).sort(order), offset);
  }
  if (offset > 0) {
    const full = refresh(async () => check(await board()));
    if (!full) throw new Error('Kleos directory is waiting to retry');
    return pageFrom(map(await full).filter(matching).sort(order), offset);
  }
  return cached(previews, JSON.stringify([search, sort, window]), 12_000, async () => {
    const all = await board();
    const index = currentIndex();
    const top = all.filter(({row}) => matching(row)).map(candidate => ({ candidate, ranked: withStats(candidate.row, index) }));
    top.sort((a, b) => order(a.ranked, b.ranked));
    const first = top.slice(0, pageSize * 2).map(row => row.candidate);
    const checked = await check(first);
    if (!search || top.length > first.length) {
      const visited = new Set(first.map(row => row.address));
      refresh(async () => [...checked, ...await check(all.filter(row => !visited.has(row.address)))]);
    }
    return pageFrom(map(checked), offset, top.length === first.length);
  });
}

export function warmKleosDirectory(file?: string) {
  if (!stands.kleosAdapter) return () => {};
  if (file) {
    snapshotFile = file;
    restoring = restoreSnapshot(file).finally(() => { restoring = undefined; });
  }
  const warm = async () => {
    await restoring;
    void stats().catch(() => undefined);
    if (!verified || Date.now() - verified.at >= maxSnapshotAge) {
      // Warm the default page before processing the remaining candidates.
      void directory('', 'mcap', '24h', 0).catch(() => undefined);
    } else if (Date.now() - verified.at >= ttl) {
      refresh(async () => check(await board()));
    }
  };
  void warm();
  const timer = setInterval(() => void warm(), 15_000);
  timer.unref();
  return () => clearInterval(timer);
}

async function candles(token: Address, day: boolean) {
  const row = await selectedMarket(token);
  if (!row) return null;
  const tf = day ? 300 : 60;
  const indexed = await tape(token, 'candles?tf=' + tf).catch(() => null);
  let entries: unknown;
  if (indexed?.tf === tf) entries = indexed.candles;
  else {
    const asset = await marketAsset(token, day ? '5m' : '1m');
    if (exactAsset(row, asset)) entries = asset.candles;
  }
  if (!Array.isArray(entries) || entries.length > 50_000) throw new Error('Invalid Kleos candles');
  const candleWidth = day ? 300 : 120, now = Math.floor(Date.now() / 1000);
  const since = Math.floor((now - (day ? 86_400 : 21_600)) / candleWidth) * candleWidth;
  const bars = new Map<number, BoxaCandle>();
  const recentBars = entries.map(obj).filter(value => (num(value.time) ?? 0) >= since);
  recentBars.sort((a, b) => (num(a.time) ?? 0) - (num(b.time) ?? 0));
  for (const value of recentBars) {
    const at = num(value.time), open = num(value.open), high = num(value.high), low = num(value.low), close = num(value.close);
    const volumeHype = num(value.volumeHype) ?? num(value.volume);
    if (!at || !Number.isSafeInteger(at) || at < since || at > now + 60 || at % (day ? 300 : 60) !== 0
      || !open || !high || !low || !close || Math.min(open, high, low, close) <= 0
      || low > Math.min(open, close) || high < Math.max(open, close) || volumeHype === undefined || volumeHype < 0) continue;
    const time = Math.floor(at / candleWidth) * candleWidth, bar = bars.get(time);
    if (bar) {
      bar.high = Math.max(bar.high, high); bar.low = Math.min(bar.low, low); bar.close = close; bar.volumeHype += volumeHype;
    } else bars.set(time, { time, open, high, low, close, volumeHype });
  }
  return { candles: [...bars.values()], observedAt: Math.max(now, ...bars.keys()), candleWidth };
}

async function recent(token: Address) {
  const row = await selectedMarket(token);
  if (!row) return null;
  const indexed = await tape(token, 'trades?limit=12').catch(() => null);
  let entries: unknown = indexed?.trades;
  if (!Array.isArray(entries)) {
    const asset = await marketAsset(token, '1m');
    if (exactAsset(row, asset)) entries = asset.trades;
  }
  if (!Array.isArray(entries)) throw new Error('Invalid Kleos trades');
  const client = getServerRpc(), result = new Map<string, BoxaMarketTrade>();
  let eligible = 0, receipts = 0;
  await Promise.all(entries.slice(0, 12).map(async value => {
    const trade = obj(value), id = str(trade.id).match(/^(0x[\da-f]{64})-(\d+)$/i);
    if (id && address(trade.token) !== token) return;
    const hash = (id?.[1] ?? str(trade.hash)) as Hex, time = num(trade.ts), side = trade.side;
    const hype = num(trade.hype), tokens = num(trade.tokens);
    if (!/^0x[\da-f]{64}$/i.test(hash) || !time || !Number.isSafeInteger(time) || time <= 0
      || !hype || hype <= 0 || !tokens || tokens <= 0 || (side !== 'buy' && side !== 'sell')) return;
    eligible++;
    const receipt = await client.getTransactionReceipt({ hash }).catch(() => null);
    if (receipt) receipts++;
    if (receipt?.status !== 'success') return;
    const logs = receipt.logs.filter(log => (!id || log.logIndex === Number(id[2])) && log.address.toLowerCase() === row.emitter &&
      (row.kind === 4 ? log.topics[0] === v3Swap : log.topics[0] === v4Swap && log.topics[1]?.toLowerCase() === row.pool));
    if (logs.length !== 1) return;
    const logIndex = logs[0].logIndex;
    result.set(hash + ':' + logIndex, { hash, logIndex, at: time * 1000, side, hype, tokens, trader: address(trade.wallet) });
  }));
  if (eligible && !receipts) throw new Error('Kleos trade receipts unavailable');
  return [...result.values()].sort((a, b) => b.at - a.at || b.logIndex - a.logIndex);
}

export async function handleKleosDirectory(req: IncomingMessage, res: ServerResponse, url: URL) {
  const resource = url.pathname.match(/^\/api\/markets\/kleos\/(0x[\da-f]{40})\/(trades|candles)$/i);
  if (url.pathname !== path && !resource) return false;
  const send = (status: number, data: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify(status === 200 ? { success: true, data } : { success: false, error: { code: data } }));
  };
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); send(405, 'methodNotAllowed'); return true; }
  if (!stands.kleosAdapter) { send(404, 'kleosUnavailable'); return true; }
  try {
    if (resource) {
      const token = resource[1].toLowerCase() as Address;
      if (resource[2].toLowerCase() === 'trades') {
        const items = await cached(tradesCache, token, 25_000, () => recent(token));
        if (items) send(200, { items }); else send(404, 'kleosPoolUnavailable');
      } else {
        const span = url.searchParams.get('span') ?? '6h';
        if (span !== '6h' && span !== '24h') { send(400, 'invalidMarketQuery'); return true; }
        const data = await candles(token, span === '24h');
        if (data) send(200, data); else send(404, 'kleosPoolUnavailable');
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
    send(200, await directory(search, sort, window, Number(offset)));
  } catch (error) {
    console.warn('Kleos market request failed:', error instanceof Error ? error.message.split('\n')[0] : 'unknown');
    send(502, 'kleosUnavailable');
  }
  return true;
}
