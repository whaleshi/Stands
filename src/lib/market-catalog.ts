import { runtime } from "../config/runtime";
import { poolHype, price, SUPPLY, type Token } from "./domain";
import { HYPE_USD, ordinaryHolders } from "./market";
export type MarketSource = "Stands" | "Boxa" | "ElysPump" | "Kleos";
export type MarketWindow = "1" | "6" | "24";
export type TradingState = "available" | "pending" | "restricted" | "paused";
export type WindowStats = { volumeUsd: number; change: number; buys: number; sells: number };
export type MarketVenue = { id: string; name: string; pool: string; protocol: string; state: TradingState; hasSnapshot: boolean };
export type MarketAsset = {
  id: string; network: "Elysium"; address: string; name: string; symbol: string; source: MarketSource; tokenId?: string;
  art: string; color: string; image?: string; priceUsd: number; totalSupply: number; circulatingSupply?: number;
  valuation: "MC" | "FDV"; liquidityUsd: number; hypeReserve: number; holders: number; top10: number;
  createdAt: number; updatedAt: number; state: TradingState; venues: MarketVenue[];
  windows: Record<MarketWindow, WindowStats>; description: [string, string]; xUrl?: string; telegramUrl?: string; websiteUrl?: string;
};
export const MARKET_SOURCES: MarketSource[] = ["Stands", "Boxa", "ElysPump", "Kleos"];
// Frontend reference snapshots. Live adapters must replace prices, histories,
// balances and protocol metadata together before an external venue can trade.
export const SNAPSHOT_AT = Date.parse("2026-11-03T04:30:00+08:00");
export const assetKey = (address: string, network = "Elysium") => network.toLowerCase() + ":" + address.toLowerCase();
const address = (n: number) => "0x" + n.toString(16).padStart(40, "0");
function windows(volume: number, change: number, count: number): Record<MarketWindow, WindowStats> {
  const result = {} as Record<MarketWindow, WindowStats>;
  for (const [key, share] of [["1", .08], ["6", .36], ["24", 1]] as const) {
    const trades = Math.round(count * share), buys = Math.round(trades * .59);
    result[key] = { volumeUsd: Math.round(volume * share * 100) / 100, change: Math.round(change * (key === "1" ? .18 : key === "6" ? .62 : 1) * 100) / 100, buys, sells: trades - buys };
  }
  return result;
}
const definitions = [
  ["Orbit Club", "ORB", "Boxa", .00482, 100_000_000, 78_000_000, 482_100, 23.8, 86_400, 1432, "orbit", "#b6d8fd", "pending", 36],
  ["Day One", "DAY", "ElysPump", .000186, 2_000_000_000, 1_200_000_000, 264_800, 12.4, 42_600, 964, "sun", "#ffcaa8", "pending", 18],
  ["Agora", "AGORA", "Kleos", .0284, 21_000_000, 16_800_000, 189_300, -4.6, 73_200, 2176, "mountain", "#c9dfb8", "pending", 160],
  ["Common Ground", "GROUND", "Boxa", .00143, 500_000_000, 320_000_000, 96_200, 8.7, 31_900, 738, "flower", "#e7c8df", "restricted", 8],
  ["Still Here", "HERE", "ElysPump", .0842, 10_000_000, 6_000_000, 31_400, -12.6, 12_800, 461, "moon", "#c9cdf7", "paused", 72],
  ["Day One", "DAY", "Kleos", .000912, 84_000_000, undefined, 18_600, 3.1, 9_400, 295, "smile", "#f2d88c", "pending", 12],
] as const;
export const externalAssets: MarketAsset[] = definitions.map((d, i) => {
  const [name, symbol, source, priceUsd, totalSupply, circulatingSupply, volume, change, liquidityUsd, holders, art, color, state, age] = d;
  const contract = address(0xbed100 + i);
  return { id: assetKey(contract), network: "Elysium", address: contract, name, symbol, source, priceUsd, totalSupply, circulatingSupply,
    valuation: circulatingSupply == null ? "FDV" : "MC", liquidityUsd, hypeReserve: liquidityUsd / HYPE_USD / 2, holders, top10: [18.4, 24.8, 14.6, 31.2, 22.1, 16.9][i],
    art: "brand", color: "#eee", state, createdAt: SNAPSHOT_AT - age * 3600000, updatedAt: SNAPSHOT_AT,
    windows: windows(volume, change, Math.round(volume / (74 + i * 11))),
    venues: [{ id: "primary-" + i, name: source + " · HYPE", pool: address(0xfae100 + i), protocol: source, state, hasSnapshot: true },
      ...(i === 0 ? [{ id: "secondary-0", name: "HYPE / ORB", pool: address(0xfae200), protocol: "V4", state: "pending" as const, hasSnapshot: false }] : [])],
    description: ["Elysium 社区代币。发行规则及交易阶段以原协议为准。", "An Elysium community token. Launch rules and trading phases follow its original protocol."],
  };
});
export const externalWalletPositions: Record<string, number> = { [externalAssets[0].id]: 12_500, [externalAssets[1].id]: 86_000 };
export function standsMarketAsset(token: Token): MarketAsset {
  const stats = ordinaryHolders(token);
  const lastTrade = Math.max(token.createdAt, ...token.trades.map(trade => trade.at));
  return { id: assetKey(token.address), network: "Elysium", address: token.address, tokenId: token.id, name: token.name, symbol: token.symbol,
    source: "Stands", art: token.art, color: token.color, image: token.image, priceUsd: price(token) * HYPE_USD, totalSupply: SUPPLY, circulatingSupply: SUPPLY, valuation: "MC",
    liquidityUsd: (poolHype(token) + (SUPPLY - token.sold) * price(token)) * HYPE_USD, hypeReserve: poolHype(token), holders: stats.length,
    top10: stats.slice(0, 10).reduce((sum, holder) => sum + holder.amount, 0) / SUPPLY * 100,
    createdAt: token.createdAt, updatedAt: lastTrade, state: "available",
    venues: [{ id: "stands-" + token.id, name: "Stands · V4", protocol: "Stands V4", pool: "", state: "available", hasSnapshot: token.totalVolume > 0 }],
    windows: windows(token.volume * HYPE_USD, token.change, Math.max(token.trades.length, Math.round(token.volume / 1.4))),
    description: [token.description, token.descriptionEn || token.description], xUrl: token.xUrl, telegramUrl: token.telegramUrl, websiteUrl: token.websiteUrl };
}
export function catalog(tokens: Token[]): MarketAsset[] {
  // A token is one network+contract entry, even with multiple venues or names.
  return [...new Map([...tokens.map(standsMarketAsset), ...(runtime.mode === "live" ? [] : externalAssets)].map(asset => [asset.id, asset])).values()];
}
export const assetValuation = (asset: MarketAsset) => asset.priceUsd * (asset.valuation === "MC" ? asset.circulatingSupply! : asset.totalSupply);
export function selectMarkets(assets: MarketAsset[], query: string, source: string, window: MarketWindow, sort: string) {
  const search = query.trim().toLowerCase(), exact = /^0x[0-9a-f]{40}$/.test(search);
  return assets.filter(asset => (source === "all" || asset.source === source) && (!search || (exact ? asset.address.toLowerCase() === search : [asset.name, asset.symbol, asset.address].some(value => value.toLowerCase().includes(search)))))
    .sort((a, b) => (sort === "change" ? b.windows[window].change - a.windows[window].change : sort === "liquidity" ? b.liquidityUsd - a.liquidityUsd : sort === "new" ? b.createdAt - a.createdAt : sort === "valuation" ? assetValuation(b) - assetValuation(a) : b.windows[window].volumeUsd - a.windows[window].volumeUsd) || a.id.localeCompare(b.id));
}
export function marketTotals(assets: MarketAsset[], window: MarketWindow) {
  return assets.reduce((sum, asset) => ({ count: sum.count + 1, volumeUsd: Math.round((sum.volumeUsd + asset.windows[window].volumeUsd) * 100) / 100, trades: sum.trades + asset.windows[window].buys + asset.windows[window].sells }), { count: 0, volumeUsd: 0, trades: 0 });
}
export function referenceHistory(asset: MarketAsset) {
  const latest = asset.updatedAt / 1000, change = asset.windows["24"].change / 100, opening = asset.priceUsd / (1 + change);
  return Array.from({ length: 1441 }, (_, i) => { const progress = i / 1440; return { time: latest - (1440 - i) * 60,
    value: opening + (asset.priceUsd - opening) * progress + Math.sin(progress * Math.PI) * opening * (.018 * Math.sin(i * .21) + .008 * Math.sin(i * .63)) }; });
}
export function referenceVolumes(asset: MarketAsset) {
  const values = Array<number>(288).fill(0);
  for (const [start, end, target] of [[0,216,asset.windows["24"].volumeUsd-asset.windows["6"].volumeUsd],[216,276,asset.windows["6"].volumeUsd-asset.windows["1"].volumeUsd],[276,288,asset.windows["1"].volumeUsd]]) {
    const weights = Array.from({length:end-start},(_,i)=>1+Math.abs(Math.sin((start+i)*1.3))*3), sum=weights.reduce((a,b)=>a+b,0);
    weights.forEach((weight,i)=>{ values[start+i]=target*weight/sum; });
  }
  return values.map((value,i)=>({time:asset.updatedAt/1000-(287-i)*300,value}));
}
export function externalHolders(asset: MarketAsset) {
  const shares = [4.4,3.2,2.7,2.1,1.8,1.6,1.4,1.2,1.1,.9], total = shares.reduce((a,b) => a+b,0);
  return shares.map((share, i) => ({ address: address(0xcce100 + externalAssets.indexOf(asset) * 30 + i), percent: share / total * asset.top10 }));
}
