"use client";

import { useState } from "react";
import Link from "next/link";
import type { Hash } from "viem";
import { dateLabel, formatCount } from "@/lib/locale";
import { DAY, EXPLORER, listingOf, tillNumber, tillStats } from "@/lib/market";
import { editionOf, formatEditionWeight } from "@/lib/rarity";
import { tillSharedRewards } from "@/lib/shared-rewards";
import { useApp } from "./providers";
import { Balance, BackLink, EditionBadge, Empty, ExplorerAddress, PageHeading, TillImage } from "./ui";
import { BuyTill, ShareTill } from "./till-actions";
import { Icon } from "./icons";
import { TradeForm } from "./trade-form";
import { TradeLedger } from "./trade-ledger";

export function TillDetail({ id }: { id: number }) {
  const { t, locale, state, now, market, marketError } = useApp();
  const [share, setShare] = useState(false);
  const [receipt, setReceipt] = useState<Hash>();
  const till = state.tills[id];
  if (!market) return <main id="main" className="page-width app-page"><PageHeading title={marketError ? t("Elysium data unavailable", "暂时无法读取链上数据") : t("Syncing Elysium", "正在同步 Elysium")} /></main>;
  if (!till) return (
    <main id="main" className="page-width app-page">
      <BackLink href="/market" label={t("Market", "机器市场")} />
      <PageHeading title={t("Till unavailable", "机器不可用")} subtitle={t("This till number has yet to be lit.", "该编号的机器尚未点亮。")} />
      <div className="panel"><Empty title={t("Find another till", "查找其他机器")} detail={t("Browse lit tills and their buyer attribution in the market.", "前往市场查看亮机及其买家归属。")}><Link className="button primary" href="/market">{t("Open market", "打开市场")}<Icon name="arrow" /></Link></Empty></div>
    </main>
  );

  const listing = listingOf(state, id, now);
  const stats = tillStats(state, id, now);
  const shared = tillSharedRewards(state, id, market.status);
  const expiry = [
    { label: t("Within 7 days", "7 天内"), count: stats.active.filter((value) => value - now <= 7 * DAY).length },
    { label: t("8–14 days", "8 至 14 天"), count: stats.active.filter((value) => value - now > 7 * DAY && value - now <= 14 * DAY).length },
    { label: t("15–30 days", "15 至 30 天"), count: stats.active.filter((value) => value - now > 14 * DAY).length },
  ];
  return (
    <main id="main" className="page-width app-page page-till">
      <BackLink href="/market" label={t("Machine market", "机器市场")} />
      <PageHeading title={t("Till ", "机器 ") + tillNumber(id)} subtitle={t("A numbered Echotill register on Elysium.", "Elysium 上的独立编号 Echotill 收银台。")}
        actions={<button className="button secondary" type="button" onClick={() => setShare(true)}><Icon name="link" size={16} />{t("Share till", "分享机器")}</button>} />
      <div className="detail-grid">
        <div className="detail-left">
          <section className="panel till-object" data-ui aria-label={t("Till details", "机器资料")}>
            <TillImage id={id} eager />
            <dl className="till-object-meta">
              <div><dt>{t("Current owner", "当前机主")}</dt><dd><ExplorerAddress address={till.owner} /></dd></div>
              <div><dt>{t("Lit on", "点亮日期")}</dt><dd>{dateLabel(till.litAt, locale)}</dd></div>
              <div><dt>{t("Rarity", "稀有度")}</dt><dd><EditionBadge edition={editionOf(id)} full /></dd><dd className="till-reward-weight">{t("Reward weight", "奖励权重")} <strong>{formatEditionWeight(editionOf(id))}</strong></dd></div>
            </dl>
          </section>
          <section className="panel till-performance" data-ui>
            <div className="panel-heading"><h2>{t("Till performance", "机器表现")}</h2><span className="panel-meta">{t("Past 30 days", "近 30 天")}</span></div>
            <dl className="detail-metrics">
              <div><dt>{t("Attributed buy volume", "归属成交额")}</dt><dd><Balance amount={stats.volume} /></dd></div>
              <div><dt>{t("Commission generated", "已产生佣金")}</dt><dd><Balance amount={stats.commission} /></dd></div>
              <div><dt>{t("Returning buyers", "复购买家")}</dt><dd>{formatCount(stats.returning, locale)}</dd></div>
              <div><dt>{t("Active attribution", "有效归属")}</dt><dd>{formatCount(stats.active.length, locale)}</dd></div>
            </dl>
            <div className="detail-shared-rewards">
              <dl className="detail-metrics">
                <div><dt>{t("Shared rewards generated", "本机产生的公共奖励")}</dt><dd>{shared ? <Balance amount={shared.amount} digits={6} /> : "–"}</dd></div>
                <div><dt>{t("Current pool share", "当前公共奖励占比")}</dt><dd>{shared ? shared.weightPercent.toFixed(2) + "%" : "–"}</dd></div>
              </dl>
              <p>{shared ? t("Estimated from settled rewards and active weights. Claims are tracked by wallet.", "按已结算奖励和当时的亮机权重估算，领取金额以钱包收益账本为准。")
                : t("Waiting for this till to be included in the rewards ledger.", "等待这台机器计入奖励账本。")}</p>
            </div>
            <div className="expiry-block">
              <h3>{t("Remaining attribution", "剩余归属期")}</h3>
              <ul>{expiry.map(({ label, count }) => (
                <li key={label}><span>{label}</span><span className="expiry-track" aria-hidden="true"><span style={{ width: (stats.active.length ? count / stats.active.length * 100 : 0) + "%" }} /></span><strong>{count}</strong></li>
              ))}</ul>
            </div>
          </section>
        </div>
        <aside className="detail-order">
          <TradeForm candidate={id} onTrade={setReceipt} />
          {receipt && <div className="panel latest-receipt"><a className="text-link" href={EXPLORER + "/tx/" + receipt} target="_blank" rel="noreferrer">{t("View confirmed trade", "查看链上成交")}</a></div>}
          {listing && <section className="panel detail-sale" data-ui>
            <div className="panel-heading"><h2>{t("For sale", "在售")}</h2><span className="panel-meta">{t("Fixed price", "固定价")}</span></div>
            <strong className="listing-value"><Balance amount={listing.price} /></strong>
            <p>{t("Take over future commissions from active buyers.", "接手有效买家之后产生的佣金。")}</p>
            <BuyTill listing={listing} />
          </section>}
        </aside>
        <TradeLedger items={stats.trades.slice(-6).reverse()} till={id} />
      </div>
      {share && <ShareTill id={id} onClose={() => setShare(false)} />}
    </main>
  );
}
