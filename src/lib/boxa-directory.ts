import { request } from './api';
import { assetKey, type MarketAsset, type MarketWindow } from './market-catalog';
import { bn, type BigNumber } from './number';

import type { BoxaChartHistory, BoxaChartSpan, BoxaDirectoryToken, BoxaMarketTrade, BoxaMarketWindow, ExternalMarketSource } from '../../shared/boxa-directory';
type BoxaDirectoryPage = { items: BoxaDirectoryToken[]; total: number | null; nextOffset: number | null; metricsPending?: boolean };

const order: Record<string, string> = { volume: 'volume', change: 'change', liquidity: 'liquidity', new: 'newest', valuation: 'mcap' };
export const externalMarketLabels = {boxa:'Boxa', ronspad:'Ronspad', kleos:'Kleos', ascend:'Ascend'} as const;
export const externalMarketProject = {
  boxa: (token: string) => `https://boxa.club/asset?address=${token}`,
  ronspad: (token: string) => `https://ronspad.fun/token?token=${token}`,
  kleos: (token: string) => `https://www.thekleos.pro/token/${token}`,
  ascend: (token: string) => `https://app.ascendlaunch.xyz/tokens/${token}`,
};
export const boxaDirectory = (search: string, sort: string, window: MarketWindow, offset: number, signal?: AbortSignal, source: ExternalMarketSource = 'boxa') =>
  request<BoxaDirectoryPage>(`/api/markets/${source}?` + new URLSearchParams({
    search: search.trim().slice(0, 100), sort: order[sort] ?? 'volume', window: window + 'h', offset: String(offset),
  }), { signal, timeoutMs: 35_000 });

export function boxaTrades(address: string, signal?: AbortSignal, source: ExternalMarketSource = 'boxa') {
  return request<{ items: BoxaMarketTrade[] }>(`/api/markets/${source}/${address}/trades`, { signal, timeoutMs: 35_000 });
}

export function boxaCandles(address: string, span: BoxaChartSpan, signal?: AbortSignal, source: ExternalMarketSource = 'boxa') {
  return request<BoxaChartHistory>(`/api/markets/${source}/${address}/candles?span=${span}`, { signal, timeoutMs: 35_000 });
}

const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : NaN;
const usd = (value: unknown, hypeUsd: BigNumber.Value) => bn(number(value)).times(hypeUsd).toNumber();
export function externalMarketImage(token: BoxaDirectoryToken, source: ExternalMarketSource) {
  if (typeof token.marketImage === 'string' && (/^https:\/\//i.test(token.marketImage)
    || (source === 'ronspad' && token.marketImage === `/api/markets/ronspad/${token.address}/icon`))) return token.marketImage;
}
export function boxaMarketAsset(token: BoxaDirectoryToken, hypeUsd: BigNumber.Value, source: ExternalMarketSource = 'boxa'): MarketAsset {
  const id = assetKey(token.address);
  const marketCap = number(token.marketCapHype);
  const venue = externalMarketLabels[source];
  const name = typeof token.name === 'string' && token.name.trim() ? token.name : token.address;
  const symbol = typeof token.symbol === 'string' && token.symbol.trim() ? token.symbol : '—';
  const pool = typeof token.pool === 'string' && /^0x(?:[\da-f]{40}|[\da-f]{64})$/i.test(token.pool) ? token.pool : '';
  const windowStats = (period: BoxaMarketWindow) => ({
    volumeUsd: usd(token.windows?.volumeHype?.[period], hypeUsd),
    change: number(token.windows?.changePct?.[period]),
    buys: number(token.windows?.buys?.[period]),
    sells: number(token.windows?.sells?.[period]),
  });
  return {
    id, address: token.address, network: 'Elysium', source: venue, name, symbol,
    art: 'orbit', color: '#b6d8fd', image: externalMarketImage(token, source),
    priceUsd: usd(token.priceHype, hypeUsd), totalSupply: NaN,
    valuation: Number.isFinite(marketCap) ? 'MC' : 'FDV',
    valuationUsd: usd(Number.isFinite(marketCap) ? marketCap : token.fdvHype, hypeUsd),
    liquidityUsd: usd(token.tvlHype, hypeUsd), hypeReserve: number(token.reserveHype),
    hypeReserveUsd: usd(token.reserveHype, hypeUsd), holders: number(token.holders), top10: number(token.top10Pct),
    createdAt: number(token.createdAt) * 1000, updatedAt: Date.parse(token.market?.observedAt ?? ''),
    state: 'available', venues: pool ? [{ id, pool, name: venue, protocol: venue + (token.poolVersion === 'v3' ? ' V3' : ' V4'), state: 'available', hasSnapshot: false }] : [],
    windows: { '1': windowStats('1h'), '6': windowStats('6h'), '24': windowStats('24h') },
    description: ['', ''],
  };
}
