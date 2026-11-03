import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useProduct } from "../hooks/useProduct";
import { validExternalExecution, validExternalQuote, type ExternalExecution, type ExternalFeeSnapshot, type ExternalQuote, type ExternalQuoteRequest } from "../lib/external-fees";
export type ExternalTradingAdapter = {
  supports: (assetId: string, venueId: string) => boolean;
  quote: (request: ExternalQuoteRequest, signal: AbortSignal) => Promise<ExternalQuote>;
  balances: (assetId: string, wallet: string, signal?: AbortSignal) => Promise<{ hype: number; tokens: number }>;
  submit: (quote: ExternalQuote) => Promise<{ id: string; txHash: string; explorerUrl?: string }>;
  receipt: (record: ExternalExecution) => Promise<ExternalExecution>;
  trades: (wallet: string) => Promise<ExternalExecution[]>;
  fees: () => Promise<ExternalFeeSnapshot>;
};
const CACHE = "stands-external-receipts-v1";
function sameExecution(before: ExternalExecution, after: ExternalExecution) {
  return ["id","quoteId","assetId","wallet","side","input","venue","txHash","submittedAt","minReceived"].every(key => before[key as keyof ExternalExecution] === after[key as keyof ExternalExecution]);
}
function cachedRecords(): ExternalExecution[] | null {
  try { const data = JSON.parse(localStorage.getItem(CACHE) || "null"); return Array.isArray(data) && data.every(validExternalExecution) ? data : null; } catch { return null; }
}
const Context = createContext<{
  adapter: ExternalTradingAdapter | null; records: ExternalExecution[] | null; fees: ExternalFeeSnapshot | null;
  execute: (quote: ExternalQuote, onSubmitted: (record: ExternalExecution) => void) => Promise<ExternalExecution>;
  recover: (record: ExternalExecution) => Promise<void>;
}>(null!);
export function ExternalTradingProvider({ children, adapter = null }: { children: ReactNode; adapter?: ExternalTradingAdapter | null }) {
  const { wallet, online, address: WALLET } = useProduct();
  const [records, setRecords] = useState(cachedRecords), [fees, setFees] = useState<ExternalFeeSnapshot | null>(null);
  const latest = useRef(records), signing = useRef(new Set<string>());
  function save(record: ExternalExecution) {
    if (!validExternalExecution(record)) throw new Error("Unverified receipt");
    if (latest.current?.some(row => row.txHash.toLowerCase() === record.txHash.toLowerCase() && row.status === "confirmed" && (record.status !== "confirmed" || row.actual?.collectedAt != null && record.actual?.collectedAt == null))) return;
    const next = [record, ...(latest.current || []).filter(row => row.id !== record.id && row.txHash.toLowerCase() !== record.txHash.toLowerCase())].slice(0, 500);
    latest.current = next; setRecords(next);
    try { localStorage.setItem(CACHE, JSON.stringify(next)); } catch { /* Keep the in-memory receipt and its transaction link. */ }
  }
  async function refreshFees() {
    if (!adapter) return;
    try { const snapshot = await adapter.fees();
      if (!snapshot || !Number.isFinite(snapshot.updatedAt) || !Array.isArray(snapshot.executions) || !snapshot.executions.every(validExternalExecution) || snapshot.buybacks !== null && (!Array.isArray(snapshot.buybacks) || !snapshot.buybacks.every(r => [r.at,r.hypeSpent,r.tokensBought,r.tokensBurned].every(v => Number.isFinite(v) && v >= 0) && /^0x[\da-f]{64}$/i.test(r.txHash)))) throw new Error("Unverified fee snapshot");
      const native = snapshot.nativeFunding;
      if (native && (![native.protocolFeesHype,native.platformIncomeHype].every(value => Number.isFinite(value) && value >= 0) || !Array.isArray(native.collections) || !native.collections.every(row => ["self","invite","expired"].includes(row.source) && [row.hype,row.at].every(value => Number.isFinite(value) && value >= 0) && /^0x[\da-f]{64}$/i.test(row.txHash) && (!row.explorerUrl || /^https:\/\//.test(row.explorerUrl))))) throw new Error("Unverified native funding snapshot");
      setFees(snapshot);
    } catch { setFees(null); }
  }
  useEffect(() => { if (online) void refreshFees(); else setFees(null); }, [adapter, online]);
  useEffect(() => {
    if (!adapter || !wallet || !online) return;
    let active = true;
    void adapter.trades(WALLET).then(rows => { if (!active || !Array.isArray(rows) || !rows.every(validExternalExecution)) return; rows.forEach(save); if (!rows.length && !latest.current) { latest.current = []; setRecords([]); } }).catch(() => {});
    for (const row of latest.current || []) if (["submitted", "unknown"].includes(row.status) && row.wallet.toLowerCase() === WALLET.toLowerCase()) void adapter.receipt(row).then(result => { if (active && sameExecution(row,result)) save(result); }).catch(() => {});
    return () => { active = false; };
  }, [adapter, wallet, online, WALLET]);
  async function recover(record: ExternalExecution) {
    if (!adapter || !wallet || !online || record.wallet.toLowerCase() !== WALLET.toLowerCase()) return;
    const result = await adapter.receipt(record);
    if (!sameExecution(record,result)) throw new Error("Receipt mismatch");
    save(result); await refreshFees();
  }
  async function execute(quote: ExternalQuote, onSubmitted: (record: ExternalExecution) => void) {
    if (!adapter || !wallet || !online || !navigator.onLine || !validExternalQuote(quote) || quote.wallet.toLowerCase() !== WALLET.toLowerCase() || quote.expiresAt <= Date.now() || !adapter.supports(quote.assetId, quote.venueId)) throw new Error("quote-unavailable");
    if (signing.current.has(quote.id) || latest.current?.some(row => row.quoteId === quote.id || row.assetId === quote.assetId && row.wallet.toLowerCase() === quote.wallet.toLowerCase() && ["submitted", "unknown"].includes(row.status))) throw new Error("already-submitted");
    signing.current.add(quote.id);
    try {
      const balance = await adapter.balances(quote.assetId, WALLET);
      if (!Number.isFinite(balance.hype) || !Number.isFinite(balance.tokens) || balance.hype < (quote.side === "buy" ? quote.input : 0) + quote.gasHype || quote.side === "sell" && balance.tokens < quote.input || quote.expiresAt <= Date.now()) throw new Error("quote-unavailable");
      const sent = await adapter.submit(quote);
      const submitted: ExternalExecution = { ...sent, quoteId: quote.id, assetId: quote.assetId, wallet: quote.wallet, side: quote.side, input: quote.input, venue: quote.venue, minReceived: quote.minReceived, submittedAt: Date.now(), status: "submitted" };
      save(submitted); onSubmitted(submitted);
      try {
        const confirmed = await adapter.receipt(submitted);
        if (!sameExecution(submitted,confirmed)) throw new Error("Receipt mismatch");
        save(confirmed); await refreshFees(); return confirmed;
      } catch { const unknown: ExternalExecution = { ...submitted, status: "unknown" }; save(unknown); return unknown; }
    } finally { signing.current.delete(quote.id); }
  }
  return <Context.Provider value={{ adapter, records: wallet ? records?.filter(row => row.wallet.toLowerCase() === WALLET.toLowerCase()) ?? null : null, fees: online ? fees : null, execute, recover }}>{children}</Context.Provider>;
}
export const useExternalTrading = () => useContext(Context);
export function useExternalBalances(assetId: string) {
  const { adapter } = useExternalTrading(), { wallet, online, address: WALLET } = useProduct();
  const [balance, setBalance] = useState<{ hype: number; tokens: number } | null>(null);
  useEffect(() => {
    setBalance(null);
    if (!adapter || !wallet || !online) return;
    const controller = new AbortController();
    void adapter.balances(assetId, WALLET, controller.signal).then(value => { if (!controller.signal.aborted && [value.hype,value.tokens].every(v => Number.isFinite(v) && v >= 0)) setBalance(value); }).catch(() => {});
    return () => controller.abort();
  }, [adapter, assetId, wallet, online, WALLET]);
  return balance;
}
export function useExternalQuote(request: ExternalQuoteRequest | null, enabled: boolean, refresh = 0) {
  const { adapter } = useExternalTrading();
  const [state, setState] = useState<{ request: string; quote: ExternalQuote | null; loading: boolean; error: boolean }>({ request: "", quote: null, loading: false, error: false });
  const key = JSON.stringify([request, refresh]);
  useEffect(() => {
    if (!adapter || !request || !enabled || !adapter.supports(request.assetId, request.venueId)) { setState({ request: key, quote: null, loading: false, error: false }); return; }
    const controller = new AbortController();
    setState({ request: key, quote: null, loading: true, error: false });
    const timer = setTimeout(() => { void adapter.quote(request, controller.signal).then(quote => {
      if (controller.signal.aborted) return;
      if (!validExternalQuote(quote, request) || quote.expiresAt <= Date.now()) throw new Error("Invalid quote");
      setState({ request: key, quote, loading: false, error: false });
    }).catch(() => { if (!controller.signal.aborted) setState({ request: key, quote: null, loading: false, error: true }); }); }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, adapter, enabled]);
  return state.request === key ? state : { request: key, quote: null, loading: !!request && enabled, error: false };
}
