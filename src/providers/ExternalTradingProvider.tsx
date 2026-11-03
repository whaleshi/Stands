import {useQuery,useQueryClient} from '@tanstack/react-query';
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
  const client=useQueryClient();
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
    try { const snapshot = await client.fetchQuery({queryKey:['external-fees'],queryFn:()=>adapter.fees(),staleTime:0});
      if (!snapshot || !Number.isFinite(snapshot.updatedAt) || !Array.isArray(snapshot.executions) || !snapshot.executions.every(validExternalExecution) || snapshot.buybacks !== null && (!Array.isArray(snapshot.buybacks) || !snapshot.buybacks.every(r => [r.at,r.hypeSpent,r.tokensBought,r.tokensBurned].every(v => Number.isFinite(v) && v >= 0) && /^0x[\da-f]{64}$/i.test(r.txHash)))) throw new Error("Unverified fee snapshot");
      const native = snapshot.nativeFunding;
      if (native && (![native.protocolFeesHype,native.platformIncomeHype].every(value => Number.isFinite(value) && value >= 0) || !Array.isArray(native.collections) || !native.collections.every(row => ["self","invite","expired"].includes(row.source) && [row.hype,row.at].every(value => Number.isFinite(value) && value >= 0) && /^0x[\da-f]{64}$/i.test(row.txHash) && (!row.explorerUrl || /^https:\/\//.test(row.explorerUrl))))) throw new Error("Unverified native funding snapshot");
      setFees(snapshot);
    } catch { setFees(null); }
  }
  useQuery({queryKey:['external-fee-sync'],queryFn:async()=>{await refreshFees();return true;},enabled:!!adapter&&online});
  useQuery({queryKey:['external-trades',WALLET.toLowerCase()],enabled:!!adapter&&wallet&&online,queryFn:async()=>{
    const rows=await adapter!.trades(WALLET);
    if(!Array.isArray(rows)||!rows.every(validExternalExecution))throw new Error('Invalid trades');
    rows.forEach(save);if(!rows.length&&!latest.current){latest.current=[];setRecords([]);}
    for(const row of latest.current||[])if(['submitted','unknown'].includes(row.status)&&row.wallet.toLowerCase()===WALLET.toLowerCase()){
      const result=await client.fetchQuery({queryKey:['external-receipt',row.txHash],queryFn:()=>adapter!.receipt(row),staleTime:0});
      if(sameExecution(row,result))save(result);
    }
    return rows;
  }});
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
export function useExternalBalances(assetId:string){
 const {adapter}=useExternalTrading(),{wallet,online,address}=useProduct();
 const query=useQuery({queryKey:['external-balances',assetId,address.toLowerCase()],enabled:!!adapter&&wallet&&online,queryFn:async({signal})=>{const value=await adapter!.balances(assetId,address,signal);if(![value.hype,value.tokens].every(v=>Number.isFinite(v)&&v>=0))throw new Error('Invalid balances');return value;}});
 return wallet&&online?query.data??null:null;
}
export function useExternalQuote(request:ExternalQuoteRequest|null,enabled:boolean,refresh=0){
 const {adapter}=useExternalTrading();
 const key=JSON.stringify([request,refresh]);
 const [debounced,setDebounced]=useState('');
 useEffect(()=>{setDebounced('');const timer=setTimeout(()=>setDebounced(key),250);return()=>clearTimeout(timer);},[key]);
 const active=!!adapter&&!!request&&enabled&&adapter.supports(request.assetId,request.venueId);
 const query=useQuery({queryKey:['external-quote',key],enabled:active&&debounced===key,queryFn:async({signal})=>{const quote=await adapter!.quote(request!,signal);if(!validExternalQuote(quote,request!)||quote.expiresAt<=Date.now())throw new Error('Invalid quote');return quote;}});
 return {request:key,quote:active&&debounced===key?query.data??null:null,loading:active&&(debounced!==key||query.isPending),error:active&&query.isError};
}
