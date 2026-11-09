"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { isAddress, isAddressEqual, isHash, toHex, WaitForTransactionReceiptTimeoutError, type Address, type TransactionReceipt } from "viem";
import { CHAIN_ID, MarketError, seconds, type MarketState } from "@/lib/market";
import { marketError as marketErrorLabel, parseLocale, type Locale, type Translate } from "@/lib/locale";
import { emptyMarket, fetchSnapshot, type LiveAccount, type MarketSnapshot } from "@/lib/live-market";
import type { ChainTransaction } from "@/lib/contracts";
import { closeWalletConnect, elysium, elysiumAccounts, elysiumWalletParams, pairWalletConnect, walletConnectClient, walletConnectEnabled } from "@/lib/wallet";

type Ethereum = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: () => void) => void;
  removeListener?: (event: string, listener: () => void) => void;
};

type Session =
  | { mode: "guest" }
  | { mode: "wallet"; address: Address; chain: number; topic?: string };
type Notice = { id: number; text: string; error?: boolean };
type Context = {
  locale: Locale;
  t: Translate;
  setLocale: (locale: Locale) => void;
  state: MarketState;
  market?: MarketSnapshot;
  marketError: boolean;
  walletData?: LiveAccount;
  walletDataError: boolean;
  now: number;
  session: Session;
  account: string;
  walletOpen: boolean;
  setWalletOpen: (open: boolean) => void;
  connectWallet: () => Promise<void>;
  connectRemoteWallet: () => Promise<void>;
  cancelPairing: () => void;
  pairingUri?: string;
  switchChain: () => Promise<void>;
  disconnect: () => void;
  pendingWallet: boolean;
  walletMessage: string;
  notify: (text: string, error?: boolean) => void;
  dismiss: () => void;
  notice?: Notice;
  describe: (error: unknown) => string;
  send: (transaction: ChainTransaction, expectedAccount: Address) => Promise<TransactionReceipt>;
  refreshData: () => void;
};

const AppContext = createContext<Context | null>(null);
const WALLET_SESSION = "echotill.walletconnect.topic";
// The release starts in English, even if this browser used Chinese on the prelaunch site.
const LANGUAGE = "echotill.locale.release";
const guest: Session = { mode: "guest" };
const initialMarket = emptyMarket();

function provider() {
  return (window as Window & { ethereum?: Ethereum }).ethereum;
}

function readStorage(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* Private browsing can disable storage. */ }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [locale, setLanguage] = useState<Locale>("en");
  const [market, setMarket] = useState<MarketSnapshot>();
  const [marketError, setMarketError] = useState(false);
  const [walletData, setWalletData] = useState<LiveAccount>();
  const [walletDataError, setWalletDataError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(0);
  const [session, setSession] = useState<Session>(guest);
  const sessionRef = useRef<Session>(guest);
  const [walletOpen, setWalletVisible] = useState(false);
  const [walletError, setWalletError] = useState<"missing" | "denied" | "network" | "pairing" | "unsupported" | "">("");
  const [pendingWallet, setPendingWallet] = useState(false);
  const [pairingUri, setPairingUri] = useState<string>();
  const pairing = useRef<AbortController>(null);
  const nativeBusy = useRef(false);
  const [notice, setNotice] = useState<Notice>();
  const noticeSequence = useRef(0);
  const walletGeneration = useRef(0);
  const t: Translate = useCallback((en, zh) => locale === "zh" ? zh : en, [locale]);

  const updateSession = useCallback((next: Session) => {
    sessionRef.current = next;
    setSession(next);
  }, []);

  const showWallet = useCallback((address: Address, chain: number, topic?: string) => {
    updateSession({ mode: "wallet", address, chain, topic });
  }, [updateSession]);

  useEffect(() => {
    setNow(seconds());
    const topic = readStorage(WALLET_SESSION);
    let active = true;
    if (topic && walletConnectEnabled) {
      const generation = walletGeneration.current;
      void walletConnectClient().then((client) => {
        if (!active || generation !== walletGeneration.current) return;
        const restored = client.session.keys.includes(topic) ? client.session.get(topic) : undefined;
        const address = restored && restored.expiry > seconds() ? elysiumAccounts(restored)[0] : undefined;
        if (address) showWallet(address, CHAIN_ID, topic);
        else writeStorage(WALLET_SESSION, null);
      }).catch(() => undefined);
    }
    const readLinkedLocale = () => window.location.pathname === "/"
      ? parseLocale(new URLSearchParams(window.location.search).get("lang"))
      : undefined;
    const preferredLocale = readLinkedLocale() ?? parseLocale(readStorage(LANGUAGE));
    if (preferredLocale) setLanguage(preferredLocale);
    const timer = window.setInterval(() => setNow(seconds()), 5_000);
    const storage = (event: StorageEvent) => {
      if (event.key === LANGUAGE && !readLinkedLocale()) setLanguage(parseLocale(event.newValue) ?? "en");
    };
    window.addEventListener("storage", storage);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("storage", storage); };
  }, [showWallet]);

  const refreshData = useCallback(() => setRevision((value) => value + 1), []);
  const walletAddress = session.mode === "wallet" && session.chain === CHAIN_ID ? session.address : undefined;

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const snapshot = await fetchSnapshot<MarketSnapshot>("/api/market", controller.signal);
        if (!controller.signal.aborted) { setMarket(snapshot); setMarketError(false); }
      } catch { if (!controller.signal.aborted) setMarketError(true); }
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 5000);
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [revision]);

  useEffect(() => {
    setWalletDataError(false);
    if (!walletAddress) { setWalletData(undefined); return; }
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const data = await fetchSnapshot<LiveAccount>("/api/account?address=" + walletAddress, controller.signal);
        if (!controller.signal.aborted) { setWalletData(data); setWalletDataError(false); }
      } catch { if (!controller.signal.aborted) setWalletDataError(true); }
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 7000);
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [walletAddress, revision]);

  useEffect(() => { document.documentElement.lang = locale === "zh" ? "zh-CN" : "en"; }, [locale]);

  const setLocale = (next: Locale) => {
    writeStorage(LANGUAGE, next);
    setLanguage(next);
  };

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(undefined), 6500);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const notify = (text: string, error?: boolean) => setNotice({ id: ++noticeSequence.current, text, error });

  const describe = (error: unknown) => {
    if (error instanceof MarketError) return marketErrorLabel(error.code, t);
    if (error instanceof WaitForTransactionReceiptTimeoutError) return marketErrorLabel("unconfirmed", t);
    if ((error as { code?: number } | null)?.code === 4001) return t("Transaction declined.", "已拒绝交易。");
    return t("The transaction could not be completed. Check your wallet and try again.", "交易未能完成，请检查钱包后重试。");
  };

  const send: Context["send"] = async (transaction, expectedAccount) => {
    const active = sessionRef.current;
    if (active.mode !== "wallet" || active.chain !== CHAIN_ID || active.address !== expectedAccount.toLowerCase()) throw new MarketError("changed");
    const { to, data, value = 0n } = transaction;
    await elysium.estimateGas({ account: active.address, to, data, value });
    const request = { from: active.address, to, data, value: toHex(value) };
    let hash: unknown;
    if (active.topic) {
      const client = await walletConnectClient();
      if (sessionRef.current !== active || !client.session.keys.includes(active.topic)
          || !elysiumAccounts(client.session.get(active.topic)).includes(active.address)) throw new MarketError("changed");
      hash = await client.request({ topic: active.topic, chainId: `eip155:${CHAIN_ID}`, request: { method: "eth_sendTransaction", params: [request] } });
    } else {
      const ethereum = provider();
      if (!ethereum) throw new MarketError("changed");
      const [accounts, chain] = await Promise.all([
        ethereum.request({ method: "eth_accounts" }), ethereum.request({ method: "eth_chainId" }),
      ]);
      if (sessionRef.current !== active || Number(chain) !== CHAIN_ID || !Array.isArray(accounts)
          || String(accounts[0]).toLowerCase() !== active.address) throw new MarketError("changed");
      hash = await ethereum.request({ method: "eth_sendTransaction", params: [request] });
    }
    if (typeof hash !== "string" || !isHash(hash)) throw new Error("Wallet did not return a transaction hash");
    const receipt = await elysium.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 90_000 });
    refreshData();
    const mined = await elysium.getTransaction({ blockHash: receipt.blockHash, index: receipt.transactionIndex })
      .catch(() => { throw new MarketError("unconfirmed"); });
    if (mined.hash !== receipt.transactionHash || !isAddressEqual(mined.from, active.address)
        || !mined.to || !isAddressEqual(mined.to, to) || mined.input.toLowerCase() !== data.toLowerCase()
        || mined.value !== value) throw new MarketError("replaced");
    if (receipt.status !== "success") throw new Error("Transaction reverted");
    return receipt;
  };

  const cancelPairing = () => {
    pairing.current?.abort();
    pairing.current = null;
    setPairingUri(undefined);
  };

  const setWalletOpen = (open: boolean) => {
    if (!open) cancelPairing();
    setWalletVisible(open);
  };

  const leaveWallet = () => {
    ++walletGeneration.current;
    cancelPairing();
    nativeBusy.current = false;
    setPendingWallet(false);
    setWalletError("");
    const current = sessionRef.current;
    if (current.mode === "wallet" && current.topic) void closeWalletConnect(current.topic).catch(() => undefined);
    writeStorage(WALLET_SESSION, null);
  };

  const readWallet = useCallback(async (ethereum: Ethereum, accounts: unknown, generation: number) => {
    const first = Array.isArray(accounts) ? accounts[0] : undefined;
    if (typeof first !== "string" || !isAddress(first, { strict: false })) {
      if (generation === walletGeneration.current) updateSession(guest);
      return;
    }
    const address = first.toLowerCase() as Address;
    const chain = Number(await ethereum.request({ method: "eth_chainId" }));
    if (generation === walletGeneration.current) showWallet(address, chain);
  }, [showWallet, updateSession]);

  const connectWallet = async () => {
    if (nativeBusy.current || pairing.current) return;
    const ethereum = provider();
    if (!ethereum) { setWalletError("missing"); return; }
    const generation = ++walletGeneration.current;
    nativeBusy.current = true;
    setPendingWallet(true);
    setWalletError("");
    try {
      const accounts = await ethereum.request({ method: "eth_requestAccounts" });
      await readWallet(ethereum, accounts, generation);
      if (generation === walletGeneration.current && sessionRef.current.mode === "wallet") {
        writeStorage(WALLET_SESSION, null);
      }
    } catch {
      if (generation === walletGeneration.current) setWalletError("denied");
    } finally {
      if (generation === walletGeneration.current) { nativeBusy.current = false; setPendingWallet(false); }
    }
  };

  const connectRemoteWallet = async () => {
    if (nativeBusy.current || pairing.current) return;
    const attempt = new AbortController();
    pairing.current = attempt;
    ++walletGeneration.current;
    setPairingUri("");
    setWalletError("");
    try {
      const approved = await pairWalletConnect(attempt.signal, setPairingUri);
      if (pairing.current !== attempt) { void closeWalletConnect(approved.topic).catch(() => undefined); return; }
      const address = elysiumAccounts(approved)[0];
      if (!address) {
        setWalletError("unsupported");
        void closeWalletConnect(approved.topic).catch(() => undefined);
        return;
      }
      writeStorage(WALLET_SESSION, approved.topic);
      showWallet(address, CHAIN_ID, approved.topic);
    } catch {
      if (pairing.current === attempt) setWalletError("pairing");
    } finally {
      if (pairing.current === attempt) { pairing.current = null; setPairingUri(undefined); }
    }
  };

  const switchChain = async () => {
    if (nativeBusy.current) return;
    const ethereum = provider();
    if (!ethereum) { setWalletError("missing"); return; }
    const generation = ++walletGeneration.current;
    const { chainId } = elysiumWalletParams;
    nativeBusy.current = true;
    setPendingWallet(true);
    setWalletError("");
    try {
      try {
        await ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
      } catch (error) {
        if ((error as { code?: number }).code !== 4902) throw error;
        await ethereum.request({ method: "wallet_addEthereumChain", params: [elysiumWalletParams] });
        if (Number(await ethereum.request({ method: "eth_chainId" })) !== CHAIN_ID) {
          await ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
        }
      }
      await readWallet(ethereum, await ethereum.request({ method: "eth_accounts" }), generation);
    } catch {
      if (generation === walletGeneration.current) setWalletError("network");
    } finally {
      if (generation === walletGeneration.current) { nativeBusy.current = false; setPendingWallet(false); }
    }
  };

  const topic = session.mode === "wallet" ? session.topic : undefined;
  useEffect(() => {
    if (session.mode !== "wallet" || topic) return;
    const ethereum = provider();
    if (!ethereum) return;
    const sync = async () => {
      if (nativeBusy.current || sessionRef.current.mode !== "wallet") return;
      const generation = ++walletGeneration.current;
      try {
        await readWallet(ethereum, await ethereum.request({ method: "eth_accounts" }), generation);
      } catch { /* Reconnection is available in the wallet dialog. */ }
    };
    ethereum.on?.("chainChanged", sync);
    ethereum.on?.("accountsChanged", sync);
    const forget = () => {
      ++walletGeneration.current;
      nativeBusy.current = false;
      setPendingWallet(false);
      updateSession(guest);
    };
    ethereum.on?.("disconnect", forget);
    return () => {
      ethereum.removeListener?.("chainChanged", sync);
      ethereum.removeListener?.("accountsChanged", sync);
      ethereum.removeListener?.("disconnect", forget);
    };
  }, [readWallet, session.mode, topic, updateSession]);

  useEffect(() => {
    if (!topic) return;
    let active = true;
    let removeListeners: (() => void) | undefined;
    void walletConnectClient().then((client) => {
      if (!active) return;
      const currentSession = (eventTopic: string) => {
        const current = sessionRef.current;
        return current.mode === "wallet" && current.topic === eventTopic && eventTopic === topic ? current : undefined;
      };
      const forget = ({ topic: eventTopic }: { topic: string }) => {
        if (!currentSession(eventTopic)) return;
        writeStorage(WALLET_SESSION, null);
        updateSession(guest);
      };
      const refresh = (eventTopic: string, preferred?: string[]) => {
        const current = currentSession(eventTopic);
        if (!current || !client.session.keys.includes(topic)) return;
        const accounts = elysiumAccounts(client.session.get(topic));
        const address = preferred ? accounts.find((account) => preferred.includes(account))
          : accounts.find((account) => account === current.address) ?? accounts[0];
        if (address) showWallet(address, CHAIN_ID, topic);
        else { forget({ topic }); void closeWalletConnect(topic).catch(() => undefined); }
      };
      const update = ({ topic: eventTopic }: { topic: string }) => refresh(eventTopic);
      const accountChange = ({ topic: eventTopic, params }: { topic: string; params: { chainId: string; event: { name: string; data: unknown } } }) => {
        if (params.chainId !== `eip155:${CHAIN_ID}` || params.event.name !== "accountsChanged" || !Array.isArray(params.event.data)) return;
        refresh(eventTopic, params.event.data.filter((item): item is string => typeof item === "string").map((item) => item.split(":").at(-1)!.toLowerCase()));
      };
      client.on("session_update", update);
      client.on("session_event", accountChange);
      client.on("session_delete", forget);
      client.on("session_expire", forget);
      removeListeners = () => {
        client.off("session_update", update);
        client.off("session_event", accountChange);
        client.off("session_delete", forget);
        client.off("session_expire", forget);
      };
    }).catch(() => undefined);
    return () => { active = false; removeListeners?.(); };
  }, [topic, showWallet, updateSession]);

  const disconnect = () => {
    leaveWallet();
    updateSession(guest);
    setWalletVisible(false);
  };

  const walletMessage = walletError === "missing"
    ? t("No browser wallet detected. Try WalletConnect or open Echotill in your wallet browser.", "未检测到浏览器钱包。请使用 WalletConnect，或在钱包内置浏览器打开 Echotill。")
    : walletError === "denied"
      ? t("The wallet connection was declined or could not be completed.", "钱包连接被拒绝或未能完成。")
      : walletError === "network"
        ? t("Could not switch networks. Select Elysium in your wallet.", "无法切换网络，请在钱包中选择 Elysium。")
        : walletError === "unsupported"
          ? t("Add Elysium in your wallet and reconnect with an Elysium account.", "请在钱包中添加 Elysium，并使用该网络的账户重新连接。")
          : walletError === "pairing"
            ? t("WalletConnect could not pair. Check your connection and try again.", "WalletConnect 连接未完成，请检查网络后重试。") : "";

  return (
    <AppContext.Provider value={{
      locale, t, setLocale, state: market?.state ?? initialMarket, now, session, account: walletAddress ?? "",
      market, marketError, walletData: walletData?.address === walletAddress ? walletData : undefined, walletDataError,
      walletOpen, setWalletOpen, connectWallet, connectRemoteWallet, cancelPairing, pairingUri, switchChain, disconnect, pendingWallet, walletMessage,
      notify, dismiss: () => setNotice(undefined), notice, describe, send, refreshData,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw new Error("Echotill requires AppProvider");
  return app;
}
