import { sum } from "../../lib/number";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, Check, Copy } from "lucide-react";
import { useProduct } from "../../hooks/useProduct";
import { useI18n } from "../../hooks/useI18n";
import { available, deadline, short, status, type IncomeRole, type Token } from "../../lib/domain";
import { Artwork } from "../ui/icons";
import { Status } from "../shared/Status";
import { XMark } from "../ui/XMark";
import BrandState, { EmptyState } from "../ui/BrandState";
import Assets from "./Assets";
import type { MarketAsset } from "../../lib/market-catalog";
import type { OpenSheet } from "../../types/actions";
import "./profile.css";

function WalletAddress({ address }: { address: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copy() {
    setFailed(false);
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch { setCopied(false); setFailed(true); }
  }
  const label = copied ? t("钱包地址已复制", "Wallet address copied") : t("复制钱包地址", "Copy wallet address");
  return <div className="profile-wallet"><p className="muted profile-wallet-address"><span title={address}>{short(address)}</span><button type="button" className="profile-wallet-copy" aria-label={label} title={label} onClick={() => { void copy(); }}>{copied ? <Check size={14}/> : <Copy size={14}/>}</button><span className="sr-only" role="status">{copied ? t("钱包地址已复制", "Wallet address copied") : ""}</span></p>{failed && <p className="profile-wallet-error" role="status">{t("复制失败，请重试。", "Copy failed. Please try again.")}</p>}</div>;
}
export default function Profile({ open, onToken, onAsset, onBridge }: { open: OpenSheet; onToken: (token: Token) => void; onAsset: (asset: MarketAsset, sell?: boolean) => void; onBridge: (direction: "deposit" | "withdraw") => void }) {
  const { store, now, wallet, storageError, address: WALLET, live, serviceError } = useProduct(), { t, n, date, remaining } = useI18n();
  const [tab, setTab] = useState(new URLSearchParams(location.search).get("tab") || "assets");
  const me = store.identity;
  const myInvites = store.tokens.filter(p => p.mode === "invite" && p.target?.id === me?.id && p.endorsedAt === undefined);
  const myEndorsements = store.tokens.filter(p => (live ? wallet && p.recipientWallet?.toLowerCase() === WALLET.toLowerCase() : p.target?.id === me?.id) && p.endorsedAt !== undefined);
  const created = wallet ? store.tokens.filter(p => p.creator.toLowerCase() === WALLET.toLowerCase()) : [];
  const incomes: { token: Token; role: IncomeRole }[] = [
    ...created.map(token => ({ token, role: "creator" as const })),
    ...myEndorsements.map(token => ({ token, role: "recipient" as const })),
  ];
  const total = sum(incomes.map(entry => available(entry.token, entry.role))).toNumber();
  const earned = sum(incomes.map(entry => entry.token.ledger[entry.role])).toNumber();
  const withdrawn = earned - total;
  const rows = tab === "invites" ? myInvites : tab === "endorsed" ? myEndorsements : created;
  const needsX = !me && (tab === "invites" || (!live && tab === "endorsed"));
  const needsWallet = !wallet && tab === "created";
  const history = store.withdrawals.filter(record => live ? wallet && record.wallet.toLowerCase() === WALLET.toLowerCase() : record.role === "creator" ? wallet : store.tokens.find(p => p.id === record.tokenId)?.target?.id === me?.id);
  const ownIds = new Set([...created, ...myEndorsements].map(p => p.id));
  const ownEvents = store.events.filter(event => event.tokenId && ownIds.has(event.tokenId));
  return <div className="profile-page"><div className="page-heading"><h1>{t("个人中心", "Profile")}</h1>{me && !live && <button className="text-button" onClick={() => open({ type: "payout" })}>{t("收款钱包", "Payout wallet")}<ArrowUpRight size={15}/></button>}</div>
    <div className="profile-overview"><section className="profile-id panel">
      <div className="profile-identity-main"><Artwork kind={me?.art || "brand"} color={me?.color || "#eee"} image={me?.avatarUrl}/><div><h2>{me?.name || t("关联 X 账号", "Link X account")}</h2><p>{me ? "@" + me.handle : t("查看属于你的站台邀请", "Find your endorsement invitations")}</p>{wallet && <WalletAddress key={WALLET} address={WALLET}/>}</div></div>
      <button className="profile-x-link" onClick={() => open({ type: "account" })}><XMark size={15}/>{me ? t("管理账号", "Manage account") : t("关联 X 账号", "Link X")}<ArrowUpRight size={13}/></button>
    </section><section className="profile-income panel"><span className="muted">{t("可领取收入", "Available income")}</span>
      <strong>{storageError || (!wallet && !me) ? "—" : n(total)} <small>HYPE</small></strong>
      <p className="income-caption">{t("累计收入 ", "Earned ")}{wallet || me ? n(earned) : "—"} · {t("已领取 ", "Withdrawn ")}{wallet || me ? n(withdrawn) : "—"}</p>
    </section></div>
    <div className="inline-tabs profile-tabs" aria-label={t("我的站台分类", "My Stands categories")}>{[
      ["assets", t("我的资产", "Assets")], ["invites", t("收到的邀请", "Invitations")], ["endorsed", t("我已站台", "Endorsed")], ["created", t("我创建的", "Created")], ["income", t("收入", "Income")], ["history", t("领取记录", "Withdrawals")],
    ].map(([key, label]) => <button key={key} className={tab === key ? "active" : ""} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}{key === "invites" && me && myInvites.length > 0 && <small>{myInvites.length}</small>}</button>)}</div>
    <section className="panel profile-list">
      {tab === "assets" ? <Assets open={open} onAsset={onAsset} onBridge={onBridge}/> : needsX ? <BrandState title={t("先关联你的 X 账号", "Link your X account")} actionLabel={t("关联 X 账号", "Link X account")} onAction={() => open({ type: "account" })}/> :
        needsWallet ? <BrandState title={t("连接钱包查看创建的代币", "Connect to see your launches")} actionLabel={t("连接钱包", "Connect wallet")} onAction={() => open({ type: "wallet" })}/> :
        tab === "income" ? (incomes.length ? incomes.map(({ token, role }) => <div className="profile-row income-row" key={token.id + role}>
          <button className="profile-token" onClick={() => onToken(token)}><Artwork kind={token.art} color={token.color} image={token.image}/><div><h3>{token.name}</h3><span>{role === "creator" ? t("创建者收入", "Creator income") : t("本人站台收入", "Endorser income")}</span><small>{t("累计 ", "Earned ")}{n(token.ledger[role], 4)} · {t("已领取 ", "Withdrawn ")}{n(role === "creator" ? token.ledger.creatorWithdrawn : token.ledger.recipientWithdrawn, 4)} HYPE</small></div></button>
          <div className="row-income"><span>{t("可领取", "Available")}</span><b>{n(available(token, role), 4)} HYPE</b></div><button className="secondary" disabled={available(token, role) <= 0 || storageError} onClick={() => open({ type: "withdraw", tokenId: token.id, role })}>{t("领取", "Withdraw")}<ArrowRight size={15}/></button></div>) :
          <EmptyState/>) :
        tab === "history" ? (history.length ? history.map(record => <div className="profile-row withdrawal-row" key={record.id}><div><b>{store.tokens.find(p => p.id === record.tokenId)?.name}</b><p>{record.role === "creator" ? t("创建者收入", "Creator income") : t("本人收入", "Endorser income")} · {date(record.at)}</p><small title={record.wallet}>{t("收款钱包 ", "To ")}{short(record.wallet)}</small></div><strong>+{n(record.amount, 4)} HYPE</strong></div>) : <EmptyState/>) :
        rows.length ? rows.map(p => <div className="profile-row" key={p.id}>
          <button className="profile-token" onClick={() => onToken(p)}><Artwork kind={p.art} color={p.color} image={p.image}/><div><h3>{p.name}</h3><span>{"$" + p.symbol} · <Status token={p} now={now}/></span>{tab === "invites" && <small>{status(p, now) === "expired" ? t("历史奖励已转入回购", "Past rewards routed to buyback") : t("截止 ", "Ends ") + date(deadline(p)) + " · " + remaining(deadline(p), now)}</small>}</div></button>
          <div className="row-income"><span>{tab === "invites" ? status(p, now) === "expired" ? t("未来手续费份额", "Future fee share") : t("待认领奖励", "Unclaimed reward") : tab === "created" ? t("创建者可领取", "Creator available") : t("可领取", "Available")}</span><b>{tab === "invites" && status(p, now) === "expired" ? "45%" : n(tab === "invites" ? p.ledger.pending : available(p, tab === "created" ? "creator" : "recipient"), 4) + " HYPE"}</b></div>
          {tab === "invites" ? <button className="primary" onClick={() => open({ type: "claim", tokenId: p.id })}>{t("确认站台", "Endorse")}<ArrowRight size={15}/></button> : <button className="secondary" onClick={() => onToken(p)}>{t("查看", "View")}<ArrowRight size={15}/></button>}
        </div>) : <EmptyState/>}
    </section>
    {me && <p className="profile-note">{t("每个币独立确认。已归属收入长期保留，超时奖励不追回。", "Each token needs its own endorsement. Earned income stays available; expired rewards cannot be reclaimed.")}</p>}
    {ownIds.size > 0 && <details className="attribution-details"><summary>{t("传播数据", "Sharing insights")}</summary><div className="insight-strip">{[["view", t("详情访问", "Visits")], ["wallet", t("连接钱包", "Connections")], ["first-trade", t("首次交易", "First trades")], ["revisit", t("七日回访", "7-day returns")]].map(([name, label]) => <div key={name}><span>{label}</span><b>{ownEvents.filter(e => e.name === name).length}</b></div>)}</div></details>}
  </div>;
}
