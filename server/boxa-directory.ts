import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAddress, padHex, toEventSelector, zeroAddress, type Address } from 'viem';
import { MULTICALL3_ADDRESS } from '../src/config/multicall';
import { BOXA, boxaAdapter, boxaHypeAbi, inspectBoxaPool, verifyBoxa } from '../src/lib/boxa';
import type { BoxaCandle, BoxaChartHistory, BoxaChartSpan, BoxaDirectoryToken, BoxaMarketTrade } from '../shared/boxa-directory';
import { abis, stands } from '../src/lib/contracts';
import { normalizeProjectLink, type ProjectLinkKind } from '../src/lib/project-links';
import { getServerRpc } from './rpc';

const path = '/api/markets/boxa';
const upstream = 'https://boxa.club/api/chain/tokens/changes';
const sorts = new Set(['volume', 'change', 'liquidity', 'newest', 'mcap']);
const periods = ['1h', '6h', '24h'] as const;
type Period = typeof periods[number];
const pageSize = 50;
const ttl = 30_000;
type SourceRow = BoxaDirectoryToken & { launchpad?: string };
let current: { expires: number; result: Promise<BoxaDirectoryToken[]> } | undefined;
let upstreamSnapshot: { expires: number; result: Promise<SourceRow[]> } | undefined;

function loadSnapshot() {
  if (upstreamSnapshot && upstreamSnapshot.expires > Date.now()) return upstreamSnapshot.result;
  const result = (async () => {
    const response = await fetch(upstream, {
      headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error('Boxa directory unavailable');
    const snapshot = await response.json() as { tokens?: unknown } | null;
    if (!Array.isArray(snapshot?.tokens)) throw new Error('Invalid Boxa directory');
    return snapshot.tokens as SourceRow[];
  })();
  upstreamSnapshot = { expires: Infinity, result };
  void result.then(
    () => { if (upstreamSnapshot?.result === result) upstreamSnapshot.expires = Date.now() + ttl; },
    () => { if (upstreamSnapshot?.result === result) upstreamSnapshot = undefined; },
  );
  return result;
}

async function loadTradable(addressFilter?: Address) {
  const client = getServerRpc();
  await verifyBoxa(client);
  const authorized = await client.readContract({
    address: stands.addresses.access, abi: abis.access, functionName: 'externalFeeCollectors',
    args: [boxaAdapter],
  });
  if (authorized !== true) return [];

  const snapshot = await loadSnapshot();

  // Boxa's native-HYPE rows omit quoteAsset. A catalogue entry alone
  // does not prove the exact pool can be traded through our adapter.
  const candidates = new Map<Address, BoxaDirectoryToken>();
  for (const row of snapshot) {
    if (row?.launchpad !== 'boxa' || typeof row.address !== 'string' || !isAddress(row.address, { strict: false })
      || typeof row.pool !== 'string') continue;
    const quote = typeof row.quoteAsset === 'string' ? row.quoteAsset.toLowerCase() : row.quoteAsset;
    const nativeV4 = row.poolVersion === 'v4' && /^0x[\da-f]{64}$/i.test(row.pool)
      && (quote == null || quote === zeroAddress);
    const wrappedV3 = stands.boxaHypeAdapter && row.poolVersion === 'v3' && isAddress(row.pool, { strict: false })
      && (quote == null || quote === BOXA.v3.whype);
    if (!nativeV4 && !wrappedV3) continue;
    const address = row.address.toLowerCase() as Address;
    if (!addressFilter || address === addressFilter) candidates.set(address, row);
  }
  const addresses = [...candidates.keys()];
  if (addresses.length === 0) return [];
  if (stands.boxaHypeAdapter) {
    const routes = await client.multicall({
      multicallAddress: MULTICALL3_ADDRESS, batchSize: 16384, allowFailure: false,
      contracts: addresses.map(token => ({
        address: boxaAdapter, abi: boxaHypeAbi, functionName: 'tradablePool', args: [token],
      })),
    });
    return addresses.flatMap((address, i) => {
      const row = candidates.get(address)!;
      const [id, kind, liquidity] = routes[i];
      if (liquidity === 0n || !row.pool) return [];
      const pool = row.pool.toLowerCase() as `0x${string}`;
      const matches = kind === 4
        ? row.poolVersion === 'v3' && padHex(pool, { size: 32 }) === id.toLowerCase()
        : kind >= 1 && kind <= 3 && row.poolVersion === 'v4' && pool === id.toLowerCase();
      return matches ? [row] : [];
    });
  }

  const enabled = await client.multicall({
    multicallAddress: MULTICALL3_ADDRESS, batchSize: 4096, allowFailure: false,
    contracts: addresses.map(token => ({
      address: boxaAdapter, abi: abis.boxaAdapter, functionName: 'enabledTokens',
      args: [token],
    })),
  });
  const tradable = await Promise.all(addresses.filter((_, i) => enabled[i] === true).map(async address => {
    try {
      const pool = await inspectBoxaPool(client, address);
      const row = candidates.get(address)!;
      if (pool.ready && pool.enabled && pool.authorized && row.pool?.toLowerCase() === pool.poolId.toLowerCase()) {
        return { ...row, pool: pool.poolId };
      }
    } catch (error) {
      if (!(error instanceof Error) || !['boxa-native-v4-only', 'boxa-token-decimals'].includes(error.message)) throw error;
    }
    return null;
  }));
  return tradable.filter((row): row is NonNullable<typeof row> => row !== null);
}

async function loadTokenMetadata(address: Address) {
  const response = await fetch(`https://boxa.club/api/index/tokens/${address}`, {
    headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return null;
  const body = await response.json() as { token?: Record<string, unknown> };
  const token = body?.token;
  return typeof token?.address === 'string' && token.address.toLowerCase() === address && token.launchpad === 'boxa' ? token : null;
}

async function loadMarketDetail(address: Address) {
  const [[market], metadata] = await Promise.all([
    loadTradable(address),
    loadTokenMetadata(address).catch(() => null),
  ]);
  if (!market) return [];
  if (!metadata || (typeof metadata.pool === 'string' && metadata.pool.toLowerCase() !== market.pool?.toLowerCase())) return [market];

  const link = (value: unknown, kind: ProjectLinkKind) => {
    if (typeof value !== 'string' || value.length > 2048) return undefined;
    try { return normalizeProjectLink(value, kind); } catch { return undefined; }
  };
  return [{
    ...market,
    description: typeof metadata.description === 'string' ? metadata.description.trim().slice(0, 1000) : undefined,
    websiteUrl: link(metadata.website, 'website'),
    xUrl: link(metadata.twitter, 'x'),
    telegramUrl: link(metadata.telegram, 'telegram'),
  }];
}

function tradableDirectory() {
  if (current) {
    if (current.expires > Date.now()) return current.result;
  }
  const result = loadTradable();
  // Coalesce different search/sort requests onto the same chain snapshot.
  current = { expires: Infinity, result };
  void result.then(
    () => { if (current?.result === result) current.expires = Date.now() + ttl; },
    () => { if (current?.result === result) current = undefined; },
  );
  return result;
}

function metric(row: BoxaDirectoryToken, sort: string, period: Period) {
  const value = sort === 'volume' ? row.windows?.volumeHype?.[period]
    : sort === 'change' ? row.windows?.changePct?.[period]
    : sort === 'liquidity' ? row.tvlHype
    : sort === 'newest' ? row.createdAt
    : row.marketCapHype ?? row.fdvHype;
  return typeof value === 'number' && Number.isFinite(value) ? value : -Infinity;
}

const recentLimit = 12;
const v4SwapTopic = toEventSelector('Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)');
const v3SwapTopic = toEventSelector('Swap(address,address,int256,int256,uint160,uint128,int24)');
const recentTrades = new Map<Address, { expires: number; result: Promise<BoxaMarketTrade[] | null> }>();

async function loadRecentTrades(address: Address): Promise<BoxaMarketTrade[] | null> {
  const [market] = await loadTradable(address);
  if (!market?.pool) return null;
  const pool = market.pool.toLowerCase();
  const response = await fetch(`https://boxa.club/api/index/tokens/${address}/trades?limit=${recentLimit}`, {
    headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Boxa trade index unavailable');
  const body = await response.json() as { trades?: unknown };
  if (!Array.isArray(body.trades)) throw new Error('Invalid Boxa trade index');

  const rows = new Map<string, BoxaMarketTrade>();
  for (const row of body.trades.slice(0, recentLimit)) {
    if (!row || typeof row.tx !== 'string' || !/^0x[0-9a-f]{64}$/i.test(row.tx)
      || !Number.isSafeInteger(row.logIndex) || row.logIndex < 0 || !Number.isSafeInteger(row.ts) || row.ts <= 0
      || (row.side !== 'buy' && row.side !== 'sell')
      || !Number.isFinite(row.hypeAmount) || row.hypeAmount <= 0 || !Number.isFinite(row.tokenAmount) || row.tokenAmount <= 0) continue;
    const hash = row.tx.toLowerCase() as BoxaMarketTrade['hash'];
    const trader = typeof row.trader === 'string' && isAddress(row.trader, { strict: false }) ? row.trader : undefined;
    rows.set(`${hash}:${row.logIndex}`, {
      hash, logIndex: row.logIndex, at: row.ts * 1000, side: row.side, hype: row.hypeAmount, tokens: row.tokenAmount, trader,
    });
  }
  const client = getServerRpc();
  const txs = new Map([...new Set([...rows.values()].map(row => row.hash))].map(hash =>
    [hash, client.getTransactionReceipt({ hash }).catch(() => null)] as const,
  ));
  const checked = await Promise.all([...rows.values()].map(async row => {
    const receipt = await txs.get(row.hash);
    if (receipt?.status !== 'success') return null;
    const log = receipt.logs.find(log => log.logIndex === row.logIndex);
    if (!log) return null;
    const emitter = log.address.toLowerCase();
    const matches = market.poolVersion === 'v3'
      ? emitter === pool && log.topics[0] === v3SwapTopic
      : (emitter === BOXA.v4Native.poolManager || emitter === BOXA.uniV4.poolManager)
        && log.topics[0] === v4SwapTopic && log.topics[1]?.toLowerCase() === pool;
    return matches ? row : null;
  }));
  if (txs.size && (await Promise.all(txs.values())).every(receipt => !receipt)) throw new Error('Boxa trade receipts unavailable');
  return checked.filter((row): row is BoxaMarketTrade => row !== null).sort((a, b) => b.at - a.at || b.logIndex - a.logIndex);
}

function cachedHistory<Key, Value>(
  cache: Map<Key, { expires: number; result: Promise<Value> }>, key: Key, load: () => Promise<Value>,
) {
  const existing = cache.get(key);
  if (existing && existing.expires > Date.now()) return existing.result;
  if (cache.size >= 128) cache.delete(cache.keys().next().value!);
  const result = load();
  const entry = { expires: Infinity, result };
  cache.set(key, entry);
  void result.then(
    () => { entry.expires = Date.now() + 15_000; },
    () => { if (cache.get(key) === entry) cache.delete(key); },
  );
  return result;
}

const chartCache = new Map<string, { expires: number; result: Promise<BoxaChartHistory | null> }>();

async function loadCandles(address: Address, span: BoxaChartSpan): Promise<BoxaChartHistory | null> {
  const [[market], metadata] = await Promise.all([loadTradable(address), loadTokenMetadata(address)]);
  if (!market?.pool) return null;
  if (typeof metadata?.pool !== 'string' || metadata.pool.toLowerCase() !== market.pool.toLowerCase()) {
    throw new Error('Boxa primary market does not match the verified pool');
  }
  const day = span === '24h';
  const interval = day ? '5m' : '1m';
  const candleWidth = day ? 300 : 120;
  const now = Math.floor(Date.now() / 1000);
  const since = Math.floor((now - (day ? 86400 : 21600)) / candleWidth) * candleWidth;
  const response = await fetch(`https://boxa.club/api/markets/${address}/candles?interval=${interval}&since=${since}`, {
    headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Boxa candle index unavailable');
  const body = await response.json() as {
    chainId?: unknown; token?: { address?: unknown }; candleMetric?: unknown; interval?: unknown;
    observedAt?: unknown; candles?: unknown;
  } | null;
  const observedAt = typeof body?.observedAt === 'string' ? Math.floor(Date.parse(body.observedAt) / 1000) : NaN;
  if (body?.chainId !== 99901 || typeof body.token?.address !== 'string' || body.token.address.toLowerCase() !== address
    || body?.candleMetric !== 'priceHype' || body?.interval !== interval || !Number.isFinite(observedAt)
    || !Array.isArray(body?.candles) || body.candles.length > 400) throw new Error('Invalid Boxa candle index');

  const bars = new Map<number, BoxaCandle>();
  for (const bar of body.candles as BoxaCandle[]) {
    if (!bar || !Number.isSafeInteger(bar.time) || bar.time < since || bar.time > observedAt
      || bar.time % (day ? 300 : 60) !== 0
      || ![bar.open, bar.high, bar.low, bar.close].every(value => Number.isFinite(value) && value > 0)
      || bar.low > Math.min(bar.open, bar.close) || bar.high < Math.max(bar.open, bar.close)
      || !Number.isFinite(bar.volumeHype) || bar.volumeHype < 0) continue;
    bars.set(bar.time, { time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volumeHype: bar.volumeHype });
  }
  const buckets = new Map<number, BoxaCandle>();
  for (const bar of [...bars.values()].sort((a, b) => a.time - b.time)) {
    const time = Math.floor(bar.time / candleWidth) * candleWidth;
    const previous = buckets.get(time);
    if (previous) {
      previous.high = Math.max(previous.high, bar.high);
      previous.low = Math.min(previous.low, bar.low);
      previous.close = bar.close;
      previous.volumeHype += bar.volumeHype;
    } else {
      buckets.set(time, { ...bar, time });
    }
  }
  return { candles: [...buckets.values()], candleWidth, observedAt };
}

export async function handleBoxaDirectory(req: IncomingMessage, res: ServerResponse, url: URL) {
  const historyPath = url.pathname.match(/^\/api\/markets\/boxa\/(0x[0-9a-f]{40})\/(trades|candles)$/i);
  if (url.pathname !== path && !historyPath) return false;
  const send = (status: number, body: unknown) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    send(405, { success: false, error: { code: 'methodNotAllowed' } });
    return true;
  }
  if (historyPath) {
    const address = historyPath[1].toLowerCase() as Address;
    const candles = historyPath[2].toLowerCase() === 'candles';
    const span = url.searchParams.get('span') ?? '6h';
    if (candles && span !== '6h' && span !== '24h') {
      send(400, { success: false, error: { code: 'invalidMarketQuery' } });
      return true;
    }
    try {
      const data = candles
        ? await cachedHistory(chartCache, `${address}:${span}`, () => loadCandles(address, span as BoxaChartSpan))
        : await cachedHistory(recentTrades, address, () => loadRecentTrades(address)).then(items => items && { items });
      if (data === null) send(404, { success: false, error: { code: 'boxaPoolUnavailable' } });
      else send(200, { success: true, data });
    } catch (error) {
      console.warn('Boxa market history failed:', error instanceof Error ? error.message.split('\n')[0] : 'unknown');
      send(502, { success: false, error: { code: candles ? 'boxaCandlesUnavailable' : 'boxaTradesUnavailable' } });
    }
    return true;
  }
  const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
  const sort = url.searchParams.get('sort') ?? 'volume';
  const period = (url.searchParams.get('window') ?? '24h') as Period;
  const rawOffset = url.searchParams.get('offset') ?? '0';
  if (search.length > 100 || !sorts.has(sort) || !periods.includes(period) || !/^\d{1,7}$/.test(rawOffset)) {
    send(400, { success: false, error: { code: 'invalidMarketQuery' } });
    return true;
  }
  try {
    const exact = isAddress(search, { strict: false });
    // Token details can verify one pool while the full market list is refreshing.
    const directory = exact ? await loadMarketDetail(search) : await tradableDirectory();
    const matches = directory.filter(row => !search || [row.name, row.symbol, row.address]
      .some(value => typeof value === 'string' && value.toLowerCase().includes(search)));
    matches.sort((a, b) => metric(b, sort, period) - metric(a, sort, period) || a.address.localeCompare(b.address));
    const offset = Number(rawOffset);
    const items = matches.slice(offset, offset + pageSize);
    send(200, { success: true, data: {
      items, total: matches.length, nextOffset: offset + items.length < matches.length ? offset + items.length : null,
    } });
  } catch (error) {
    console.warn('Boxa trade directory refresh failed:', error instanceof Error ? error.message.split('\n')[0] : 'unknown');
    send(502, { success: false, error: { code: 'boxaDirectoryUnavailable' } });
  }
  return true;
}
