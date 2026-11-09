import {hypePerToken,lockedPoolAmounts,type PoolMarket} from './token-market';
import { bn, sum, BigNumber } from "./number";
export const CREATE_DRAFT_KEY = "stands-create-draft";
export const SUPPLY = 1_000_000_000;
export const RULES_VERSION = "2026-11-03";
export const SELF_SPLIT = [10, 0, 30, 60] as const;
export const INITIAL_FDV = 60;
export const INVITE_WINDOW = 7 * 24 * 60 * 60 * 1000;
export const OPENING_WINDOW = 60_000;
export const OPENING_CAP = bn(SUPPLY).times("0.01").toNumber();
export const GAS = 0.00012;
export const WALLET = "0x71C4A3c9e52D6f83b1aE8640C35209dE6a7B8a2F";
export const SECOND_WALLET = "0x831eD4b7C2a69E58e4a60247fC9266C81151b9D3";
export type Identity = { avatarUrl?: string; id: string; handle: string; name: string; art: string; color: string };
export const isPlatformToken=(token:{platformToken?:boolean;onchain?:{platformToken?:boolean}})=>token.platformToken===true||token.onchain?.platformToken===true;
export type Mode = "self" | "invite";
export type TokenStatus = "self" | "pending" | "expired" | "endorsed";
export type IncomeRole = "creator" | "recipient";
export type Ledger = {
  creator: number; recipient: number; pending: number; platform: number;
  buyback: number; expired: number; creatorWithdrawn: number; recipientWithdrawn: number;
};
export type Trade = { id: string; wallet: string; side: "buy" | "sell"; hype: number; quantity: number; fee: number; at: number };
export type HookLaunchInfo = { supply: string; treasury: string; projectBps: number; projectFees: number; projectPaid: number; tradingOpenedAt?: number };
export type Token = {
  hookLaunch?: HookLaunchInfo;
  onchain?: { platformToken?:boolean; platformConfiguredAt?:number; market?:PoolMarket; holderCount?:number; walletBalance?:string; launchId: string; claimable?: string; blockNumber: string; metadataReady: boolean; historyReady?: boolean; holders?: {address:string;amount:number;creator:boolean}[]; totalFees?: number; poolTokens?:number; burned?:number };
  id: string; name: string; symbol: string; metadataURI?:string; launchIdeaId?: string; description: string; descriptionEn?: string;
  color: string; art: string; image?: string; mode: Mode; target?: Identity;
  rulesVersion?: typeof RULES_VERSION | "legacy";
  creator: string; creatorName: string; address: string; createdAt: number; endorsedAt?: number;
  recipientWallet?: string; buyTax: number; sellTax: number;
  xUrl?: string; telegramUrl?: string; websiteUrl?: string;
  sold: number; volume: number; totalVolume: number; change: number;
  firstBuy: { hype: number; quantity: number };
  creatorHolding: number; ledger: Ledger; trades: Trade[]; openingBought: Record<string, number>;
};
export type Withdrawal = { id: string; tokenId: string; role: IncomeRole; amount: number; wallet: string; at: number };
export type EventName = "view" | "wallet" | "first-trade" | "revisit" | "share" | "create" | "claim" | "late-claim";
export type AttributionEvent = { id: string; name: EventName; tokenId?: string; source?: string; at: number };
export type Store = {
  platformFunding?:import('./platform-funding').PlatformFunding;
  version: 2; revision: number; tokens: Token[]; balance: number; holdings: Record<string, number>;
  withdrawals: Withdrawal[]; identity?: Identity; payoutWallet?: string; events: AttributionEvent[];
};
export type CreateDraft = {
  name: string; symbol: string; description: string; image?: string; mode: Mode; target?: Identity;
  buyTax: number; sellTax: number; initialBuy: number; initialBuyText?: string; xUrl?: string; telegramUrl?: string; websiteUrl?: string;
};
export class ProductError extends Error {}
const fail = (code: string): never => { throw new ProductError(code); };
export const round = (value: number) => bn(value).decimalPlaces(12, BigNumber.ROUND_HALF_CEIL).toNumber();
export const short = (value: string) => value.slice(0, 6) + "…" + value.slice(-4);
export const emptyLedger = (): Ledger => ({
  creator: 0, recipient: 0, pending: 0, platform: 0, buyback: 0, expired: 0,
  creatorWithdrawn: 0, recipientWithdrawn: 0,
});
export const deadline = (t: Pick<Token,"createdAt">) => t.createdAt + INVITE_WINDOW;
export const status = (t: Pick<Token,"createdAt"|"mode"|"endorsedAt">, now = Date.now()): TokenStatus =>
  t.mode === "self" ? "self" : t.endorsedAt !== undefined ? "endorsed" : now >= deadline(t) ? "expired" : "pending";
export const price = (t: Pick<Token, "sold"> & Partial<Pick<Token,"onchain">>) => t.onchain ? (t.onchain.market?hypePerToken(t.onchain.market.sqrtPriceX96).toNumber():Number.NaN) : bn(INITIAL_FDV).div(SUPPLY).div(bn(1).minus(bn(t.sold).div(SUPPLY)).pow(2)).toNumber();
export const fdv = (t: Pick<Token, "sold"> & Partial<Pick<Token,"onchain"|"hookLaunch">>) => bn(price(t)).times(t.hookLaunch?.supply??SUPPLY).toNumber();
export const poolHype = (t: Pick<Token, "sold"> & Partial<Pick<Token,"onchain">>) => t.onchain ? lockedPoolAmounts(t.onchain.market).hype.toNumber() : bn(INITIAL_FDV).times(bn(1).div(bn(1).minus(bn(t.sold).div(SUPPLY))).minus(1)).toNumber();
export const feesCollected = (t: Token) => t.onchain ? t.onchain.totalFees ?? Number.NaN : round(sum([t.ledger.creator, t.ledger.recipient, t.ledger.pending, t.ledger.platform, t.ledger.buyback]).toNumber());
export function expire(t: Token, now = Date.now()): Token {
  if (t.onchain || status(t, now) !== "expired" || t.ledger.pending <= 0) return t;
  return { ...t, ledger: { ...t.ledger, pending: 0,
    expired: round(bn(t.ledger.expired).plus(t.ledger.pending).toNumber()),
    buyback: round(bn(t.ledger.buyback).plus(t.ledger.pending).toNumber()) } };
}
export function settle(store: Store, now = Date.now()): Store {
  const tokens = store.tokens.map(t => expire(t, now));
  return tokens.some((t, i) => t !== store.tokens[i]) ? { ...store, tokens } : store;
}
export function allocate(token: Token, fee: number, now: number): Token {
  const t = expire(token, now), l = { ...t.ledger };
  if (t.mode === "self") {
    const parts = split(t, now);
    l.creator = round(bn(l.creator).plus(bn(fee).times(parts[0]).div(100)).toNumber());
    l.buyback = round(bn(l.buyback).plus(bn(fee).times(parts[3]).div(100)).toNumber());
  } else {
    l.creator = round(bn(l.creator).plus(bn(fee).times("0.05")).toNumber());
    l.buyback = round(bn(l.buyback).plus(bn(fee).times("0.2")).toNumber());
    const part = round(bn(fee).times("0.45").toNumber());
    if (t.endorsedAt !== undefined) l.recipient = round(bn(l.recipient).plus(part).toNumber());
    else if (now < deadline(t)) l.pending = round(bn(l.pending).plus(part).toNumber());
    else { l.buyback = round(bn(l.buyback).plus(part).toNumber()); l.expired = round(bn(l.expired).plus(part).toNumber()); }
  }
  l.platform = round(bn(l.platform).plus(bn(fee).times("0.3")).toNumber());
  return { ...t, ledger: l };
}
export const available = (t: Token, role: IncomeRole) =>
  (t.onchain ? Math.max(0, role === "creator" ? bn(t.ledger.creator).minus(t.ledger.creatorWithdrawn).toNumber() : bn(t.ledger.recipient).minus(t.ledger.recipientWithdrawn).toNumber()) : round(Math.max(0, role === "creator" ? bn(t.ledger.creator).minus(t.ledger.creatorWithdrawn).toNumber() : bn(t.ledger.recipient).minus(t.ledger.recipientWithdrawn).toNumber())));
export function split(t: Token, now = Date.now()) {
  return t.mode === "self" ? t.rulesVersion === RULES_VERSION ? SELF_SPLIT : [40, 0, 30, 30] : status(t, now) === "expired" ? [5, 0, 30, 65] : [5, 45, 30, 20];
}
export type Quote = {
  side: "buy" | "sell"; input: number; quantity: number; grossHype: number;
  fee: number; received: number; minReceived: number; impact: number; nextSold: number; slippage: number;
};
export function quote(t: Token, side: "buy" | "sell", input: number, slippage: number): Quote {
  if (!Number.isFinite(input) || input <= 0) return fail("amount");
  if (!Number.isFinite(slippage) || slippage < 0.1 || slippage > 50) return fail("slippage");
  const value = bn(input), before = bn(price(t)), remaining = bn(SUPPLY).minus(t.sold);
  let fee: BigNumber, quantity: BigNumber, grossHype: BigNumber, received: BigNumber, nextSold: BigNumber;
  if (side === "buy") {
    grossHype = value;
    fee = value.times(t.buyTax).div(100);
    const net = value.minus(fee);
    nextSold = bn(SUPPLY).times(bn(1).minus(bn(1).div(bn(SUPPLY).div(remaining).plus(net.div(INITIAL_FDV)))));
    quantity = nextSold.minus(t.sold);
    received = quantity;
  } else {
    quantity = value;
    if (quantity.gt(t.sold) || quantity.gte(SUPPLY)) return fail("liquidity");
    nextSold = bn(t.sold).minus(quantity);
    grossHype = bn(INITIAL_FDV).times(bn(SUPPLY).div(remaining).minus(bn(SUPPLY).div(bn(SUPPLY).minus(nextSold))));
    fee = grossHype.times(t.sellTax).div(100);
    received = grossHype.minus(fee);
  }
  if (received.lte(0) || !received.isFinite() || nextSold.gte(SUPPLY)) return fail("liquidity");
  const average = grossHype.minus(side === "buy" ? fee : 0).div(quantity);
  const impact = average.div(before).minus(1).abs().times(100);
  return { side, input, quantity: quantity.toNumber(), grossHype: grossHype.toNumber(), fee: fee.toNumber(), received: received.toNumber(), minReceived: received.times(bn(1).minus(bn(slippage).div(100))).toNumber(), impact: impact.toNumber(), nextSold: nextSold.toNumber(), slippage };

}
function withToken(s: Store, token: Token): Store {
  return { ...s, tokens: s.tokens.map(t => t.id === token.id ? token : t) };
}
export function executeTrade(s: Store, id: string, side: "buy" | "sell", amount: number, slippage: number,
  wallet: string, minReceived: number, at = Date.now()): Store {
  let t = s.tokens.find(t => t.id === id);
  if (!t) return fail("missing");
  t = expire(t, at);
  const q = quote(t, side, amount, slippage);
  if (bn(q.received).plus("1e-9").lt(minReceived)) return fail("quoteChanged");
  const holding = s.holdings[id] || 0;
  if (side === "buy" && bn(amount).plus(GAS).gt(bn(s.balance).plus("1e-10"))) return fail("balance");
  if (side === "sell" && bn(amount).gt(bn(holding).plus("1e-9"))) return fail("holding");
  if (side === "sell" && s.balance < GAS) return fail("gas");
  const bought = t.openingBought[wallet.toLowerCase()] || 0;
  if (side === "buy" && at < t.createdAt + OPENING_WINDOW && bn(bought).plus(q.quantity).gt(bn(OPENING_CAP).plus("1e-6"))) return fail("openingCap");
  const record: Trade = { id: crypto.randomUUID(), wallet, side, hype: q.grossHype, quantity: q.quantity, fee: q.fee, at };
  const reference = bn(price(t)).div(bn(1).plus(bn(t.change).div(100))).toNumber();
  t = allocate({ ...t, sold: q.nextSold, change: bn(price({ sold: q.nextSold })).div(reference).minus(1).times(100).decimalPlaces(2, BigNumber.ROUND_HALF_CEIL).toNumber(),
    volume: round(bn(t.volume).plus(q.grossHype).toNumber()), totalVolume: round(bn(t.totalVolume).plus(q.grossHype).toNumber()),
    creatorHolding: wallet.toLowerCase() === t.creator.toLowerCase() ? bn(t.creatorHolding).plus(side === "buy" ? q.quantity : -q.quantity).toNumber() : t.creatorHolding,
    openingBought: side === "buy" && at < t.createdAt + OPENING_WINDOW
      ? { ...t.openingBought, [wallet.toLowerCase()]: bn(bought).plus(q.quantity).toNumber() } : t.openingBought,
    trades: [record, ...t.trades].slice(0, 100),
  }, q.fee, at);
  return withToken({ ...s,
    balance: round(bn(s.balance).plus(side === "buy" ? -amount : q.received).minus(GAS).toNumber()),
    holdings: { ...s.holdings, [id]: Math.max(0, bn(holding).plus(side === "buy" ? q.quantity : -q.quantity).toNumber()) },
  }, t);
}
export function confirmStand(s: Store, id: string, identity: Identity, wallet: string, consent: boolean, at = Date.now()): Store {
  let t = s.tokens.find(t => t.id === id);
  if (!t || t.mode !== "invite") return fail("missing");
  if (!consent) return fail("consent");
  if (t.target?.id !== identity.id) return fail("identity");
  if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) return fail("walletAddress");
  if (t.endorsedAt !== undefined) return fail("alreadyEndorsed");
  t = expire(t, at);
  return withToken({ ...s, payoutWallet: wallet }, { ...t, endorsedAt: at, recipientWallet: wallet,
    ledger: { ...t.ledger, recipient: round(bn(t.ledger.recipient).plus(t.ledger.pending).toNumber()), pending: 0 } });
}
export function withdraw(s: Store, id: string, role: IncomeRole, wallet: string, at = Date.now()): Store {
  const t = s.tokens.find(t => t.id === id);
  if (!t) return fail("missing");
  if (role === "creator" && t.creator.toLowerCase() !== wallet.toLowerCase()) return fail("identity");
  if (role === "recipient" && (!s.identity || s.identity.id !== t.target?.id || t.endorsedAt === undefined)) return fail("identity");
  const amount = available(t, role);
  if (amount <= 1e-12) return fail("nothing");
  if (s.balance < GAS) return fail("gas");
  const destination = role === "creator" ? wallet : s.payoutWallet || t.recipientWallet;
  if (!destination) return fail("walletAddress");
  const record: Withdrawal = { id: crypto.randomUUID(), tokenId: id, role, amount, wallet: destination, at };
  const ledger = { ...t.ledger };
  if (role === "creator") ledger.creatorWithdrawn = round(bn(ledger.creatorWithdrawn).plus(amount).toNumber());
  else ledger.recipientWithdrawn = round(bn(ledger.recipientWithdrawn).plus(amount).toNumber());
  return withToken({ ...s, balance: round(bn(s.balance).minus(GAS).plus(destination.toLowerCase() === wallet.toLowerCase() ? amount : 0).toNumber()),
    withdrawals: [record, ...s.withdrawals] }, { ...t, ledger });
}
export function createToken(s: Store, d: CreateDraft, wallet: string, at = Date.now()): { store: Store; token: Token } {
  if (!d.name.trim() || !/^[A-Z0-9]{1,12}$/.test(d.symbol)) return fail("fields");
  if (d.mode === "invite" && !d.target) return fail("resolveX");
  if (![d.buyTax, d.sellTax].every(v => Number.isInteger(v) && v >= 1 && v <= 10)) return fail("tax");
  if (!Number.isFinite(d.initialBuy) || d.initialBuy < 0) return fail("amount");
  if (bn(d.initialBuy).plus(GAS).gt(bn(s.balance).plus("1e-10"))) return fail("balance");
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  const contract = "0x" + Array.from(bytes).map(b => b.toString(16).padStart(2, "0")).join("");
  let t: Token = {
    ...d, id: crypto.randomUUID(), name: d.name.trim(), description: d.description.trim(), art: "brand", color: "#ffcaa8",
    creator: wallet, creatorName: s.identity?.name || short(wallet), address: contract, createdAt: at, rulesVersion: RULES_VERSION,
    sold: 0, volume: 0, totalVolume: 0, change: 0, firstBuy: { hype: 0, quantity: 0 },
    creatorHolding: 0, ledger: emptyLedger(), trades: [], openingBought: {},
  };
  let quantity = 0;
  if (d.initialBuy > 0) {
    const q = quote(t, "buy", d.initialBuy, 1);
    quantity = q.quantity;
    const reference = bn(price(t)).div(bn(1).plus(bn(t.change).div(100))).toNumber();
  t = allocate({ ...t, sold: q.nextSold, change: bn(price({ sold: q.nextSold })).div(reference).minus(1).times(100).decimalPlaces(2, BigNumber.ROUND_HALF_CEIL).toNumber(), volume: d.initialBuy, totalVolume: d.initialBuy,
      firstBuy: { hype: d.initialBuy, quantity }, creatorHolding: quantity,
      trades: [{ id: crypto.randomUUID(), wallet, side: "buy", hype: d.initialBuy, quantity, fee: q.fee, at }],
    }, q.fee, at);
  }
  return { token: t, store: { ...s, tokens: [t, ...s.tokens],
    balance: round(bn(s.balance).minus(d.initialBuy).minus(GAS).toNumber()), holdings: { ...s.holdings, [t.id]: quantity } } };
}
export function platformTotals(tokens: Token[], at = Date.now()) {
  const list = tokens.map(t => expire(t, at));
  const self = round(sum(list.filter(t => t.mode === "self").map(t => t.ledger.buyback)).toNumber());
  const expired = round(sum(list.map(t => t.ledger.expired)).toNumber());
  const invite = round(sum(list.filter(t => t.mode === "invite").map(t => bn(t.ledger.buyback).minus(t.ledger.expired))).toNumber());
  return { self, invite, expired, collected: round(sum([self, invite, expired]).toNumber()),
    platform: round(sum(list.map(t => t.ledger.platform)).toNumber()), spent: 0, repurchased: 0, burned: 0 };
}
