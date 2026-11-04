import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { readStore, STORAGE_KEY, validStore } from "../lib/demo-data";
import { ProductError, settle, WALLET, type Store } from "../lib/domain";
import { ProductContext as Context } from '../stores/product-context';
import { runtime } from '../config/runtime';
import BrandState from '../components/ui/BrandState';
import {useI18n} from '../hooks/useI18n';
const LiveProviders = lazy(() => import('./LiveProviders'));
export function ProductProvider({ children }: { children: ReactNode }) {
  const {t}=useI18n();
  return runtime.mode === 'live' ? <Suspense fallback={<div className="app-startup-loading"><BrandState kind="loading" title={t('正在加载','Loading')}/></div>}><LiveProviders>{children}</LiveProviders></Suspense> : <DemoProductProvider>{children}</DemoProductProvider>;
}
function DemoProductProvider({ children }: { children: ReactNode }) {
  const [loaded] = useState(readStore);
  const [store, setStore] = useState(() => settle(loaded.store));
  const current = useRef(store);
  const [storageError, setStorageError] = useState(loaded.error);
  const broken = useRef(loaded.error);
  const [wallet, setWallet] = useState(() => {
    try { return sessionStorage.getItem("stands-wallet-connected") === "1"; } catch { return false; }
  });
  const [online, setOnline] = useState(navigator.onLine);
  const [now, setNow] = useState(Date.now);
  function persist(change: (s: Store) => Store, internal = false) {
    if (!internal && !navigator.onLine) throw new ProductError("offline");
    if (broken.current) throw new ProductError("storage");
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved: unknown = JSON.parse(raw);
        if (!validStore(saved)) throw new ProductError("storage");
        if (saved.revision !== current.current.revision) {
          current.current = settle(saved); setStore(current.current);
          throw new ProductError("conflict");
        }
      }
      const next = { ...settle(change(settle(current.current))), revision: current.current.revision + 1 };
      if (!validStore(next)) throw new ProductError("storage");
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      current.current = next; setStore(next); setStorageError(false);
      return next;
    } catch (reason) {
      if (reason instanceof ProductError) throw reason;
      setStorageError(true);
      throw new ProductError("storage");
    }
  }
  useEffect(() => {
    if (!loaded.error) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(current.current)); } catch { setStorageError(true); }
    }
    const interval = setInterval(() => setNow(Date.now()), 1000);
    const connection = () => setOnline(navigator.onLine);
    const sync = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const next: unknown = JSON.parse(e.newValue);
        if (validStore(next) && next.revision > current.current.revision) { current.current = settle(next); setStore(current.current); }
      } catch { setStorageError(true); }
    };
    window.addEventListener("online", connection); window.addEventListener("offline", connection); window.addEventListener("storage", sync);
    return () => { clearInterval(interval); window.removeEventListener("online", connection); window.removeEventListener("offline", connection); window.removeEventListener("storage", sync); };
  }, [loaded.error]);
  useEffect(() => {
    if (broken.current) return;
    const next = settle(current.current, now);
    if (next !== current.current) { try { persist(() => next, true); } catch {} }
  }, [now]);
  function connect() {
    if (!navigator.onLine) throw new ProductError("offline");
    setWallet(true);
    try { sessionStorage.setItem("stands-wallet-connected", "1"); } catch {}
  }
  function disconnect() { setWallet(false); try { sessionStorage.removeItem("stands-wallet-connected"); } catch {} }
  return <Context.Provider value={{ store, wallet, address: WALLET, live: false, balanceReady: true, authenticated: wallet, authBusy: false, authError: "", xConfigured: true, login: async () => {}, linkX: async () => {}, unlinkX: async () => {}, walletError: false, serviceError: "", indexerBlock: null, wrongChain: false, connect, disconnect, online, now, storageError, update: change => persist(change) }}>{children}</Context.Provider>;
}
