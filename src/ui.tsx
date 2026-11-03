import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, Check } from "lucide-react";
import { HYPE_USD, marketCapUsd, usdCompact } from "./market";
import VerifiedMark from "./VerifiedMark";
import { Artwork, MorphIcon } from "./icons";
import { useI18n } from "./i18n";
import { deadline, fdv, SELF_SPLIT, split, status, type Token } from "./domain";
export function XMark({ size = 18 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z"/></svg>;
}
export function Status({ token, now, compact = false }: { token: Token; now?: number; compact?: boolean }) {
  const { t } = useI18n(), state = status(token, now);
  const label = { self: t("自主发行", "Self-launch"), pending: t("待本人站台", "Awaiting endorsement"), expired: t("奖励窗口已结束", "Window closed"), endorsed: t("本人已站台", "Endorsed") }[state];
  if (state === "endorsed") return <VerifiedMark label={label} size={compact ? 18 : 20}/>;
  return <span className={"status " + state} title={label}>
    {state === "pending" ? <span className="status-ring"/> : null}{state === "pending" && compact ? t("待站台", "Pending") : label}
  </span>;
}
export function TokenCard({ token: p, now, onClick }: { token: Token; now: number; onClick?: () => void }) {
  const { t, n, relative } = useI18n(), state = status(p, now);
  const label = state === "self" ? t("创建者收入", "Creator income") : state === "pending" ? t("待认领奖励", "Unclaimed reward") : state === "expired" ? t("超时转入回购", "Routed to buyback") : t("累计本人收入", "Endorser income");
  const value = state === "self" ? p.ledger.creator : state === "pending" ? p.ledger.pending : state === "expired" ? p.ledger.expired : p.ledger.recipient;
  return <motion.button type="button" className="token-card" data-token={p.id} onClick={onClick}
    whileHover={onClick ? { y: -2 } : {}} whileTap={onClick ? { scale: .99 } : {}}>
    <div className="card-top">
      <Artwork kind={p.art} color={p.color} image={p.image}/>
      <div className="card-identity">
        <div className="card-name"><h3 title={p.name}>{p.name}</h3><span>{"$" + p.symbol}</span></div>
        <div className="card-meta"><p className="card-person">{p.target ? <>{t("邀请", "For")} <b>{p.target.name}</b></> : <>{t("创建者", "By")} <b>{p.creatorName}</b></>}</p><Status token={p} now={now} compact/></div>
      </div>
    </div>
    <div className="card-market"><span>MC <b>{usdCompact(marketCapUsd(p))}</b></span><span>{t("买", "Buy")} {p.buyTax}% <i>·</i> {t("卖", "Sell")} {p.sellTax}%</span></div>
    <div className="card-metrics"><div><span>{label}</span><strong title={n(value, 4) + " HYPE"}>{usdCompact(value * HYPE_USD)}</strong></div>
      <div><span>{t("24h 成交额", "24h volume")}</span><b title={n(p.volume, 4) + " HYPE"}>{usdCompact(p.volume * HYPE_USD)}</b></div></div>
    <div className="card-footer"><span>{relative(p.createdAt, now)}</span><span className={p.change > 0 ? "positive" : p.change < 0 ? "negative" : "muted"}>{p.change > 0 ? "+" : ""}{p.change}% <ArrowUpRight size={12}/></span></div>
  </motion.button>;
}
export function Tray({ title, children, onClose, className = "" }: { title: string; children: ReactNode; onClose: () => void; className?: string }) {
  const { t } = useI18n(), ref = useRef<HTMLDivElement>(null), close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement, old = document.body.style.overflow;
    document.body.style.overflow = "hidden"; ref.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab") return;
      const elements = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select,textarea,[tabindex="0"]') || [])].filter(el => el.getClientRects().length);
      const first = elements[0], last = elements.at(-1);
      if (!first) { e.preventDefault(); return; }
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || document.activeElement === ref.current)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key);
    return () => { document.body.style.overflow = old; document.removeEventListener("keydown", key); previous?.focus(); };
  }, []);
  return <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
    <motion.div className={"tray " + className} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} ref={ref}
      initial={{ y: 28, scale: .98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 22, scale: .98 }}
      transition={{ type: "spring", stiffness: 400, damping: 36 }} onClick={e => e.stopPropagation()}>
      <div className="tray-head"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label={t("关闭弹窗", "Close dialog")}><MorphIcon shape="close"/></button></div><div className="tray-body" tabIndex={0} role="region" aria-label={t("弹窗内容", "Dialog content")}>{children}</div>
    </motion.div>
  </motion.div>;
}
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="fact"><dt>{label}</dt><dd>{children}</dd></div>;
}
export function Distribution({ token, mode, now }: { token?: Token; mode?: "self" | "invite"; now?: number }) {
  const { t } = useI18n(), parts = token ? split(token, now) : mode === "self" ? SELF_SPLIT : [5, 45, 30, 20];
  const labels = [t("创建者", "Creator"), t("站台份额", "Endorser"), t("平台运营", "Operations"), t("回购销毁", "Buyback")];
  return <div className="distribution"><div className="split-bar" aria-hidden="true">{parts.map((value, i) => value > 0 ? <span key={i} style={{ flex: value }} className={"split-" + i}/> : null)}</div>
    <div className="split-labels">{parts.map((value, i) => value > 0 ? <span key={i}><i className={"split-" + i}/>{labels[i]} <b>{value}%</b></span> : null)}</div></div>;
}
export function DeadlineNote({ token, now }: { token: Token; now: number }) {
  const { t, date, remaining } = useI18n(), state = status(token, now);
  if (state === "self" || state === "endorsed") return null;
  return <div className={"deadline-note " + (state === "expired" ? "expired" : "")}>
    <b>{state === "expired" ? t("历史奖励已转入回购", "Past rewards routed to buyback") : t("奖励窗口剩余 ", "Reward window · ") + remaining(deadline(token), now)}</b>
    <p>{state === "expired" ? t("现在确认，仅获得未来交易手续费的 45%。", "Endorse now to earn 45% of future trading fees.") :
      date(deadline(token)) + t(" 截止；超时未确认，暂存及之后的站台份额转入回购。", " deadline. Unclaimed and subsequent endorser shares go to buyback after expiry.")}</p>
  </div>;
}
