// External service fees are independent from Stands launch-pool fees and vaults.
export const EXTERNAL_FEE = { rate: 0.01, buybackShare: 0.2, incomeShare: 0.8 } as const;
const amount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(5e-19, Math.abs(b) * 1e-10);
function wei(value: number) {
  const [coefficient, exponent = "0"] = value.toString().toLowerCase().split("e"), [whole, fraction = ""] = coefficient.split(".");
  const units = BigInt(whole + fraction), places = 18 + Number(exponent) - fraction.length;
  return places >= 0 ? units * 10n ** BigInt(places) : units / 10n ** BigInt(-places);
}
const sumAmounts = (values: number[]) => Number(values.reduce((sum, value) => sum + wei(value), 0n)) / 1e18;
export function externalFeeAllocation(feeBaseHype: number) {
  if (!amount(feeBaseHype)) throw new Error("Invalid external fee basis");
  const service = wei(feeBaseHype) / 100n, buyback = service / 5n;
  return { serviceFeeHype: Number(service) / 1e18, buybackHype: Number(buyback) / 1e18, platformIncomeHype: Number(service - buyback) / 1e18 };
}
export type ExternalQuoteRequest = { assetId: string; wallet: string; side: "buy" | "sell"; input: number; slippage: number; venueId: string };
export type ExternalQuote = ExternalQuoteRequest & {
  id: string; network: "Elysium"; venue: string; poolAddress: string; expiresAt: number;
  feeBaseHype: number; serviceFeeHype: number; buybackHype: number; platformIncomeHype: number;
  protocolFees: { label: string; amount: number; symbol: string }[];
  expectedReceived: number; minReceived: number; gasHype: number; priceImpact: number;
};
export type ExternalExecution = {
  id: string; quoteId: string; assetId: string; wallet: string; side: "buy" | "sell";
  input: number; venue: string; submittedAt: number; txHash: string; explorerUrl?: string; minReceived?: number;
  status: "submitted" | "confirmed" | "failed" | "unknown";
  actual?: { feeBaseHype: number; serviceFeeHype: number; buybackHype: number; platformIncomeHype: number; netReceived: number; collectedAt: number | null };
};
export type ExternalFeeSnapshot = {
  updatedAt: number; executions: ExternalExecution[];
  nativeFunding?: { protocolFeesHype: number; platformIncomeHype: number; collections: { id: string; source: "self" | "invite" | "expired"; hype: number; at: number; txHash: string; explorerUrl?: string }[] };
  // Actual platform-token executions, queried independently from collection.
  buybacks: { id: string; at: number; hypeSpent: number; tokensBought: number; tokensBurned: number; txHash: string }[] | null;
};
export function validExternalQuote(q: ExternalQuote, request?: ExternalQuoteRequest): boolean {
  if (!q || q.network !== "Elysium" || !q.id || !q.venue || !/^0x[\da-f]{40}$/i.test(q.poolAddress) || !/^elysium:0x[\da-f]{40}$/i.test(q.assetId) || !/^0x[\da-f]{40}$/i.test(q.wallet) || !["buy", "sell"].includes(q.side)) return false;
  if (![q.input, q.slippage, q.expiresAt, q.feeBaseHype, q.serviceFeeHype, q.buybackHype, q.platformIncomeHype, q.expectedReceived, q.minReceived, q.gasHype, q.priceImpact].every(amount) || q.input <= 0 || q.feeBaseHype <= 0 || q.slippage < .1 || q.slippage > 50 || q.expectedReceived <= 0 || q.minReceived > q.expectedReceived || q.minReceived <= 0) return false;
  const fee = externalFeeAllocation(q.feeBaseHype);
  if (!close(q.serviceFeeHype, fee.serviceFeeHype) || !close(q.buybackHype, fee.buybackHype) || !close(q.platformIncomeHype, fee.platformIncomeHype)) return false;
  if (q.side === "buy" && q.feeBaseHype > q.input && !close(q.feeBaseHype, q.input)) return false;
  if (q.side === "sell" && !close(q.expectedReceived, q.feeBaseHype - q.serviceFeeHype)) return false;
  if (!Array.isArray(q.protocolFees) || !q.protocolFees.every(f => f && typeof f.label === "string" && typeof f.symbol === "string" && amount(f.amount))) return false;
  return !request || ["assetId", "wallet", "side", "input", "slippage", "venueId"].every(key => q[key as keyof ExternalQuoteRequest] === request[key as keyof ExternalQuoteRequest]);
}
export function validExternalExecution(r: ExternalExecution): boolean {
  if (!r || !r.id || !r.quoteId || !r.venue || !/^elysium:0x[\da-f]{40}$/i.test(r.assetId) || !/^0x[\da-f]{40}$/i.test(r.wallet) || !/^0x[\da-f]{64}$/i.test(r.txHash) || !["buy", "sell"].includes(r.side) || !["submitted", "confirmed", "failed", "unknown"].includes(r.status) || !amount(r.input) || r.input <= 0 || !amount(r.submittedAt)) return false;
  if (r.explorerUrl && !/^https:\/\//.test(r.explorerUrl)) return false;
  if (r.minReceived !== undefined && !amount(r.minReceived)) return false;
  if (r.status !== "confirmed") return !r.actual;
  if (!r.actual || ![r.actual.feeBaseHype,r.actual.serviceFeeHype,r.actual.buybackHype,r.actual.platformIncomeHype,r.actual.netReceived].every(amount) || r.actual.collectedAt !== null && !amount(r.actual.collectedAt)) return false;
  const a = r.actual, fee = externalFeeAllocation(a.feeBaseHype);
  if (r.side === "buy" && a.feeBaseHype > r.input && !close(a.feeBaseHype,r.input) || r.side === "sell" && !close(a.netReceived, a.feeBaseHype - a.serviceFeeHype)) return false;
  if (r.minReceived !== undefined && a.netReceived < r.minReceived && !close(a.netReceived, r.minReceived)) return false;
  return close(a.serviceFeeHype, fee.serviceFeeHype) && close(a.buybackHype, fee.buybackHype) && close(a.platformIncomeHype, fee.platformIncomeHype);
}
export function externalFeeTotals(snapshot: ExternalFeeSnapshot | null, from = 0) {
  if (!snapshot) return null;
  // One user execution, one fee. Multi-hop legs and repeat receipt queries are not new fees.
  const unique = [...new Map(snapshot.executions.map(record => [record.txHash.toLowerCase(), record])).values()];
  const confirmed = unique.filter(r => validExternalExecution(r) && r.status === "confirmed");
  const collected = confirmed.filter(r => r.actual!.collectedAt !== null && r.actual!.collectedAt! >= from);
  const sum = (key: "serviceFeeHype" | "buybackHype" | "platformIncomeHype") => sumAmounts(collected.map(r => r.actual![key]));
  const buybacks = snapshot.buybacks?.filter(record => record.at >= from);
  return { serviceFeeHype: sumAmounts(confirmed.filter(r => r.submittedAt >= from).map(r => r.actual!.serviceFeeHype)), buybackHype: sum("buybackHype"), platformIncomeHype: sum("platformIncomeHype"),
    spentHype: buybacks ? sumAmounts(buybacks.map(r => r.hypeSpent)) : null,
    bought: buybacks ? sumAmounts(buybacks.map(r => r.tokensBought)) : null,
    burned: buybacks ? sumAmounts(buybacks.map(r => r.tokensBurned)) : null,
    records: collected, updatedAt: snapshot.updatedAt };
}
export const addKnown = (...values: (number | null | undefined)[]) => values.every(amount) ? sumAmounts(values as number[]) : null;
