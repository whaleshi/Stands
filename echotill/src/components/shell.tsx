"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { renderSVG } from "uqr";
import { useApp } from "./providers";
import { Icon, MorphIcon } from "./icons";
import { Balance, Dialog } from "./ui";
import { CHAIN_ID, shortWallet } from "@/lib/market";
import { homePath } from "@/lib/locale";
import { walletConnectEnabled } from "@/lib/wallet";

function nav(t: ReturnType<typeof useApp>["t"]) {
  return [
    { href: "/swap", label: t("Swap", "交易") },
    { href: "/desk", label: t("My Tills", "我的机器") },
    { href: "/market", label: t("Market", "市场") },
    { href: "/rarity", label: t("Rarity", "稀有度") },
    { href: "/rules", label: t("Rules", "规则") },
  ];
}

export function Brand() {
  const { locale } = useApp();
  return <Link href={homePath(locale)} className="brand" aria-label="Echotill">Echoti<span>ll</span></Link>;
}

function WalletPairing({ uri, onBack }: { uri: string; onBack: () => void }) {
  const { t } = useApp();
  const [copy, setCopy] = useState<"ready" | "done" | "error">("ready");
  const qr = useMemo(() => uri ? "data:image/svg+xml," + encodeURIComponent(renderSVG(uri, { border: 4 })) : "", [uri]);
  const encodedUri = encodeURIComponent(uri);

  return (
    <div className="wallet-options wallet-pairing">
      {uri ? <>
        <p className="muted">{t("Scan with your wallet and approve Elysium.", "用钱包扫码并确认连接 Elysium。")}</p>
        <img className="wallet-qr" src={qr} alt={t("WalletConnect pairing QR code", "WalletConnect 连接二维码")} width={212} height={212} />
        <div className="wallet-app-links">
          <a className="button secondary" href={"metamask://wc?uri=" + encodedUri}>MetaMask<Icon name="external" size={15} /></a>
          <a className="button secondary" href={"rabby://wc?uri=" + encodedUri}>Rabby<Icon name="external" size={15} /></a>
        </div>
        <button className="button secondary full" type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(uri); setCopy("done"); }
          catch { setCopy("error"); }
        }}>{copy === "done" ? t("Pairing link copied", "已复制连接链接") : t("Copy pairing link", "复制连接链接")}<Icon name="copy" size={17} /></button>
        {copy === "error" && <p className="error-text" role="alert">{t("Clipboard unavailable. Scan the code with your wallet.", "无法使用剪贴板，请用钱包扫码。")}</p>}
      </> : <p className="muted" role="status">{t("Preparing your pairing code…", "正在生成连接二维码…")}</p>}
      <button type="button" className="text-button" onClick={onBack}><Icon name="back" size={16} />{t("Other options", "其他连接方式")}</button>
    </div>
  );
}

function WalletDialog() {
  const {
    t, session, walletData, walletOpen, setWalletOpen, connectWallet, disconnect,
    connectRemoteWallet, cancelPairing, pairingUri, switchChain, pendingWallet, walletMessage,
  } = useApp();
  if (!walletOpen) return null;

  return (
    <Dialog title={pairingUri !== undefined ? "WalletConnect" : session.mode === "guest" ? t("Connect a wallet", "连接钱包") : t("Your wallet", "你的钱包")} onClose={() => setWalletOpen(false)}>
      {pairingUri !== undefined ? <WalletPairing uri={pairingUri} onBack={cancelPairing} /> : <div className="wallet-options">
        {session.mode === "guest" && <p className="muted">{t("Connect to Elysium to view your HYPE balance.", "连接 Elysium 查看 HYPE 余额。")}</p>}
        {session.mode !== "guest" && (
          <div className="wallet-overview">
            <span className="environment"><span className="status-dot" />{session.chain === CHAIN_ID ? "Elysium" : t("Wrong network", "网络不匹配")}</span>
            <strong title={session.address}>{shortWallet(session.address)}</strong>
            {walletData && <Balance amount={walletData.wallet.hype} />}
          </div>
        )}
        {session.mode === "wallet" && (
          <>
            {session.chain !== CHAIN_ID && <button type="button" className="button primary full" disabled={pendingWallet} onClick={switchChain}>
              {pendingWallet ? t("Switching…", "切换中…") : t("Switch to Elysium", "切换到 Elysium")}
            </button>}
          </>
        )}
        {session.mode === "guest" && <>
          {walletConnectEnabled && <button type="button" className="button primary full" onClick={connectRemoteWallet} disabled={pendingWallet}>WalletConnect<Icon name="qr" /></button>}
          <button type="button" className={"button full " + (walletConnectEnabled ? "secondary" : "primary")} onClick={connectWallet} disabled={pendingWallet}>
            {pendingWallet ? t("Waiting for wallet…", "等待钱包确认…") : t("Browser wallet", "浏览器钱包")}<Icon name="wallet" />
          </button>
        </>}
        {walletMessage && <p className="error-text" role="alert">{walletMessage}</p>}
        {session.mode !== "guest" && <button type="button" className="text-button" onClick={disconnect}>{t("Disconnect", "断开连接")}</button>}
      </div>}
    </Dialog>
  );
}

function Header() {
  const { t, locale, setLocale, session, setWalletOpen } = useApp();
  const route = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => { setMenu(false); menuButton.current?.focus(); }, []);
  useEffect(() => { setMenu(false); }, [route]);
  useEffect(() => {
    const page = nav(t).find((link) => link.href === route)?.label;
    document.title = route === "/" ? t("Echotill · Your till rings again", "Echotill · 你的柜台再次响起")
      : (page ?? (route.startsWith("/m/") ? t("Till", "机器") : t("Page unavailable", "页面不可用"))) + " · Echotill";
  }, [route, t]);
  useEffect(() => {
    if (!menu) return;
    const keydown = (event: KeyboardEvent) => { if (event.key === "Escape") closeMenu(); };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [closeMenu, menu]);
  const links = [{ href: "/", label: t("Home", "首页") }, ...nav(t)];
  const walletLabel = session.mode === "guest" ? t("Connect wallet", "连接钱包") : shortWallet(session.address);
  const toggleLanguage = () => {
    const next = locale === "en" ? "zh" : "en";
    setLocale(next);
    if (route !== "/") return;
    const url = new URL(window.location.href);
    if (next === "zh") url.searchParams.set("lang", "zh");
    else url.searchParams.delete("lang");
    router.replace(url.pathname + url.search + url.hash, { scroll: false });
  };

  return (
    <header className={"site-header" + (route === "/" ? " home-header" : "")}>
      <div className="page-width header-inner">
        <Brand />
        <nav className="desktop-nav" aria-label={t("Main navigation", "主导航")}>
          {links.map(({ href, label }) => <Link key={href} href={href === "/" ? homePath(locale) : href} aria-current={route === href ? "page" : undefined}>{label}</Link>)}
        </nav>
        <div className="header-tools">
          <button className="language-toggle" type="button" onClick={toggleLanguage} aria-label={locale === "en" ? "Switch to Chinese" : "Switch to English"} lang={locale === "en" ? "zh-CN" : "en"}>
            {locale === "en" ? "中文" : "EN"}
          </button>
          <a className="icon-button header-social" href="https://x.com/elysiumechotill" target="_blank" rel="noopener noreferrer" aria-label={t("Echotill on X", "Echotill 的 X 账号")}>
            <svg className="icon" aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.64 7.584H.47l8.6-9.835L0 1.154h7.594l5.243 6.932 6.064-6.933ZM17.61 20.644h2.039L6.488 3.24H4.3z" /></svg>
          </a>
          <button type="button" className="button wallet-button" onClick={() => { setMenu(false); setWalletOpen(true); }} aria-label={walletLabel}>
            {session.mode !== "guest" && <span className="status-dot" />}
            <span className="wallet-desktop">{session.mode === "guest" && <Icon name="wallet" size={17} />}{walletLabel}</span>
            <span className="wallet-mobile"><Icon name="wallet" size={19} /></span>
          </button>
          <button ref={menuButton} type="button" className="icon-button mobile-menu-button" aria-expanded={menu} aria-controls="mobile-menu" aria-label={menu ? t("Close menu", "关闭菜单") : t("Open menu", "打开菜单")} onClick={() => setMenu(!menu)}>
            <MorphIcon name={menu ? "close" : "menu"} size={23} />
          </button>
        </div>
      </div>
      {menu && <div className="mobile-nav-backdrop" aria-hidden="true" onClick={closeMenu} />}
      <nav id="mobile-menu" hidden={!menu} className="mobile-nav" aria-label={t("Main navigation", "主导航")}>
        <div className="page-width mobile-nav-links">
          {links.map(({ href, label }) => <Link key={href} href={href === "/" ? homePath(locale) : href} onClick={() => setMenu(false)} aria-current={route === href ? "page" : undefined}>{label}<Icon name="arrow" size={19} /></Link>)}
        </div>
      </nav>
    </header>
  );
}

export function Footer({ editorial = false }: { editorial?: boolean }) {
  const { t } = useApp();
  const route = usePathname();
  const links = nav(t);
  const groups = [
    { title: t("Counter", "柜台"), links: links.slice(0, 3) },
    { title: t("Field guide", "指南"), links: links.slice(3) },
  ];
  return (
    <footer className={editorial ? "site-footer footer-editorial" : "site-footer"}>
      <div className="page-width footer-inner">
        <div className="footer-brand"><Brand /><p>{t("A till that remembers.", "记得每一次回响的收银台。")}</p></div>
        <nav className="footer-nav" aria-label={t("Footer navigation", "页脚导航")}>
          {groups.map((group) => (
            <div className="footer-group" key={group.title}>
              <h2>{group.title}</h2>
              <ul>{group.links.map(({ href, label }) => <li key={href}><Link href={href} aria-current={route === href ? "page" : undefined}>{label}</Link></li>)}</ul>
            </div>
          ))}
        </nav>
        <a href="#top" className="footer-top" aria-label={t("Back to top", "回到顶部")}>{t("Top", "顶部")}<MorphIcon name="up" size={18} /></a>
      </div>
    </footer>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t, notice, dismiss } = useApp();
  const home = usePathname() === "/";
  return (
    <>
      <a className="skip-link" href="#main">{t("Skip to content", "跳到正文")}</a>
      <Header />
      {children}
      <Footer editorial={home} />
      <WalletDialog />
      <div className="notice-slot" aria-live="polite">
        {notice && (
          <div className={"notice" + (notice.error ? " notice-error" : "")} key={notice.id}>
            {notice.error ? <Icon name="info" /> : <MorphIcon name="check" />}
            <span>{notice.text}</span>
            <button type="button" className="icon-button" aria-label={t("Dismiss message", "关闭消息")} onClick={dismiss}><MorphIcon name="close" size={16} /></button>
          </div>
        )}
      </div>
    </>
  );
}
