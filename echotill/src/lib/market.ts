import { formatUnits, parseUnits } from "viem";
import { COLLECTION_SIZE, editionOf } from "./rarity";
import settlement from "./settlement-deployment.json";

export { COLLECTION_SIZE } from "./rarity";

export const UNIT = 10n ** 18n;
const Q96 = 2n ** 96n;
export const INITIAL_SUPPLY = BigInt(COLLECTION_SIZE) * UNIT;
export const DAY = 86_400;
export const TERM = 30 * DAY;
export const BUYER_CASHBACK_BPS = 20n;
export const QUOTE_TTL = 300;
export const CHAIN_ID = settlement.chainId;
export const RPC = settlement.rpcUrl;
export const EXPLORER = "https://elysiumexplore.com";
export const INFRA = {
  "Universal Router": "0x1B341FDD55d56F8E08409A2C25DDFad93Eb03C1a",
  PoolManager: "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1",
  "V4 Quoter": "0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5",
  StateView: "0x27eD73aE0652fdCf71d6793412A7525f32bE9dfE",
  Permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3",
} as const;

export type Side = "buy" | "sell";
export type Wallet = { hype: bigint; echo: bigint };
export type Ledger = { commission: bigint; cashback: bigint; rewards: bigint; sales: bigint };
export type Pool = { sqrt: bigint; hype: bigint; echo: bigint };
export type Till = { id: number; owner: string; litAt: number; version: number };
export type Listing = { id: number; seller: string; price: bigint; expires: number; version: number; nonce: number };
type Binding = { id: number; expires: number };
export type Trade = {
  id: number; time: number; side: Side; account: string; hype: bigint; echo: bigint;
  fee: bigint; commission: bigint; cashback: bigint; rewards: bigint; price: number; till: number; repeat: boolean;
};
export type Activity = {
  id: number; time: number; owner: string; kind: "light" | "claim" | "list" | "cancel" | "purchase" | "sale";
  till?: number; amount?: bigint; breakdown?: Ledger;
};
export type MarketState = {
  pool: Pool; tills: Record<number, Till>; listings: Record<number, Listing>;
  bindings: Record<string, Binding>; trades: Trade[]; activity: Activity[];
  bootstrap: bigint; sequence: number; nextTill: number;
};
export type Quote = {
  side: Side; input: bigint; output: bigint; fee: bigint; minimum: bigint; slippage: number;
  impact: number; sqrt: bigint; poolHype: bigint; echo: bigint; till: number; expires: number; repeat: boolean;
  commission: bigint; cashback: bigint; treasury: bigint; rewards: bigint; at: number;
};
export type ErrorCode = "amount" | "depth" | "funds" | "changed" | "expired" | "owner" | "listing" | "nothing" | "supply" | "replaced" | "unconfirmed";
export class MarketError extends Error {
  constructor(readonly code: ErrorCode) { super(code); }
}

export const emptyWallet: Wallet = { hype: 0n, echo: 0n };
export const emptyLedger: Ledger = { commission: 0n, cashback: 0n, rewards: 0n, sales: 0n };
export const sumLedger = (ledger: Ledger) => ledger.commission + ledger.cashback + ledger.rewards + ledger.sales;
export const seconds = () => Math.floor(Date.now() / 1000);
export const raw = (amount: bigint) => formatUnits(amount, 18);
export const numeric = (amount: bigint) => Number(raw(amount));
export const tillNumber = (id: number) => "#" + String(id).padStart(4, "0");
export const shortWallet = (address: string, leadingHexDigits = 4) => address.slice(0, 2 + leadingHexDigits) + "…" + address.slice(-4);
export const spot = (pool: Pool) => (Number(Q96) / Number(pool.sqrt)) ** 2;

export function parseAmount(value: string) {
  const clean = value.trim().replace(",", ".");
  if (!/^(?:[0-9]+(?:\.[0-9]{0,18})?|\.[0-9]{1,18})$/.test(clean) || clean.length > 37) return 0n;
  return parseUnits(clean, 18);
}

export function listingOf(state: MarketState, id: number, now: number) {
  const listing = state.listings[id];
  const till = state.tills[id];
  if (listing && till && listing.expires > now && listing.seller === till.owner && listing.version === till.version) return listing;
  return undefined;
}

export function tillStats(state: MarketState, id: number, now: number) {
  const trades = state.trades.filter((item) => item.till === id && item.time >= now - TERM);
  const active = Object.entries(state.bindings).filter(([owner, binding]) => (
    binding.id === id && binding.expires > now && owner !== state.tills[id]?.owner
  )).map(([, binding]) => binding.expires).sort((a, b) => a - b);
  return {
    trades, active, volume: trades.reduce((total, trade) => total + trade.hype, 0n),
    commission: trades.reduce((total, trade) => total + trade.commission, 0n),
    returning: new Set(trades.filter((trade) => trade.repeat).map((trade) => trade.account)).size,
  };
}
