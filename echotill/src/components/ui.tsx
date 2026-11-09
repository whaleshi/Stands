"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useApp } from "./providers";
import { Icon, MorphIcon } from "./icons";
import { formatMoney } from "@/lib/locale";
import { EXPLORER, shortWallet, tillNumber } from "@/lib/market";
import { editionOf, type Edition } from "@/lib/rarity";

export function Dialog({ title, children, onClose, busy = false, receipt = false }: { title: string; children: ReactNode; onClose: () => void; busy?: boolean; receipt?: boolean }) {
  const element = useRef<HTMLDialogElement>(null);
  const label = useId();
  const close = useRef(onClose);
  close.current = onClose;
  const { t } = useApp();

  useEffect(() => {
    const dialog = element.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { dialog.close(); };
  }, []);

  const content = (
    <div className="dialog-inner">
      <header className="dialog-title">
        <h2 id={label}>{title}</h2>
        <button type="button" className="icon-button" aria-label={t("Close", "关闭")} disabled={busy} onClick={onClose}><MorphIcon name="close" /></button>
      </header>
      {children}
    </div>
  );

  return (
    <dialog
      ref={element} aria-labelledby={label} className={"dialog" + (receipt ? " dialog-receipt" : "")} data-ui
      onCancel={(event) => { event.preventDefault(); if (!busy) close.current(); }}
      onClick={(event) => { if (event.target === event.currentTarget && !busy) close.current(); }}
    >
      {receipt ? <>
        <div className="claim-printer" aria-hidden="true" />
        <div className="claim-paper-feed">{content}</div>
      </> : content}
    </dialog>
  );
}

export function ConfirmAction({ title, label, children, confirm, onClose, receipt }: {
  title: string; label: string; children: ReactNode; confirm: () => Promise<void>; onClose: () => void; receipt?: boolean;
}) {
  const { t, describe } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try { await confirm(); onClose(); }
    catch (reason) { setError(describe(reason)); }
    finally { running.current = false; setBusy(false); }
  }

  return (
    <Dialog title={title} onClose={onClose} busy={busy} receipt={receipt}>
      <form onSubmit={submit} className="dialog-form">
        {children}
        {error && <p role="alert" className="error-text">{error}</p>}
        <button className="button primary full" type="submit" disabled={busy}>{busy ? t("Confirming…", "确认中…") : label}<Icon name="arrow" /></button>
      </form>
    </Dialog>
  );
}

export function PageHeading({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-heading-actions">{actions}</div>}
    </div>
  );
}

export function Balance({ amount, unit = "HYPE", digits = 4 }: { amount: bigint; unit?: string; digits?: number }) {
  const { locale } = useApp();
  return <span className="money">{formatMoney(amount, locale, digits)} <span className="unit">{unit}</span></span>;
}

export function TokenIcon({ symbol, size = 25 }: { symbol: "ECHO" | "HYPE"; size?: number }) {
  const token = symbol.toLowerCase();
  return <img key={symbol} className={`token-icon ${token}-token`} src={`/images/tokens/${token}.svg`} width={size} height={size} alt="" />;
}

export function ExplorerAddress({ address, leading = 4, className = "" }: { address: string; leading?: number; className?: string }) {
  const { t } = useApp();
  const label = shortWallet(address, leading);
  return <a className={`explorer-address ${className}`.trim()} href={`${EXPLORER}/address/${address}`}
    target="_blank" rel="noopener noreferrer" title={address}
    aria-label={label + t(" on Elysium Explorer", " 在 Elysium 区块浏览器查看")}>{label}</a>;
}

type TillImageProps = ({ id: number; edition?: never } | { id?: never; edition: Edition }) & { eager?: boolean };

export function TillImage({ id, edition: explicit, eager = false }: TillImageProps) {
  const { t } = useApp();
  const edition = id === undefined ? explicit : editionOf(id);
  const alt = t("Echotill register", "Echotill 收银台") + " · " + t(edition.name[0], edition.name[1]) + (id === undefined ? "" : " " + tillNumber(id));
  return (
    <div className="till-image" data-edition={edition.key}>
      <img src={edition.image} width={768} height={768} alt={alt} loading={eager ? "eager" : "lazy"} />
      {id !== undefined && <span className="serial" aria-hidden="true">{tillNumber(id)}</span>}
    </div>
  );
}

export function EditionBadge({ edition, full = false }: { edition: Edition; full?: boolean }) {
  const { t } = useApp();
  return <span className="edition-badge" data-edition={edition.key}><span aria-hidden="true" />{full ? t(edition.name[0], edition.name[1]) + " · " : ""}{t(edition.rarity[0], edition.rarity[1])}</span>;
}

export function Empty({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return <div className="empty"><h2>{title}</h2><p>{detail}</p>{children}</div>;
}

export function WalletAction({ children, className = "button primary full" }: { children?: ReactNode; className?: string }) {
  const { session, t, setWalletOpen } = useApp();
  return <button type="button" className={className} onClick={() => setWalletOpen(true)}>
    {children ?? (session.mode === "wallet" ? t("Switch to Elysium", "切换到 Elysium") : t("Connect wallet", "连接钱包"))}
    <Icon name="wallet" />
  </button>;
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return <Link className="back-link" href={href}><Icon name="back" size={16} />{label}</Link>;
}
