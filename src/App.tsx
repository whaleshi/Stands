import { runtime } from "./integrations/config";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { Coins, Compass, Moon, Sun, UserRound, Wallet, Info, ArrowLeftRight } from "lucide-react";
import { useI18n } from "./i18n";
import { useProduct } from "./product";
import { ProductError, type Token } from "./domain";
import { MorphIcon } from "./icons";
import { XMark } from "./ui";
import type { ActionSheet } from "./actions";
import Discover from "./Discover";
import Create from "./Create";
import Detail from "./Detail";
import Profile from "./Profile";
import Platform from "./Platform";
import Dialogs from "./Dialogs";
import Bridge from "./Bridge";
import BrandState from "./BrandState";

const RulesPage = lazy(() => import("./RulesPage"));

type Page = "rules" | "discover" | "bridge" | "create" | "profile" | "platform" | "detail";
function route() {
  const params = new URLSearchParams(location.search), p = params.get("page");
  return { page: (params.has("token") ? "detail" : ["rules", "bridge", "create", "profile", "platform"].includes(p || "") ? p : "discover") as Page, id: params.get("token") };
}
function getTheme(): "light" | "dark" {
  try { return JSON.parse(localStorage.getItem("stands-theme") || '"light"') === "dark" ? "dark" : "light"; } catch { return "light"; }
}
export default function App() {
  const { t, n, language, setLanguage, error } = useI18n(), { store, wallet, online, storageError, update, live, balanceReady, serviceError, indexerBlock, walletError } = useProduct();
  const [theme, setTheme] = useState(getTheme), [current, setCurrent] = useState(route), [sheet, setSheet] = useState<ActionSheet | null>(null), [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), visited = useRef("");
  const token = store.tokens.find(p => p.id === current.id);
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem("stands-theme", JSON.stringify(theme)); } catch {} }, [theme]);
  useEffect(() => { const pop = () => { setCurrent(route()); setSheet(null); }; window.addEventListener("popstate", pop); return () => { window.removeEventListener("popstate", pop); if (toastTimer.current) clearTimeout(toastTimer.current); }; }, []);
  useEffect(() => {
    if (live || current.page !== "detail" || !current.id || !token || visited.current === current.id || !online || storageError) return;
    visited.current = current.id;
    try {
      update(s => {
        const previous = s.events.find(e => e.name === "view" && e.tokenId === current.id);
        const at = Date.now(), source = new URLSearchParams(location.search).get("ref") || undefined;
        const events = [...s.events, { id: crypto.randomUUID(), name: "view" as const, tokenId: current.id!, source, at }];
        if (previous && at - previous.at >= 86400000 && at - previous.at <= 7 * 86400000) events.push({ id: crypto.randomUUID(), name: "revisit" as "view", tokenId: current.id!, source, at });
        return { ...s, events: events.slice(-500) };
      });
    } catch {}
  }, [current.id, current.page, online, storageError]);
  function notify(value: string) { setToast(value); if (toastTimer.current) clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(""), 2800); }
  function openSheet(next: ActionSheet) {
    if (next.type === "rules") { goRules(); return; }
    if (next.type === "account" && !wallet) {
      notify(t("请先链接钱包", "Please connect your wallet first."));
      return;
    }
    setSheet(next);
  }
  function go(page: Page, selected?: Token) {
    const params = new URLSearchParams();
    if (page === "detail" && selected) {
      params.set("token", selected.id);
      const existing = new URLSearchParams(location.search);
      if (existing.get("token") === selected.id && existing.has("ref")) params.set("ref", existing.get("ref")!);
    } else if (page !== "discover") params.set("page", page);
    const next = "/" + (params.size ? "?" + params.toString() : "");
    if (next !== location.pathname + location.search) history.pushState({}, "", next);
    setCurrent({ page, id: selected?.id || null }); setSheet(null); window.scrollTo({ top: 0, behavior: "instant" });
  }
  function goRules() {
    if (current.page === "rules") { window.scrollTo({ top: 0, behavior: "instant" }); return; }
    history.pushState({ rulesReturn: location.pathname + location.search }, "", "/?page=rules");
    setCurrent({ page: "rules", id: null }); setSheet(null); window.scrollTo({ top: 0, behavior: "instant" });
  }
  function returnFromRules() {
    const previous = history.state?.rulesReturn;
    if (typeof previous === "string" && previous.startsWith("/") && !previous.startsWith("//") && history.length > 1) history.back();
    else go("discover");
  }
  function goBridge(origin: "create" | "platform" | Token) {
    const params = new URLSearchParams({ page: "bridge", from: typeof origin === "string" ? origin : "trade" });
    if (typeof origin !== "string") params.set("returnToken", origin.id);
    history.pushState({}, "", "/?" + params.toString());
    setCurrent({ page: "bridge", id: null }); setSheet(null); window.scrollTo({ top: 0, behavior: "instant" });
  }
  const bridgeParams = new URLSearchParams(location.search), bridgeToken = bridgeParams.get("from") === "trade" ? store.tokens.find(p => p.id === bridgeParams.get("returnToken")) : undefined;
  const bridgeReturnLabel = bridgeParams.get("from") === "create" ? t("返回创建", "Back to create") : bridgeParams.get("from") === "platform" ? t("返回平台币", "Back to platform token") : bridgeToken ? t("返回买币", "Back to trade") : undefined;
  function returnFromBridge() { if (bridgeParams.get("from") === "create") go("create"); else if (bridgeParams.get("from") === "platform") go("platform"); else if (bridgeToken) go("detail", bridgeToken); else go("discover"); }
  const nav = [
    { id: "discover" as Page, label: t("发现", "Discover"), icon: Compass },
    { id: "bridge" as Page, label: t("跨链", "Bridge"), icon: ArrowLeftRight },
    { id: "create" as Page, label: t("创建", "Create"), icon: null },
    { id: "platform" as Page, label: t("回购", "Buybacks"), icon: Coins },
    { id: "profile" as Page, label: t("我的", "My Stands"), icon: UserRound },
  ];
  return <MotionConfig reducedMotion="user"><div className="app-shell" data-page={current.page}>
    <a href="#main-content" className="skip-link">{t("跳到内容", "Skip to content")}</a>
    <aside className="rail"><button className="rail-logo" aria-label={t("Stands 首页", "Stands home")} onClick={() => go("discover")}><img src="/assets/logo.png" alt="Stands"/></button>
      <nav aria-label={t("主导航", "Main navigation")}>{nav.map(item => <button key={item.id} title={item.label} aria-label={item.label} aria-current={current.page === item.id || (item.id === "discover" && current.page === "detail") ? "page" : undefined} className={current.page === item.id || (item.id === "discover" && current.page === "detail") ? "nav-active" : ""} onClick={() => go(item.id)}>{item.icon ? <item.icon size={23}/> : <MorphIcon shape="plus" size={25}/>}<span>{item.label}</span></button>)}</nav>
      <button className="rail-about" aria-current={current.page === "rules" ? "page" : undefined} aria-label={t("玩法规则", "How it works")} title={t("玩法规则", "How it works")} onClick={() => openSheet({ type: "rules" })}><Info size={21}/></button>
    </aside>
    <div className="main-shell"><header className="topbar"><button className="wordmark" onClick={() => go("discover")} aria-label={t("Stands 首页", "Stands home")}><img src="/assets/logo.png" alt=""/>stands<span>.social</span></button>
      <div className="top-actions"><span className={"network" + (online ? "" : " offline")}><i/>{runtime.chainName}</span><button className="language-toggle" aria-label={language === "zh" ? "Switch to English" : "切换为中文"} title={language === "zh" ? "English" : "中文"} onClick={() => setLanguage(language === "zh" ? "en" : "zh")}>{language === "zh" ? "EN" : "中"}</button>
        <button className="icon-button theme-toggle" aria-label={theme === "light" ? t("切换到暗色", "Switch to dark theme") : t("切换到亮色", "Switch to light theme")} onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon size={20}/> : <Sun size={20}/>}</button>
        <a className="icon-button x-link" href="https://x.com/standssocial" target="_blank" rel="noopener noreferrer" aria-label={t("Stands 官方 X", "Stands on X")}><XMark size={18}/></a>
        <button className={"wallet-button " + (wallet ? "connected" : "")} onClick={() => setSheet({ type: "wallet" })}><Wallet size={17}/><span>{wallet ? (online && !storageError && balanceReady ? n(store.balance) : "—") + " HYPE" : t("连接钱包", "Connect wallet")}</span></button></div>
    </header>
    <main id="main-content">
      {walletError && <div className="connection-state"><BrandState kind="error" compact horizontal title={t("钱包操作未完成", "Wallet action incomplete")} description={t("请检查已安装的钱包、连接授权与目标网络后重试。", "Check your installed wallet, connection approval and target network, then retry.")}/></div>}
      {live && <div className="connection-state"><BrandState compact horizontal kind={serviceError ? serviceError === 'loading' ? 'loading' : 'offline' : 'empty'}
        title={serviceError === 'loading' ? t('正在连接索引服务', 'Connecting to the indexer') : serviceError ? t('链上数据暂不可用', 'On-chain data unavailable') : t('已连接索引服务', 'Indexer connected')}
        description={serviceError === 'protocolNotConfigured' ? t('索引框架已就绪，等待 Stands ABI 与业务事件映射。', 'Indexer infrastructure is ready; Stands ABI and event mapping are pending.') : serviceError ? t('正在重试服务连接。钱包可独立连接；链上操作将在合约接入后开放。', 'Retrying services. Wallets connect independently; on-chain actions await contract integration.') : t('已索引区块：', 'Indexed block: ') + (indexerBlock || '—')}/></div>}
      {!online && <div className="connection-state"><BrandState kind="offline" compact horizontal title={t("网络已断开", "You’re offline")} description={t("当前显示已保存数据，恢复连接后可继续操作。", "Showing saved data. Reconnect to continue.")}/></div>}
      {storageError && <div className="connection-state"><BrandState kind="error" compact horizontal title={t("账户数据未能同步", "Account data unavailable")} description={t("请检查浏览器存储后重新加载。", "Check browser storage and reload.")} actionLabel={t("重新加载", "Reload")} onAction={() => location.reload()}/></div>}
      {current.page === "discover" && <Discover onToken={p => go("detail", p)} onCreate={() => go("create")} onRules={() => openSheet({ type: "rules" })}/>}
      {current.page === "rules" && <Suspense fallback={<BrandState kind="loading" title={t("正在加载规则", "Loading rules")}/>}><RulesPage theme={theme} onBack={returnFromRules}/></Suspense>}
      {current.page === "bridge" && <Bridge open={openSheet} returnLabel={bridgeReturnLabel} onReturn={returnFromBridge}/>}
      {current.page === "create" && (live ? <BrandState title={t('发行合约接入中', 'Launch contracts pending')} description={t('填写 Stands ABI 和部署地址后开放创建。', 'Launching opens after the Stands ABI and deployment are configured.')}/> : <Create open={openSheet} onBridge={() => goBridge("create")}/>)}
      {current.page === "detail" && (live ? <BrandState title={token?.name || t("代币详情接入中", "Token details pending")} description={t("链上报价、持仓与成交将在 Stands 业务事件映射接入后显示。", "Quotes, holdings and trades require the Stands protocol projection.")}/> : token ? <Detail key={token.id} token={token} open={openSheet} onBack={() => go("discover")} onBridge={() => goBridge(token)} theme={theme} notify={notify}/> : <BrandState kind="error" title={t("未找到代币", "Token not found")} description={t("请检查链接，或返回发现页面。", "Check the link or return to Discover.")} actionLabel={t("返回发现", "Back to Discover")} onAction={() => go("discover")}/>)}
      {current.page === "profile" && <Profile open={openSheet} onToken={p => go("detail", p)}/>}
      {current.page === "platform" && <Platform open={openSheet} theme={theme} onBridge={() => goBridge("platform")}/>}
    </main>
    <footer className="site-footer"><span><b>stands</b> · Stand for something.</span><button onClick={() => openSheet({ type: "rules" })}>{t("玩法规则", "How it works")} <Info size={12}/></button></footer>
    </div>
    <AnimatePresence mode="wait">{sheet && <Dialogs key={sheet.type + ("tokenId" in sheet ? sheet.tokenId : "")} sheet={sheet} close={() => setSheet(null)} open={openSheet} onCreated={p => go("detail", p)}/>}</AnimatePresence>
    <AnimatePresence>{toast && <motion.div className="toast" role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>{toast}</motion.div>}</AnimatePresence>
  </div></MotionConfig>;
}
