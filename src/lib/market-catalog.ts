import type {TokenSummary} from './token-api-types';
import {assetValuation} from './asset-valuation';
export {assetValuation} from './asset-valuation';
import {hypePerToken,poolVolumeHype,poolChange} from './token-market';
import {lockedPoolAmounts} from './token-market';
import { bn, sum, type BigNumber } from "./number";
import { runtime } from "../config/runtime";
import { isPlatformToken, poolHype, price, SUPPLY, type Token } from "./domain";
import { HYPE_USD, ordinaryHolders, tokenVolumeHype, tokenChange } from "./market";
export type MarketSource = "Stands" | "Boxa" | "Ronspad" | "ElysPump" | "Kleos" | "Ascend";
export type MarketWindow = "1" | "6" | "24";
export type TradingState = "available" | "pending" | "restricted" | "paused";
export type WindowStats = { volumeUsd: number; change: number; buys: number; sells: number };
export type MarketVenue = { id: string; name: string; pool: string; protocol: string; state: TradingState; hasSnapshot: boolean };
export type MarketAsset = {
  platformToken?:boolean; id: string; network: "Elysium"; address: string; name: string; symbol: string; source: MarketSource; tokenId?: string;
  art: string; color: string; image?: string; priceUsd: number; totalSupply: number; circulatingSupply?: number;
  valuation: "MC" | "FDV"; valuationUsd?: number; liquidityUsd: number; hypeReserve: number; hypeReserveUsd?: number; holders: number; top10: number;
  createdAt: number; updatedAt: number; state: TradingState; venues: MarketVenue[];
  windows: Record<MarketWindow, WindowStats>; description: [string, string]; xUrl?: string; telegramUrl?: string; websiteUrl?: string;
};
// Frontend reference snapshots. Live adapters must replace prices, histories,
// balances and protocol metadata together before an external venue can trade.
export const SNAPSHOT_AT = Date.parse("2026-11-03T04:30:00+08:00");
export const assetKey = (address: string, network = "Elysium") => network.toLowerCase() + ":" + address.toLowerCase();
const address = (n: number) => "0x" + n.toString(16).padStart(40, "0");
function windows(volume: number, change: number, count: number): Record<MarketWindow, WindowStats> {
  const result = {} as Record<MarketWindow, WindowStats>;
  for (const [key, share] of [["1", .08], ["6", .36], ["24", 1]] as const) {
    const trades = Math.round(count * share), buys = Math.round(trades * .59);
    result[key] = { volumeUsd: bn(volume).times(share).decimalPlaces(2).toNumber(), change: bn(change).times(key === "1" ? .18 : key === "6" ? .62 : 1).decimalPlaces(2).toNumber(), buys, sells: trades - buys };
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
    valuation: circulatingSupply == null ? "FDV" : "MC", liquidityUsd, hypeReserve: bn(liquidityUsd).div(HYPE_USD).div(2).toNumber(), holders, top10: [18.4, 24.8, 14.6, 31.2, 22.1, 16.9][i],
    art: "brand", color: "#eee", state, createdAt: SNAPSHOT_AT - age * 3600000, updatedAt: SNAPSHOT_AT,
    windows: windows(volume, change, Math.round(volume / (74 + i * 11))),
    venues: [{ id: "primary-" + i, name: source + " · HYPE", pool: address(0xfae100 + i), protocol: source, state, hasSnapshot: true },
      ...(i === 0 ? [{ id: "secondary-0", name: "HYPE / ORB", pool: address(0xfae200), protocol: "V4", state: "pending" as const, hasSnapshot: false }] : [])],
    description: ["Elysium 社区代币。发行规则及交易阶段以原协议为准。", "An Elysium community token. Launch rules and trading phases follow its original protocol."],
  };
});
export const externalWalletPositions: Record<string, number> = { [externalAssets[0].id]: 12_500, [externalAssets[1].id]: 86_000 };
export function standsMarketAsset(token: Token, hypeUsd: BigNumber.Value = HYPE_USD): MarketAsset {
  const stats = ordinaryHolders(token);
  const supply = Number(token.hookLaunch?.supply ?? SUPPLY);
  const lastTrade = Math.max(token.createdAt, ...token.trades.map(trade => trade.at));
  return { id: assetKey(token.address), network: "Elysium", address: token.address, tokenId: token.id, name: token.name, symbol: token.symbol,
    platformToken:isPlatformToken(token),source: "Stands", art: token.art, color: token.color, image: token.image, priceUsd: bn(price(token)).times(hypeUsd).toNumber(), totalSupply: supply, circulatingSupply: supply, valuation: "MC",
    liquidityUsd: bn(poolHype(token)).plus((token.onchain?lockedPoolAmounts(token.onchain.market).tokens:bn(SUPPLY).minus(token.sold)).times(price(token))).times(hypeUsd).toNumber(), hypeReserve: poolHype(token), holders: stats.length,
    top10: sum(stats.slice(0, 10).map(holder => holder.amount)).div(supply).times(100).toNumber(),
    createdAt: token.createdAt, updatedAt: lastTrade, state: "available",
    venues: [{ id: "stands-" + token.id, name: "Stands · V4", protocol: "Stands V4", pool: "", state: "available", hasSnapshot: token.totalVolume > 0 }],
    windows: token.onchain ? Object.fromEntries((["1","6","24"] as const).map(key => {
      const market=token.onchain?.market;
      const swaps=market?.swaps.filter(swap=>swap.at>market.asOf-Number(key)*3600000&&swap.at<=market.asOf)||[];
      return [key,{volumeUsd:tokenVolumeHype(token,Number(key)).times(hypeUsd).toNumber(),change:tokenChange(token,Number(key)),buys:swaps.filter(swap=>bn(swap.amount0).lt(0)).length,sells:swaps.filter(swap=>bn(swap.amount0).gt(0)).length}];
    })) as Record<MarketWindow,WindowStats> : windows(tokenVolumeHype(token).times(hypeUsd).toNumber(), tokenChange(token), Math.max(token.trades.length, Math.round(token.volume / 1.4))),
    description: [token.description, token.descriptionEn || token.description], xUrl: token.xUrl, telegramUrl: token.telegramUrl, websiteUrl: token.websiteUrl };
}
export function summaryMarketAsset(token:TokenSummary,hypeUsd:BigNumber.Value):MarketAsset{
 const market=token.market,unit=market?hypePerToken(market.sqrtPriceX96):bn(NaN),locked=lockedPoolAmounts(market);
 const supply=Number(token.hookLaunch?.supply??SUPPLY);
 return {id:assetKey(token.address),network:'Elysium',address:token.address,tokenId:token.id,name:token.name,symbol:token.symbol,platformToken:isPlatformToken(token),source:'Stands',art:token.art,color:token.color,image:token.image,priceUsd:unit.times(hypeUsd).toNumber(),totalSupply:supply,circulatingSupply:supply,valuation:'MC',liquidityUsd:locked.hype.plus(locked.tokens.times(unit)).times(hypeUsd).toNumber(),hypeReserve:locked.hype.toNumber(),holders:token.holderCount??NaN,top10:Number(token.top10??NaN),createdAt:token.createdAt,updatedAt:market?.asOf??token.createdAt,state:'available',venues:[{id:'stands-'+token.id,name:'Stands · V4',protocol:'Stands V4',pool:'',state:'available',hasSnapshot:!!market}],windows:Object.fromEntries(['1','6','24'].map(key=>[key,{volumeUsd:poolVolumeHype(market,Number(key)).times(hypeUsd).toNumber(),change:poolChange(market,Number(key)),buys:market?.windows?.[key]?.buys??0,sells:market?.windows?.[key]?.sells??0}])) as Record<MarketWindow,WindowStats>,description:['','']};
}
export function catalog(tokens: (Token|TokenSummary)[], hypeUsd: BigNumber.Value = HYPE_USD): MarketAsset[] {
  // A token is one network+contract entry, even with multiple venues or names.
  return [...new Map([...tokens.map(token => 'sold' in token?standsMarketAsset(token,hypeUsd):summaryMarketAsset(token,hypeUsd)), ...(runtime.mode === "live" ? [] : externalAssets)].map(asset => [asset.id, asset])).values()];
}
export function filterMarketSearch(assets: MarketAsset[], query: string) {
  const search = query.trim().toLowerCase(), exact = /^0x[0-9a-f]{40}$/.test(search);
  if (!search) return assets;
  return assets.filter(asset => exact ? asset.address.toLowerCase() === search
    : [asset.name, asset.symbol, asset.address].some(value => value.toLowerCase().includes(search)));
}
export function selectMarkets(assets: MarketAsset[], query: string, source: string, window: MarketWindow, sort: string) {
  const platformPriority = (asset: MarketAsset) => source === 'all' && asset.platformToken ? 1 : 0;
  const sortValue = (asset: MarketAsset) => {
    const value = sort === "change" ? asset.windows[window].change
      : sort === "liquidity" ? Number.isFinite(asset.liquidityUsd) ? asset.liquidityUsd : asset.hypeReserveUsd
      : sort === "new" ? asset.createdAt : sort === "valuation" ? assetValuation(asset) : asset.windows[window].volumeUsd;
    return value != null && Number.isFinite(value) ? value : -Infinity;
  };
  return filterMarketSearch(assets, query).filter(asset => source === "all" || asset.source === source)
    .sort((a, b) => platformPriority(b) - platformPriority(a)
      || sortValue(b) - sortValue(a)
      || a.id.localeCompare(b.id));
}
export function marketTotals(assets: MarketAsset[], window: MarketWindow) {
  return assets.reduce((sum, asset) => {
    const { volumeUsd, buys, sells } = asset.windows[window];
    return { count: sum.count + 1, volumeUsd: bn(sum.volumeUsd).plus(volumeUsd || 0).decimalPlaces(2).toNumber(), trades: sum.trades + (buys || 0) + (sells || 0) };
  }, { count: 0, volumeUsd: 0, trades: 0 });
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
  return shares.map((share, i) => ({ address: address(0xcce100 + externalAssets.indexOf(asset) * 30 + i), percent: bn(share).div(total).times(asset.top10).toNumber() }));
}
