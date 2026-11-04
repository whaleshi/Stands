import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAddress, padHex, zeroAddress, type Address } from 'viem';
import { MULTICALL3_ADDRESS } from '../src/config/multicall';
import { BOXA, boxaAdapter, boxaHypeAbi, inspectBoxaPool, verifyBoxa } from '../src/lib/boxa';
import type { BoxaDirectoryToken } from '../shared/boxa-directory';
import { abis, stands } from '../src/lib/contracts';
import { getServerRpc } from './rpc';

const path = '/api/markets/boxa';
const upstream = 'https://boxa.club/api/chain/tokens/changes';
const sorts = new Set(['volume', 'change', 'liquidity', 'newest', 'mcap']);
const periods = ['1h', '6h', '24h'] as const;
type Period = typeof periods[number];
const pageSize = 50;
const ttl = 30_000;
let current: { expires: number; result: Promise<BoxaDirectoryToken[]> } | undefined;

async function loadTradable() {
  const client = getServerRpc();
  await verifyBoxa(client);
  const authorized = await client.readContract({
    address: stands.addresses.access, abi: abis.access, functionName: 'externalFeeCollectors',
    args: [boxaAdapter],
  });
  if (authorized !== true) return [];

  const response = await fetch(upstream, {
    headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error('Boxa directory unavailable');
  const snapshot = await response.json() as { tokens?: unknown } | null;
  if (!Array.isArray(snapshot?.tokens)) throw new Error('Invalid Boxa directory');

  // Boxa's native-HYPE rows omit quoteAsset. A catalogue entry alone
  // does not prove the exact pool can be traded through our adapter.
  const candidates = new Map<Address, BoxaDirectoryToken>();
  for (const row of snapshot.tokens as (BoxaDirectoryToken & { launchpad?: string })[]) {
    if (row?.launchpad !== 'boxa' || typeof row.address !== 'string' || !isAddress(row.address, { strict: false })
      || typeof row.pool !== 'string') continue;
    const quote = typeof row.quoteAsset === 'string' ? row.quoteAsset.toLowerCase() : row.quoteAsset;
    const nativeV4 = row.poolVersion === 'v4' && /^0x[\da-f]{64}$/i.test(row.pool)
      && (quote == null || quote === zeroAddress);
    const wrappedV3 = stands.boxaHypeAdapter && row.poolVersion === 'v3' && isAddress(row.pool, { strict: false })
      && (quote == null || quote === BOXA.v3.whype);
    if (!nativeV4 && !wrappedV3) continue;
    const address = row.address.toLowerCase() as Address;
    candidates.set(address, row);
  }
  const addresses = [...candidates.keys()];
  if (addresses.length === 0) return [];
  if (stands.boxaHypeAdapter) {
    const routes = await client.multicall({
      multicallAddress: MULTICALL3_ADDRESS, batchSize: 4096, allowFailure: false,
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

export async function handleBoxaDirectory(req: IncomingMessage, res: ServerResponse, url: URL) {
  if (url.pathname !== path) return false;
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
  const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
  const sort = url.searchParams.get('sort') ?? 'volume';
  const period = (url.searchParams.get('window') ?? '24h') as Period;
  const rawOffset = url.searchParams.get('offset') ?? '0';
  if (search.length > 100 || !sorts.has(sort) || !periods.includes(period) || !/^\d{1,7}$/.test(rawOffset)) {
    send(400, { success: false, error: { code: 'invalidMarketQuery' } });
    return true;
  }
  try {
    const directory = await tradableDirectory();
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
