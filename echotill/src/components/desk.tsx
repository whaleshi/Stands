"use client";

import { useState } from "react";
import Link from "next/link";
import { claimProceeds, claimRewards, lightMachine, syncRewards } from "@/lib/chain-actions";
import { deployment } from "@/lib/contracts";
import { activityLabel, dateLabel, formatCount } from "@/lib/locale";
import { emptyLedger, emptyWallet, listingOf, raw, sumLedger, tillNumber, tillStats, UNIT } from "@/lib/market";
import { COLLECTION_SIZE, EDITIONS, editionOf } from "@/lib/rarity";
import { useApp } from "./providers";
import { Balance, ConfirmAction, EditionBadge, Empty, PageHeading, TillImage } from "./ui";
import { CancelListing, ListingEditor, ShareTill } from "./till-actions";
import { Icon } from "./icons";

type Selected = { kind: "light" | "claim" | "sales" | "sync" } | { kind: "share" | "list" | "cancel"; id: number };
type TillFilter = "all" | "lit" | "unlit";
const PAGE_SIZE = 12;

export function Desk() {
  const { t, locale, state, now, account, session, market, marketError, walletData, walletDataError, setWalletOpen, send, notify } = useApp();
  const [selected, setSelected] = useState<Selected>();
  const [filter, setFilter] = useState<TillFilter>("all");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const close = () => setSelected(undefined);
  const owner = account && session.mode === "wallet" ? session.address : undefined;
  const symbol = deployment.tokenSymbol;
  const wallet = walletData?.wallet ?? emptyWallet;
  const pending = walletData?.pending ?? emptyLedger;
  const pendingTotal = sumLedger(pending);
  const pendingRewards = pendingTotal - pending.sales;
  const claimed = walletData?.claimed ?? emptyLedger;
  const sources = [
    ["commission", t("Till commissions", "机器佣金")],
    ["cashback", t("Buyer cashback", "买家返现")],
    ["rewards", t("Shared rewards", "公共奖励")],
    ["sales", t("Market proceeds", "市场售出所得")],
  ] as const;
  const owned = Object.values(state.tills).filter((till) => till.owner === account).sort((a, b) => b.id - a.id);
  const slots = Number(wallet.echo / UNIT);
  const canLight = Boolean(market?.status.bound && !marketError && slots > 0 && state.nextTill <= COLLECTION_SIZE);
  const counts = { all: owned.length + slots, lit: owned.length, unlit: slots };
  const filters = [["all", t("All", "全部")], ["lit", t("Lit", "已点亮")], ["unlit", t("Unlit", "未点亮")]] as const;
  const visibleLit = filter === "unlit" ? [] : owned.slice(0, limit);
  const visibleUnlit = filter === "lit" ? 0 : Math.min(slots, limit - visibleLit.length);
  const emptyList = {
    all: t(`Buy 1 ${symbol} to get your first unlit slot.`, `买入 1 枚 ${symbol} 即可获得首个暗机位。`),
    lit: t("You haven’t lit a till yet.", "你还没有点亮机器。"),
    unlit: t(`Each whole ${symbol} gives you one unlit slot.`, `每枚完整 ${symbol} 对应一个暗机位。`),
  };
  const activity = state.activity.filter((item) => item.owner === account).slice(-8).reverse();

  return (
    <main id="main" className="page-width app-page page-desk">
      <PageHeading title={t("My Tills", "我的机器")} />

      {owner && walletData && market ? (
        <>
          <dl className="desk-balances panel" data-ui>
            <div><dt>{t(`${symbol} balance`, `${symbol} 余额`)}</dt><dd><Balance amount={wallet.echo} unit={symbol} digits={3} /></dd></div>
            <div><dt>{t("Tills you can light", "可点亮机器")}</dt><dd>{formatCount(slots, locale)}</dd></div>
            <div><dt>{t("Tills you own", "持有机器")}</dt><dd>{formatCount(owned.length, locale)}</dd></div>
            <div><dt>{t("HYPE balance", "HYPE 余额")}</dt><dd><Balance amount={wallet.hype} digits={3} /></dd></div>
          </dl>
          <div className="desk-grid">
            <section className="panel owned-panel" data-ui>
              <div className="panel-heading"><h2>{t("Till inventory", "机器列表")}</h2></div>
              <div className="segmented till-filters" role="group" aria-label={t("Filter tills", "筛选机器")}>
                {filters.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => {
                  setFilter(key);
                  setLimit(PAGE_SIZE);
                }}>{label}<span>{formatCount(counts[key], locale)}</span></button>)}
              </div>
              {counts[filter] > 0 ? <ul className="owned-list">
                {visibleLit.map((till) => {
                  const stats = tillStats(state, till.id, now);
                  const listing = listingOf(state, till.id, now);
                  const detailsHref = "/m/" + till.id;
                  const number = tillNumber(till.id);
                  return (
                    <li key={till.id} className="owned-row" data-till-state="lit">
                      <Link href={detailsHref} className="owned-image" aria-label={t("View till ", "查看机器 ") + number}><TillImage id={till.id} /></Link>
                      <div className="owned-info">
                        <div className="owned-title"><Link href={detailsHref} className="till-title">{t("Till", "机器")} {number}</Link><EditionBadge edition={editionOf(till.id)} full /></div>
                        <p>{formatCount(stats.active.length, locale)} {t("active buyers", "位有效买家")} · <Balance amount={stats.commission} /> {t("earned", "佣金")}</p>
                        <div className="owned-row-links">
                          {listing && <span className="mini-state">{t("Listed at", "挂牌价")} <Balance amount={listing.price} /></span>}
                          <Link href={detailsHref} className="text-link owned-detail-link" aria-label={t("View details for till ", "查看机器详情 ") + number}>
                            {t("View details", "查看详情")}<Icon name="arrow" size={15} />
                          </Link>
                        </div>
                      </div>
                      <div className="owned-actions">
                        <button type="button" className="button secondary small" onClick={() => setSelected({ kind: "share", id: till.id })}><Icon name="link" size={15} />{t("Share", "分享")}</button>
                        <button type="button" className="button secondary small" onClick={() => setSelected({ kind: listing ? "cancel" : "list", id: till.id })}>{listing ? t("Cancel listing", "取消挂单") : t("List for sale", "挂单出售")}</button>
                      </div>
                    </li>
                  );
                })}
                {Array.from({ length: visibleUnlit }, (_, index) => (
                  <li key={`unlit-${index}`} className="owned-row owned-row-unlit" data-till-state="unlit">
                    <div className="owned-image unlit-image" aria-hidden="true"><TillImage edition={EDITIONS[0]} /></div>
                    <div className="owned-info">
                      <span className="till-title">{t("Unlit slot", "暗机位")} {formatCount(index + 1, locale)}</span>
                      <p>{!market.status.bound ? t("Waiting for vault binding.", "等待金库绑定。")
                        : canLight ? t(`1 ${symbol} to light`, `销毁 1 ${symbol} 即可点亮`)
                          : t("Lighting unavailable.", "暂时无法点亮。")}</p>
                    </div>
                    <div className="owned-actions">
                      <button type="button" className="button secondary small" disabled={!canLight} onClick={() => setSelected({ kind: "light" })}>
                        <Icon name="bolt" size={15} />{t("Light", "点亮")}
                      </button>
                    </div>
                  </li>
                ))}
              </ul> : <p className="panel-empty">{emptyList[filter]}</p>}
              <div className="owned-footer">
                <Link className="text-link" href="/swap">{t(`Get ${symbol}`, `获取 ${symbol}`)}<Icon name="arrow" size={17} /></Link>
                {counts[filter] > limit && <button className="button secondary small" type="button" onClick={() => setLimit((value) => value + PAGE_SIZE)}>{t("Show more", "查看更多")}</button>}
              </div>
            </section>

            <section className="panel rewards-panel" data-ui>
              <div className="panel-heading"><h2>{t("Rewards ledger", "收益账本")}</h2><span className="panel-meta">HYPE</span></div>
              <table className="reward-ledger">
                <caption className="sr-only">{t("HYPE earnings by source and claim status", "各来源的 HYPE 待领及已领金额")}</caption>
                <thead><tr><th scope="col">{t("Source", "来源")}</th><th scope="col">{t("Pending", "待领取")}</th><th scope="col">{t("Claimed", "已领取")}</th></tr></thead>
                <tbody>
                  {sources.map(([key, label]) => (
                    <tr key={key}>
                      <th scope="row">{label}</th>
                      <td>{raw(pending[key])}</td>
                      <td>{raw(claimed[key])}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr>
                  <th scope="row">{t("Total", "合计")}</th>
                  <td>{raw(pendingTotal)}</td>
                  <td>{raw(sumLedger(claimed))}</td>
                </tr></tfoot>
              </table>
              <button className="button primary full" type="button" disabled={!market.status.bound || !pendingRewards} onClick={() => setSelected({ kind: "claim" })}>{t("Claim HYPE", "领取 HYPE")}<Icon name="arrow" /></button>
              {pending.sales > 0n && <button className="button secondary full" type="button" onClick={() => setSelected({ kind: "sales" })}>{t("Withdraw sale proceeds", "领取售出所得")}<Icon name="arrow" /></button>}
              {market.status.settlementPending && <button className="button secondary full" type="button" onClick={() => setSelected({ kind: "sync" })}>{t("Sync rewards", "同步收益")}<Icon name="arrow" /></button>}
            </section>

            <section className="panel activity-panel" data-ui>
              <div className="panel-heading"><h2>{t("Till activity", "机器动态")}</h2></div>
              {activity.length ? <ul className="activity-list">{activity.map((item) => (
                <li key={item.id}><div><strong>{activityLabel(item.kind, t)}</strong>{item.till && <Link href={"/m/" + item.till}>{tillNumber(item.till)}</Link>}</div>
                  {item.amount !== undefined && <Balance amount={item.amount} />}
                  <time dateTime={new Date(item.time * 1000).toISOString()}>{dateLabel(item.time, locale, true)}</time></li>
              ))}</ul> : <p className="panel-empty">{t("Your lighting, listing, and claims appear here.", "点亮、挂单与领取记录将在此显示。")}</p>}
            </section>
          </div>
        </>
      ) : owner ? (
        <div className="panel"><Empty title={walletDataError || marketError ? t("Elysium data unavailable", "暂时无法读取链上数据") : t("Reading your wallet", "正在读取钱包")} detail={t("Balances and earnings come from Elysium.", "余额与收益以 Elysium 链上记录为准。")} /></div>
      ) : (
        <div className="desk-guest panel" data-ui>
          <Empty title={t("Your counter starts here", "从第一台收银机开始")} detail={t("Light a till, share its link, and see how HYPE is credited to your account.", "点亮一台机器，分享它的链接，查看 HYPE 如何记入你的账户。")}>
            <div className="empty-actions">
              <button className="button primary" type="button" onClick={() => setWalletOpen(true)}>{session.mode === "guest" ? t("Connect wallet", "连接钱包") : t("Switch to Elysium", "切换到 Elysium")}<Icon name="wallet" /></button>
            </div>
          </Empty>
          <TillImage edition={EDITIONS[0]} />
        </div>
      )}

      {selected?.kind === "light" && owner && (
        <ConfirmAction title={t("Light a till", "点亮机器")} label={t(`Burn 1 ${symbol} and light`, `销毁 1 ${symbol} 并点亮`)} onClose={close}
          confirm={async () => {
            const id = await lightMachine(owner, send);
            const { rarity } = editionOf(id);
            notify(t("Your till is lit ", "你的机器已点亮 ") + tillNumber(id) + " · " + t(rarity[0], rarity[1]));
          }}>
          <p>{t(`Burn 1 ${symbol} to mint one numbered till NFT. It can earn shared rewards and receive orders through its link.`, `销毁 1 枚 ${symbol}，铸造一台独立编号的亮机 NFT。亮机可参与公共奖励，也可以通过链接接单。`)}</p>
          <dl className="quote-summary"><div><dt>{t("Tokens to burn", "销毁数量")}</dt><dd>1 {symbol}</dd></div><div><dt>{t("You receive", "获得")}</dt><dd>{t("1 numbered till", "1 台独立编号亮机")}</dd></div></dl>
        </ConfirmAction>
      )}
      {(selected?.kind === "claim" || selected?.kind === "sales") && owner && (
        <ConfirmAction title={t("Claim HYPE", "领取 HYPE")} label={t("Confirm claim", "确认领取")} onClose={close} receipt
          confirm={async () => {
            if (selected.kind === "sales") await claimProceeds(owner, send);
            else await claimRewards(owner, send);
            notify(t("HYPE sent to your wallet.", "HYPE 已转入钱包。"));
          }}>
          <div className="reward-total"><span>{t("Available to claim", "可领取")}</span><strong>{raw(selected.kind === "sales" ? pending.sales : pendingRewards)} <span className="unit">HYPE</span></strong></div>
          <p>{selected.kind === "sales" ? t("Withdraw your market sale proceeds.", "领取机器售出所得。") : t("Claim commissions, cashback and shared rewards together.", "一次领取佣金、返现和公共奖励。")}</p>
        </ConfirmAction>
      )}
      {selected?.kind === "sync" && owner && <ConfirmAction
        title={t("Sync rewards", "同步收益")} label={t("Confirm sync", "确认同步")} onClose={close}
        confirm={async () => { await syncRewards(owner, send); notify(t("Reward sync confirmed.", "收益同步已确认。")); }}>
        <p>{t("Sync recent transactions to the rewards ledger. Your wallet will show the network fees.", "把近期成交同步到收益账本。网络费用以钱包显示为准。")}</p>
      </ConfirmAction>}
      {selected?.kind === "share" && <ShareTill id={selected.id} onClose={close} />}
      {selected?.kind === "list" && <ListingEditor id={selected.id} onClose={close} />}
      {selected?.kind === "cancel" && <CancelListing id={selected.id} onClose={close} />}
    </main>
  );
}
