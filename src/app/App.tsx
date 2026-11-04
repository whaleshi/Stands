import { readRoute, routePath, type Page } from "./routes";
import { runtime } from "../config/runtime";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { Coins, Compass, Moon, Sun, UserRound, Wallet, Info, ArrowLeftRight } from "lucide-react";
import { useI18n } from "../hooks/useI18n";
import { useProduct } from "../hooks/useProduct";
import { ProductError, type Token } from "../lib/domain";
import { MorphIcon } from "../components/ui/icons";
import { XMark } from "../components/ui/XMark";
import type { ActionSheet } from "../types/actions";
import Discover from "../components/discover/Discover";
import Create from "../components/create/Create";
import Detail from "../components/token/Detail";
import Profile from "../components/profile/Profile";
import Platform from "../components/platform/Platform";
import Dialogs from "../components/dialogs/Dialogs";
import Bridge from "../components/bridge/Bridge";
import BrandState from "../components/ui/BrandState";
import { externalAssets, type MarketAsset } from "../lib/market-catalog";
import "../styles/markets.css";

const Markets = lazy(() => import("../components/markets/Markets"));
const ExternalDetail = lazy(() => import("../components/markets/ExternalDetail"));
const RulesPage = lazy(() => import("../components/rules/RulesPage"));

function route() {
  return readRoute(location.pathname);
}
function getTheme(): "light" | "dark" {
  try { return JSON.parse(localStorage.getItem("stands-theme") || '"light"') === "dark" ? "dark" : "light"; } catch { return "light"; }
}
export default function App() {
  const { t, n, language, setLanguage, error } = useI18n(), { store, wallet, online, storageError, update, live, balanceReady, walletError, connect, serviceError } = useProduct();
  const [theme, setTheme] = useState(getTheme), [current, setCurrent] = useState(route), [sheet, setSheet] = useState<ActionSheet | null>(null), [toast, setToast] = useState("");
  useEffect(()=>{window.dispatchEvent(new Event("stands:navigate"));},[current.page,current.id]);
  const [profileKey, setProfileKey] = useState(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), visited = useRef("");
  const token = store.tokens.find(p => p.address.toLowerCase() === current.id), externalAsset = !live ? externalAssets.find(asset => asset.address.toLowerCase() === current.id) : undefined;
  const detailFrom = new URLSearchParams(location.search).get("from");
  const activePage = current.page === "detail" ? detailFrom === "assets" ? "profile" : externalAsset || detailFrom === "markets" ? "markets" : "discover" : current.page;
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem("stands-theme", JSON.stringify(theme)); } catch {} }, [theme]);
  useEffect(() => { const pop = () => { setCurrent(route()); setSheet(null); }; window.addEventListener("popstate", pop); return () => { window.removeEventListener("popstate", pop); if (toastTimer.current) clearTimeout(toastTimer.current); }; }, []);
  useEffect(() => {
    if (current.page !== "detail" || !current.id || !token || visited.current === current.id || !online || storageError) return;
    visited.current = current.id;
    try {
      update(s => {
        const previous = s.events.find(e => e.name === "view" && e.tokenId === token.id);
        const at = Date.now(), source = new URLSearchParams(location.search).get("ref") || undefined;
        const events = [...s.events, { id: crypto.randomUUID(), name: "view" as const, tokenId: token.id, source, at }];
        if (previous && at - previous.at >= 86400000 && at - previous.at <= 7 * 86400000) events.push({ id: crypto.randomUUID(), name: "revisit" as "view", tokenId: token.id, source, at });
        return { ...s, events: events.slice(-500) };
      });
    } catch {}
  }, [current.id, current.page, token?.id, online, storageError]);
  function notify(value: string) { setToast(value); if (toastTimer.current) clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(""), 2800); }
  useEffect(() => {
    const params = new URLSearchParams(location.search), result = params.get("xResult");
    if (!live || !result) return;
    params.delete("xResult");
    history.replaceState(history.state, "", location.pathname + (params.size ? "?" + params : ""));
    notify(result === "linked" ? t("X 账号已绑定", "X account linked") : error(result));
  }, []);
  function openSheet(next: ActionSheet) {
    if (live && !wallet && next.type === "wallet") { connect(); return; }
    if (next.type === "rules") { goRules(); return; }
    if (next.type === "account" && !wallet) {
      notify(t("请先连接钱包", "Please connect your wallet first."));
      return;
    }
    setSheet(next);
  }
  function go(page: Page, selected?: Pick<Token,"address"|"onchain">&{platformToken?:boolean}) {
    if(page==="detail"&&(selected?.onchain?.platformToken||selected?.platformToken)){page="platform";selected=undefined;}
    const params = new URLSearchParams();
    if (page === "detail" && selected && current.id === selected.address.toLowerCase()) {
      const ref = new URLSearchParams(location.search).get("ref");
      if (ref) params.set("ref", ref);
    }
    const next = routePath(page, selected?.address.toLowerCase(), params);
    if (next !== location.pathname + location.search) history.pushState({}, "", next);
    setCurrent({ page, id: selected?.address.toLowerCase() || null }); setSheet(null); window.scrollTo({ top: 0, behavior: "instant" });
  }
  function goRules() {
    if (current.page === "rules") { window.scrollTo({ top: 0, behavior: "instant" }); return; }
    history.pushState({ rulesReturn: location.pathname + location.search }, "", "/rules");
    setCurrent({ page: "rules", id: null }); setSheet(null); window.scrollTo({ top: 0, behavior: "instant" });
  }
  function returnFromRules() {
    const previous = history.state?.rulesReturn;
    if (typeof previous === "string" && previous.startsWith("/") && !previous.startsWith("//") && history.length > 1) history.back();
    else go("discover");
  }
  function goMarketAsset(asset: MarketAsset, sell = false) {
    if(asset.platformToken){go("platform");return;}
    const from = current.page === "profile" ? "assets" : "markets";
    const params = new URLSearchParams({ from });
    if (sell) {
      if (asset.tokenId) { try { const saved = JSON.parse(sessionStorage.getItem("stands-trade-draft:" + asset.tokenId) || "{}"); sessionStorage.setItem("stands-trade-draft:" + asset.tokenId, JSON.stringify({ ...saved, side: "sell", amount: "", slippage: saved.slippage || "1" })); } catch {} }
      else { params.set("side", "sell"); try { const key = "stands-external-trade:" + asset.id, saved = JSON.parse(sessionStorage.getItem(key) || "{}"); sessionStorage.setItem(key, JSON.stringify({ ...saved, side: "sell", amount: "", slippage: saved.slippage || "1", route: saved.route || "auto" })); } catch {} }
    }
    history.pushState({}, "", routePath("detail", asset.address, params));
    setCurrent({ page: "detail", id: asset.address.toLowerCase() }); setSheet(null); window.scrollTo({ top: 0, behavior: "instant" });
  }
  function goAssets() {
    setProfileKey(value => value + 1);
    history.pushState({}, "", "/profile?tab=assets"); setCurrent({ page: "profile", id: null }); setSheet(null); window.scrollTo({ top: 0, behavior: "instant" });
  }
  function goBridge(origin: "create" | "platform" | "wallet" | "assets" | Token | MarketAsset, direction: "deposit" | "withdraw" = "deposit") {
    const kind = typeof origin === "string" ? origin : "tokenId" in origin || origin.id.startsWith("elysium:") ? "external" : "trade";
    const params = new URLSearchParams({ from: kind, direction });
    if (typeof origin !== "string") params.set(kind === "external" ? "returnAsset" : "returnToken", origin.address.toLowerCase());
    params.set("returnTo", origin === "wallet" ? "/profile?tab=assets" : location.pathname + location.search);
    history.pushState({}, "", routePath("bridge", null, params));
    setCurrent({ page: "bridge", id: null }); setSheet(null); window.scrollTo({ top: 0, behavior: "instant" });
  }
  const bridgeParams = new URLSearchParams(location.search), bridgeToken = bridgeParams.get("from") === "trade" ? store.tokens.find(p => p.address.toLowerCase() === bridgeParams.get("returnToken")) : undefined;
  const bridgeAsset = externalAssets.find(asset => asset.address.toLowerCase() === bridgeParams.get("returnAsset"));
  const bridgeReturnLabel = bridgeParams.get("from") === "create" ? t("返回创建", "Back to create") : bridgeParams.get("from") === "platform" ? t("返回平台币", "Back to platform token") : bridgeToken || bridgeAsset ? t("返回买卖", "Back to trade") : bridgeParams.has("from") ? t("返回资产", "Back to assets") : undefined;
  function returnFromBridge() {
    const to = bridgeParams.get("returnTo");
    if (to?.startsWith("/") && !to.startsWith("//") && !to.startsWith("/bridge")) { history.pushState({}, "", to); setCurrent(route()); setSheet(null); window.scrollTo({ top: 0, behavior: "instant" }); return; }
    if (bridgeParams.get("from") === "create") go("create"); else if (bridgeParams.get("from") === "platform") go("platform"); else if (bridgeToken) go("detail", bridgeToken); else goAssets();
  }
  const nav = [
    { id: "discover" as Page, label: t("发现", "Discover"), icon: Compass },
    { id: "markets" as Page, label: t("行情", "Markets"), icon: ArrowLeftRight },
    { id: "create" as Page, label: t("创建", "Create"), icon: null },
    { id: "platform" as Page, label: t("平台币", "Platform token"), icon: Coins },
    { id: "profile" as Page, label: t("个人中心", "Profile"), icon: UserRound },
  ];
  return <MotionConfig reducedMotion="user"><div className="app-shell" data-page={current.page}>
    <a href="#main-content" className="skip-link">{t("跳到内容", "Skip to content")}</a>
    <aside className="rail"><button className="rail-logo" aria-label={t("Stands 首页", "Stands home")} onClick={() => go("discover")}><img src="/assets/logo.png" alt="Stands"/></button>
      <nav aria-label={t("主导航", "Main navigation")}>{nav.map(item => <button key={item.id} title={item.label} aria-label={item.label} aria-current={activePage === item.id ? "page" : undefined} className={activePage === item.id ? "nav-active" : ""} onClick={() => go(item.id)}>{item.icon ? <item.icon size={23}/> : <MorphIcon shape="plus" size={25}/>}<span>{item.label}</span></button>)}</nav>
      <button className="rail-about" aria-current={current.page === "rules" ? "page" : undefined} aria-label={t("玩法规则", "How it works")} title={t("玩法规则", "How it works")} onClick={() => openSheet({ type: "rules" })}><Info size={21}/></button>
    </aside>
    <div className="main-shell"><header className="topbar"><button className="wordmark" onClick={() => go("discover")} aria-label={t("Stands 首页", "Stands home")}><img src="/assets/logo.png" alt=""/>stands<span>.social</span></button>
      <div className="top-actions"><span className={"network" + (online ? "" : " offline")}><i/>{runtime.chainName}</span><button className="language-toggle" aria-label={language === "zh" ? "Switch to English" : "切换为中文"} title={language === "zh" ? "English" : "中文"} onClick={() => setLanguage(language === "zh" ? "en" : "zh")}>{language === "zh" ? "EN" : "中"}</button>
        <button className="icon-button theme-toggle" aria-label={theme === "light" ? t("切换到暗色", "Switch to dark theme") : t("切换到亮色", "Switch to light theme")} onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon size={20}/> : <Sun size={20}/>}</button>
        <a className="icon-button x-link" href="https://x.com/standssocial" target="_blank" rel="noopener noreferrer" aria-label={t("Stands 官方 X", "Stands on X")}><XMark size={18}/></a>
        <button className={"wallet-button " + (wallet ? "connected" : "")} onClick={() => openSheet({ type: "wallet" })}><Wallet size={17}/><span>{wallet ? (online && !storageError && balanceReady ? n(store.balance) : "—") + " HYPE" : t("连接钱包", "Connect wallet")}</span></button></div>
    </header>
    <main id="main-content">
      {walletError && <div className="connection-state"><BrandState kind="error" compact horizontal title={t("钱包操作未完成", "Wallet action incomplete")} description={t("请检查已安装的钱包、连接授权与目标网络后重试。", "Check your installed wallet, connection approval and target network, then retry.")}/></div>}
      {!online && <div className="connection-state"><BrandState kind="offline" compact horizontal title={t("网络已断开", "You’re offline")} description={t("当前显示已保存数据，恢复连接后可继续操作。", "Showing saved data. Reconnect to continue.")}/></div>}
      {storageError && <div className="connection-state"><BrandState kind="error" compact horizontal title={t("账户数据未能同步", "Account data unavailable")} description={t("请检查浏览器存储后重新加载。", "Check browser storage and reload.")} actionLabel={t("重新加载", "Reload")} onAction={() => location.reload()}/></div>}
      {current.page === "discover" && <Discover onToken={p => go("detail", p)} onCreate={() => go("create")} onRules={() => openSheet({ type: "rules" })}/>}
      {current.page === "rules" && <Suspense fallback={<BrandState kind="loading" title={t("正在加载规则", "Loading rules")}/>}><RulesPage theme={theme} onBack={returnFromRules}/></Suspense>}
      {current.page === "markets" && <Suspense fallback={<BrandState kind="loading" title={t("正在加载行情", "Loading markets")}/>}><Markets onAsset={goMarketAsset} notify={notify}/></Suspense>}
      {current.page === "bridge" && <Bridge open={openSheet} returnLabel={bridgeReturnLabel} onReturn={returnFromBridge} initialDirection={bridgeParams.get("direction") === "withdraw" ? "withdraw" : bridgeParams.get("direction") === "deposit" ? "deposit" : undefined}/>}
      {current.page === "create" && <Create open={openSheet} onBridge={() => goBridge("create")}/>}
      {current.page === "detail" && (token ? <Detail key={token.id} token={token} open={openSheet} onBack={() => detailFrom === "markets" ? go("markets") : detailFrom === "assets" ? goAssets() : go("discover")} backLabel={detailFrom === "markets" ? t("行情", "Markets") : detailFrom === "assets" ? t("我的资产", "My assets") : undefined} onBridge={() => goBridge(token)} theme={theme} notify={notify}/> : externalAsset ? <Suspense fallback={<BrandState kind="loading" title={t("正在加载行情", "Loading markets")}/>}><ExternalDetail key={externalAsset.id} asset={externalAsset} theme={theme} open={openSheet} notify={notify} backLabel={detailFrom === "assets" ? t("我的资产", "My assets") : t("行情", "Markets")} onBack={() => detailFrom === "assets" ? goAssets() : go("markets")} onBridge={() => goBridge(externalAsset)}/></Suspense> : serviceError === "loading" ? <BrandState kind="loading" title={t("正在加载", "Loading")}/> : <BrandState kind="error" title={t("未找到代币", "Token not found")} description={t("请检查链接，或返回发现页面。", "Check the link or return to Discover.")} actionLabel={t("返回发现", "Back to Discover")} onAction={() => go("discover")}/>)}
      {current.page === "profile" && <Profile key={profileKey} open={openSheet} onToken={p => go("detail", p)} onAsset={goMarketAsset} onBridge={direction => goBridge("assets", direction)}/>}
      {current.page === "platform" && <Platform open={openSheet} theme={theme} onBridge={() => goBridge("platform")}/>}
    </main>
    <footer className="site-footer"><span><b>stands</b> · Stand for something.</span><button onClick={() => openSheet({ type: "rules" })}>{t("玩法规则", "How it works")} <Info size={12}/></button></footer>
    </div>
    <AnimatePresence mode="wait">{sheet && <Dialogs key={sheet.type + ("tokenId" in sheet ? sheet.tokenId : "")} sheet={sheet} close={() => setSheet(null)} open={openSheet} onCreated={p => go("detail", p)} onWalletTool={tool => tool === "assets" ? goAssets() : goBridge("wallet", tool)}/>}</AnimatePresence>
    <AnimatePresence>{toast && <motion.div className="toast" role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>{toast}</motion.div>}</AnimatePresence>
  </div></MotionConfig>;
}
