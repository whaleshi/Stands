import { fdv, poolHype, price, SUPPLY, WALLET, type Token } from "./domain";
// Replace this fixture quote with the market-data adapter when live services are connected.
export const HYPE_USD = 24.85;
export const marketCapUsd = (token: Pick<Token, "sold">) => fdv(token) * HYPE_USD;
export function usdPrice(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value === 0) return "$0";
  if (value < 1e-14) return "<$0.00000000000001";
  const digits = Math.min(14, Math.max(2, Math.ceil(-Math.log10(value)) + 3));
  return "$" + value.toLocaleString("en-US", { maximumFractionDigits: digits });
}
// The fixture index backs both the holder table and its summary. Connected-wallet
// visibility changes labels only, never holder counts, concentration or totals.
export function ordinaryHolders(token: Token, walletHolding = 0) {
  const known = new Map<string, { address: string; amount: number; creator: boolean }>();
  known.set(token.creator.toLowerCase(), { address: token.creator, amount: token.creatorHolding, creator: true });
  if (walletHolding > 0) known.set(WALLET.toLowerCase(), { address: WALLET, amount: walletHolding, creator: token.creator.toLowerCase() === WALLET.toLowerCase() });
  const remainder = Math.max(0, token.sold - [...known.values()].reduce((sum, row) => sum + row.amount, 0));
  const weights = Array.from({ length: 30 }, (_, i) => 1 / Math.pow(i + 3, 1.2)), total = weights.reduce((sum, value) => sum + value, 0);
  const tail = remainder > 0 ? weights.map((weight, i) => ({ address: "0x" + (983451 + i).toString(16).padStart(40, "0"), amount: remainder * weight / total, creator: false })) : [];
  return [...known.values(), ...tail].filter(row => row.amount > 0).sort((a, b) => b.amount - a.amount);
}
export function tokenMarketStats(token: Token, walletHolding = 0) {
  const holders = ordinaryHolders(token, walletHolding);
  return { marketCap: marketCapUsd(token), volume: token.volume * HYPE_USD, holders: holders.length,
    top10: holders.slice(0, 10).reduce((sum, row) => sum + row.amount, 0) / SUPPLY * 100,
    liquidity: (poolHype(token) + (SUPPLY - token.sold) * price(token)) * HYPE_USD };
}
export function usdCompact(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const suffixes = ["", "K", "M", "B", "T"];
  let unit = Math.min(4, Math.max(0, Math.floor(Math.log10(Math.max(1, Math.abs(value))) / 3)));
  let scaled = value / Math.pow(1000, unit);
  if (Math.abs(Math.round(scaled * 100) / 100) >= 1000 && unit < 4) { unit++; scaled = value / Math.pow(1000, unit); }
  return "$" + new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(scaled) + suffixes[unit];
}
