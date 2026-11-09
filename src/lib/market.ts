import type {TokenSummary} from './token-api-types';
import {hypePerToken,poolVolumeHype,poolChange,lockedPoolAmounts} from './token-market';
import { bn, sum, formatCompactNumber, BigNumber } from "./number";
import { fdv, poolHype, price, SUPPLY, WALLET, type Token } from "./domain";
// Demo fixture only. Live UI always passes the browser-wide Binance quote.
export const HYPE_USD = 24.85;
export const marketCapUsd = (token: (Pick<Token,"sold"> & Partial<Pick<Token,"onchain"|"hookLaunch">>)|TokenSummary,hypeUsd:BigNumber.Value=HYPE_USD)=>{const market='sold' in token?token.onchain?.market:token.market;return (market?hypePerToken(market.sqrtPriceX96).times(token.hookLaunch?.supply??SUPPLY):'sold' in token?bn(fdv(token)):bn(NaN)).times(hypeUsd).toNumber();};
export function usdPrice(value: BigNumber.Value): string {
  return !bn(value).isFinite() || bn(value).lt(0) ? "—" : "$" + formatCompactNumber(value);
}
// The fixture index backs both the holder table and its summary. Connected-wallet
// visibility changes labels only, never holder counts, concentration or totals.
export function ordinaryHolders(token: Token, walletHolding = 0) {
  if (token.onchain) return token.onchain.holders || [];
  const known = new Map<string, { address: string; amount: number; creator: boolean }>();
  known.set(token.creator.toLowerCase(), { address: token.creator, amount: token.creatorHolding, creator: true });
  if (walletHolding > 0) known.set(WALLET.toLowerCase(), { address: WALLET, amount: walletHolding, creator: token.creator.toLowerCase() === WALLET.toLowerCase() });
  const remainder = BigNumber.maximum(0, bn(token.sold).minus(sum([...known.values()].map(row => row.amount)))).toNumber();
  const weights = Array.from({ length: 30 }, (_, i) => 1 / Math.pow(i + 3, 1.2)), total = weights.reduce((sum, value) => sum + value, 0);
  const tail = remainder > 0 ? weights.map((weight, i) => ({ address: "0x" + (983451 + i).toString(16).padStart(40, "0"), amount: bn(remainder).times(weight).div(total).toNumber(), creator: false })) : [];
  return [...known.values(), ...tail].filter(row => row.amount > 0).sort((a, b) => b.amount - a.amount);
}
export function tokenMarketStats(token: Token, walletHolding = 0, hypeUsd: BigNumber.Value = HYPE_USD) {
  const holders = ordinaryHolders(token, walletHolding);
  return { marketCap: marketCapUsd(token, hypeUsd), volume: tokenVolumeHype(token).times(hypeUsd).toNumber(), holders: token.onchain?.holderCount??holders.length,
    top10: sum(holders.slice(0, 10).map(row => row.amount)).div(token.hookLaunch?.supply??SUPPLY).times(100).toNumber(),
    liquidity: bn(poolHype(token)).plus((token.onchain?lockedPoolAmounts(token.onchain.market).tokens:bn(SUPPLY).minus(token.sold)).times(price(token))).times(hypeUsd).toNumber() };
}
export function usdCompact(value: BigNumber.Value, maximumFractionDigits?: number): string {
  return !bn(value).isFinite() ? "—" : "$" + formatCompactNumber(value, { maximumFractionDigits });
}

export const tokenVolumeHype=(token:Token|TokenSummary,hours=24)=>!("sold" in token)?poolVolumeHype(token.market,hours):token.onchain?poolVolumeHype(token.onchain.market,hours):bn(token.volume);
export const tokenChange=(token:Token|TokenSummary,hours=24)=>!("sold" in token)?poolChange(token.market,hours):token.onchain?poolChange(token.onchain.market,hours):token.change;
