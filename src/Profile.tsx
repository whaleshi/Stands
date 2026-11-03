import { useState } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useProduct } from "./product";
import { useI18n } from "./i18n";
import { available, deadline, short, status, type IncomeRole, type Token } from "./domain";
import { Artwork } from "./icons";
import { Status, XMark } from "./ui";
import BrandState from "./BrandState";
import type { OpenSheet } from "./actions";
export default function Profile({ open, onToken }: { open: OpenSheet; onToken: (token: Token) => void }) {
  const { store, now, wallet, storageError, address: WALLET, live, serviceError } = useProduct(), { t, n, date, remaining } = useI18n();
  const [tab, setTab] = useState("invites");
  const me = store.identity;
  const myInvites = store.tokens.filter(p => p.mode === "invite" && p.target?.id === me?.id && p.endorsedAt === undefined);
  const myEndorsements = store.tokens.filter(p => p.target?.id === me?.id && p.endorsedAt !== undefined);
  const created = wallet ? store.tokens.filter(p => p.creator.toLowerCase() === WALLET.toLowerCase()) : [];
  const incomes: { token: Token; role: IncomeRole }[] = [
    ...created.map(token => ({ token, role: "creator" as const })),
    ...myEndorsements.map(token => ({ token, role: "recipient" as const })),
  ];
  const total = incomes.reduce((v, entry) => v + available(entry.token, entry.role), 0);
  const earned = incomes.reduce((v, entry) => v + entry.token.ledger[entry.role], 0);
  const withdrawn = earned - total;
  const rows = tab === "invites" ? myInvites : tab === "endorsed" ? myEndorsements : created;
  const needsX = !me && ["invites", "endorsed"].includes(tab);
  const needsWallet = !wallet && tab === "created";
  const history = store.withdrawals.filter(record => record.role === "creator" ? wallet : store.tokens.find(p => p.id === record.tokenId)?.target?.id === me?.id);
  const ownIds = new Set([...created, ...myEndorsements].map(p => p.id));
  const ownEvents = store.events.filter(event => event.tokenId && ownIds.has(event.tokenId));
  if (live && serviceError) return <div className="profile-page"><div className="page-heading"><h1>{t("我的站台", "My Stands")}</h1></div><section className="panel"><BrandState title={t("账户链上数据接入中", "Account data pending")} description={wallet ? WALLET : t("连接钱包后可查看真实账户地址。", "Connect a wallet to view your account address.")} actionLabel={wallet ? undefined : t("连接钱包", "Connect wallet")} onAction={wallet ? undefined : () => open({ type: "wallet" })}/></section></div>;
  return <div className="profile-page"><div className="page-heading"><h1>{t("我的站台", "My Stands")}</h1>{me && <button className="text-button" onClick={() => open({ type: "payout" })}>{t("收款钱包", "Payout wallet")}<ArrowUpRight size={15}/></button>}</div>
    <div className="profile-overview"><section className="profile-id panel">
      <div className="profile-identity-main"><Artwork kind={me?.art || "brand"} color={me?.color || "#eee"}/><div><h2>{me?.name || t("关联 X 账号", "Link X account")}</h2><p>{me ? "@" + me.handle : t("查看属于你的站台邀请", "Find your endorsement invitations")}</p>{wallet && <p className="muted">{short(WALLET)}</p>}</div></div>
      <button className="profile-x-link" onClick={() => open({ type: "account" })}><XMark size={15}/>{me ? t("管理账号", "Manage account") : t("关联 X 账号", "Link X")}<ArrowUpRight size={13}/></button>
    </section><section className="profile-income panel"><span className="muted">{t("可领取收入", "Available income")}</span>
      <strong>{storageError || (!wallet && !me) ? "—" : n(total)} <small>HYPE</small></strong>
      <p className="income-caption">{t("累计收入 ", "Earned ")}{wallet || me ? n(earned) : "—"} · {t("已领取 ", "Withdrawn ")}{wallet || me ? n(withdrawn) : "—"}</p>
    </section></div>
    <div className="inline-tabs profile-tabs" aria-label={t("我的站台分类", "My Stands categories")}>{[
      ["invites", t("收到的邀请", "Invitations")], ["endorsed", t("我已站台", "Endorsed")], ["created", t("我创建的", "Created")], ["income", t("收入", "Income")], ["history", t("领取记录", "Withdrawals")],
    ].map(([key, label]) => <button key={key} className={tab === key ? "active" : ""} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}{key === "invites" && me && myInvites.length > 0 && <small>{myInvites.length}</small>}</button>)}</div>
    <section className="panel profile-list">
      {needsX ? <BrandState title={t("先关联你的 X 账号", "Link your X account")} actionLabel={t("关联 X 账号", "Link X account")} onAction={() => open({ type: "account" })}/> :
        needsWallet ? <BrandState title={t("连接钱包查看创建的代币", "Connect to see your launches")} actionLabel={t("连接钱包", "Connect wallet")} onAction={() => open({ type: "wallet" })}/> :
        tab === "income" ? (incomes.length ? incomes.map(({ token, role }) => <div className="profile-row income-row" key={token.id + role}>
          <button className="profile-token" onClick={() => onToken(token)}><Artwork kind={token.art} color={token.color} image={token.image}/><div><h3>{token.name}</h3><span>{role === "creator" ? t("创建者收入", "Creator income") : t("本人站台收入", "Endorser income")}</span><small>{t("累计 ", "Earned ")}{n(token.ledger[role], 4)} · {t("已领取 ", "Withdrawn ")}{n(role === "creator" ? token.ledger.creatorWithdrawn : token.ledger.recipientWithdrawn, 4)} HYPE</small></div></button>
          <div className="row-income"><span>{t("可领取", "Available")}</span><b>{n(available(token, role), 4)} HYPE</b></div><button className="secondary" disabled={available(token, role) <= 0 || storageError} onClick={() => open({ type: "withdraw", tokenId: token.id, role })}>{t("领取", "Withdraw")}<ArrowRight size={15}/></button></div>) :
          <BrandState title={t("还没有收入", "No income yet")} description={t("创建代币或确认站台后，收入会按币分别记录。", "Income from your launches and endorsements appears here.")}/>) :
        tab === "history" ? (history.length ? history.map(record => <div className="profile-row withdrawal-row" key={record.id}><div><b>{store.tokens.find(p => p.id === record.tokenId)?.name}</b><p>{record.role === "creator" ? t("创建者收入", "Creator income") : t("本人收入", "Endorser income")} · {date(record.at)}</p><small title={record.wallet}>{t("收款钱包 ", "To ")}{short(record.wallet)}</small></div><strong>+{n(record.amount, 4)} HYPE</strong></div>) : <BrandState title={t("还没有领取记录", "No withdrawals yet")}/>) :
        rows.length ? rows.map(p => <div className="profile-row" key={p.id}>
          <button className="profile-token" onClick={() => onToken(p)}><Artwork kind={p.art} color={p.color} image={p.image}/><div><h3>{p.name}</h3><span>{"$" + p.symbol} · <Status token={p} now={now}/></span>{tab === "invites" && <small>{status(p, now) === "expired" ? t("历史奖励已转入回购", "Past rewards routed to buyback") : t("截止 ", "Ends ") + date(deadline(p)) + " · " + remaining(deadline(p), now)}</small>}</div></button>
          <div className="row-income"><span>{tab === "invites" ? status(p, now) === "expired" ? t("未来手续费份额", "Future fee share") : t("待认领奖励", "Unclaimed reward") : tab === "created" ? t("创建者可领取", "Creator available") : t("可领取", "Available")}</span><b>{tab === "invites" && status(p, now) === "expired" ? "45%" : n(tab === "invites" ? p.ledger.pending : available(p, tab === "created" ? "creator" : "recipient"), 4) + " HYPE"}</b></div>
          {tab === "invites" ? <button className="primary" onClick={() => open({ type: "claim", tokenId: p.id })}>{t("确认站台", "Endorse")}<ArrowRight size={15}/></button> : <button className="secondary" onClick={() => onToken(p)}>{t("查看", "View")}<ArrowRight size={15}/></button>}
        </div>) : <BrandState title={tab === "invites" ? t("暂时没有新邀请", "No new invitations") : tab === "endorsed" ? t("还没有站台的代币", "No endorsements yet") : t("还没有创建代币", "No launches yet")}/>}
    </section>
    {me && <p className="profile-note">{t("每个币独立确认。已归属收入长期保留，超时奖励不追回。", "Each token needs its own endorsement. Earned income stays available; expired rewards cannot be reclaimed.")}</p>}
    {ownIds.size > 0 && <details className="attribution-details"><summary>{t("传播数据", "Sharing insights")}</summary><div className="insight-strip">{[["view", t("详情访问", "Visits")], ["wallet", t("连接钱包", "Connections")], ["first-trade", t("首次交易", "First trades")], ["revisit", t("七日回访", "7-day returns")]].map(([name, label]) => <div key={name}><span>{label}</span><b>{ownEvents.filter(e => e.name === name).length}</b></div>)}</div></details>}
  </div>;
}
