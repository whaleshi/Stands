export const SUPPLY = 1_000_000_000;
export const RULES_VERSION = "2026-11-03";
export const SELF_SPLIT = [10, 0, 30, 60] as const;
export const INITIAL_FDV = 60;
export const INVITE_WINDOW = 7 * 24 * 60 * 60 * 1000;
export const OPENING_WINDOW = 60_000;
export const OPENING_CAP = SUPPLY * 0.01;
export const GAS = 0.00012;
export const WALLET = "0x71C4A3c9e52D6f83b1aE8640C35209dE6a7B8a2F";
export const SECOND_WALLET = "0x831eD4b7C2a69E58e4a60247fC9266C81151b9D3";
export type Identity = { avatarUrl?: string; id: string; handle: string; name: string; art: string; color: string };
export type Mode = "self" | "invite";
export type TokenStatus = "self" | "pending" | "expired" | "endorsed";
export type IncomeRole = "creator" | "recipient";
export type Ledger = {
  creator: number; recipient: number; pending: number; platform: number;
  buyback: number; expired: number; creatorWithdrawn: number; recipientWithdrawn: number;
};
export type Trade = { id: string; wallet: string; side: "buy" | "sell"; hype: number; quantity: number; fee: number; at: number };
export type Token = {
  id: string; name: string; symbol: string; description: string; descriptionEn?: string;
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
  version: 2; revision: number; tokens: Token[]; balance: number; holdings: Record<string, number>;
  withdrawals: Withdrawal[]; identity?: Identity; payoutWallet?: string; events: AttributionEvent[];
};
export type CreateDraft = {
  name: string; symbol: string; description: string; image?: string; mode: Mode; target?: Identity;
  buyTax: number; sellTax: number; initialBuy: number; xUrl?: string; telegramUrl?: string; websiteUrl?: string;
};
export class ProductError extends Error {}
const fail = (code: string): never => { throw new ProductError(code); };
export const round = (value: number) => Math.round(value * 1e12) / 1e12;
export const short = (value: string) => value.slice(0, 6) + "…" + value.slice(-4);
export const emptyLedger = (): Ledger => ({
  creator: 0, recipient: 0, pending: 0, platform: 0, buyback: 0, expired: 0,
  creatorWithdrawn: 0, recipientWithdrawn: 0,
});
export const deadline = (t: Token) => t.createdAt + INVITE_WINDOW;
export const status = (t: Token, now = Date.now()): TokenStatus =>
  t.mode === "self" ? "self" : t.endorsedAt !== undefined ? "endorsed" : now >= deadline(t) ? "expired" : "pending";
export const price = (t: Pick<Token, "sold">) => INITIAL_FDV / SUPPLY / Math.pow(1 - t.sold / SUPPLY, 2);
export const fdv = (t: Pick<Token, "sold">) => price(t) * SUPPLY;
export const poolHype = (t: Pick<Token, "sold">) => INITIAL_FDV * (1 / (1 - t.sold / SUPPLY) - 1);
export const feesCollected = (t: Token) => round(t.ledger.creator + t.ledger.recipient + t.ledger.pending + t.ledger.platform + t.ledger.buyback);
export function expire(t: Token, now = Date.now()): Token {
  if (status(t, now) !== "expired" || t.ledger.pending <= 0) return t;
  return { ...t, ledger: { ...t.ledger, pending: 0,
    expired: round(t.ledger.expired + t.ledger.pending),
    buyback: round(t.ledger.buyback + t.ledger.pending) } };
}
export function settle(store: Store, now = Date.now()): Store {
  const tokens = store.tokens.map(t => expire(t, now));
  return tokens.some((t, i) => t !== store.tokens[i]) ? { ...store, tokens } : store;
}
export function allocate(token: Token, fee: number, now: number): Token {
  const t = expire(token, now), l = { ...t.ledger };
  if (t.mode === "self") {
    const parts = split(t, now);
    l.creator = round(l.creator + fee * parts[0] / 100);
    l.buyback = round(l.buyback + fee * parts[3] / 100);
  } else {
    l.creator = round(l.creator + fee * 0.05);
    l.buyback = round(l.buyback + fee * 0.2);
    const part = round(fee * 0.45);
    if (t.endorsedAt !== undefined) l.recipient = round(l.recipient + part);
    else if (now < deadline(t)) l.pending = round(l.pending + part);
    else { l.buyback = round(l.buyback + part); l.expired = round(l.expired + part); }
  }
  l.platform = round(l.platform + fee * 0.3);
  return { ...t, ledger: l };
}
export const available = (t: Token, role: IncomeRole) =>
  round(Math.max(0, role === "creator" ? t.ledger.creator - t.ledger.creatorWithdrawn : t.ledger.recipient - t.ledger.recipientWithdrawn));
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
  let fee: number, quantity: number, grossHype: number, received: number, nextSold: number;
  const before = price(t), remaining = SUPPLY - t.sold;
  if (side === "buy") {
    grossHype = input;
    fee = input * t.buyTax / 100;
    const net = input - fee;
    nextSold = SUPPLY * (1 - 1 / (SUPPLY / remaining + net / INITIAL_FDV));
    quantity = nextSold - t.sold;
    received = quantity;
  } else {
    quantity = input;
    if (quantity > t.sold || quantity >= SUPPLY) return fail("liquidity");
    nextSold = t.sold - quantity;
    grossHype = INITIAL_FDV * (SUPPLY / remaining - SUPPLY / (SUPPLY - nextSold));
    fee = grossHype * t.sellTax / 100;
    received = grossHype - fee;
  }
  if (received <= 0 || !Number.isFinite(received) || nextSold >= SUPPLY) return fail("liquidity");
  const average = (grossHype - (side === "buy" ? fee : 0)) / quantity;
  const impact = Math.abs(average / before - 1) * 100;
  return { side, input, quantity, grossHype, fee, received, minReceived: received * (1 - slippage / 100), impact, nextSold, slippage };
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
  if (q.received + 1e-9 < minReceived) return fail("quoteChanged");
  const holding = s.holdings[id] || 0;
  if (side === "buy" && amount + GAS > s.balance + 1e-10) return fail("balance");
  if (side === "sell" && amount > holding + 1e-9) return fail("holding");
  if (side === "sell" && s.balance < GAS) return fail("gas");
  const bought = t.openingBought[wallet.toLowerCase()] || 0;
  if (side === "buy" && at < t.createdAt + OPENING_WINDOW && bought + q.quantity > OPENING_CAP + 1e-6) return fail("openingCap");
  const record: Trade = { id: crypto.randomUUID(), wallet, side, hype: q.grossHype, quantity: q.quantity, fee: q.fee, at };
  const reference = price(t) / (1 + t.change / 100);
  t = allocate({ ...t, sold: q.nextSold, change: Math.round((price({ sold: q.nextSold }) / reference - 1) * 10000) / 100,
    volume: round(t.volume + q.grossHype), totalVolume: round(t.totalVolume + q.grossHype),
    creatorHolding: wallet.toLowerCase() === t.creator.toLowerCase() ? t.creatorHolding + (side === "buy" ? q.quantity : -q.quantity) : t.creatorHolding,
    openingBought: side === "buy" && at < t.createdAt + OPENING_WINDOW
      ? { ...t.openingBought, [wallet.toLowerCase()]: bought + q.quantity } : t.openingBought,
    trades: [record, ...t.trades].slice(0, 100),
  }, q.fee, at);
  return withToken({ ...s,
    balance: round(s.balance + (side === "buy" ? -amount : q.received) - GAS),
    holdings: { ...s.holdings, [id]: Math.max(0, holding + (side === "buy" ? q.quantity : -q.quantity)) },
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
    ledger: { ...t.ledger, recipient: round(t.ledger.recipient + t.ledger.pending), pending: 0 } });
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
  if (role === "creator") ledger.creatorWithdrawn = round(ledger.creatorWithdrawn + amount);
  else ledger.recipientWithdrawn = round(ledger.recipientWithdrawn + amount);
  return withToken({ ...s, balance: round(s.balance - GAS + (destination.toLowerCase() === wallet.toLowerCase() ? amount : 0)),
    withdrawals: [record, ...s.withdrawals] }, { ...t, ledger });
}
export function createToken(s: Store, d: CreateDraft, wallet: string, at = Date.now()): { store: Store; token: Token } {
  if (!d.name.trim() || !/^[A-Z0-9]{1,12}$/.test(d.symbol)) return fail("fields");
  if (d.mode === "invite" && !d.target) return fail("resolveX");
  if (![d.buyTax, d.sellTax].every(v => Number.isInteger(v) && v >= 1 && v <= 10)) return fail("tax");
  if (!Number.isFinite(d.initialBuy) || d.initialBuy < 0) return fail("amount");
  if (d.initialBuy + GAS > s.balance + 1e-10) return fail("balance");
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
    const reference = price(t) / (1 + t.change / 100);
  t = allocate({ ...t, sold: q.nextSold, change: Math.round((price({ sold: q.nextSold }) / reference - 1) * 10000) / 100, volume: d.initialBuy, totalVolume: d.initialBuy,
      firstBuy: { hype: d.initialBuy, quantity }, creatorHolding: quantity,
      trades: [{ id: crypto.randomUUID(), wallet, side: "buy", hype: d.initialBuy, quantity, fee: q.fee, at }],
    }, q.fee, at);
  }
  return { token: t, store: { ...s, tokens: [t, ...s.tokens],
    balance: round(s.balance - d.initialBuy - GAS), holdings: { ...s.holdings, [t.id]: quantity } } };
}
export function platformTotals(tokens: Token[], at = Date.now()) {
  const list = tokens.map(t => expire(t, at));
  const self = round(list.filter(t => t.mode === "self").reduce((v, t) => v + t.ledger.buyback, 0));
  const expired = round(list.reduce((v, t) => v + t.ledger.expired, 0));
  const invite = round(list.filter(t => t.mode === "invite").reduce((v, t) => v + t.ledger.buyback - t.ledger.expired, 0));
  return { self, invite, expired, collected: round(self + invite + expired),
    platform: round(list.reduce((v, t) => v + t.ledger.platform, 0)), spent: 0, repurchased: 0, burned: 0 };
}
