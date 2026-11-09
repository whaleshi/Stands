"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { dateLabel, formatCount } from "@/lib/locale";
import { listingOf, shortWallet, tillNumber, tillStats } from "@/lib/market";
import { EDITIONS, editionOf, type Edition } from "@/lib/rarity";
import { useApp } from "./providers";
import { Balance, EditionBadge, Empty, PageHeading, TillImage } from "./ui";
import { BuyTill } from "./till-actions";
import { Icon } from "./icons";

export function Marketplace({ initialEdition = "all" }: { initialEdition?: Edition["key"] | "all" }) {
  const { t, locale, state, now, market, marketError } = useApp();
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("price");
  const [editionFilter, setEditionFilter] = useState(initialEdition);
  const listings = useMemo(() => Object.values(state.listings).flatMap((item) => {
    const valid = listingOf(state, item.id, now);
    return valid ? [{ listing: valid, stats: tillStats(state, item.id, now) }] : [];
  }), [state, now]);
  const term = filter.trim().replace(/^#/, "").replace(/^0+(?=\d)/, "");
  const visible = listings.filter(({ listing }) => (
    (!term || String(listing.id).includes(term)) && (editionFilter === "all" || editionOf(listing.id).key === editionFilter)
  )).sort((a, b) => {
    const difference = sort === "price" ? a.listing.price - b.listing.price : b.stats.commission - a.stats.commission;
    return difference === 0n ? a.listing.id - b.listing.id : difference < 0n ? -1 : 1;
  });
  return (
    <main id="main" className="page-width app-page page-market">
      <PageHeading title={t("Machine market", "机器市场")} />
      <div className="market-tools" data-ui>
        <span>{market ? formatCount(visible.length, locale) + " " + t("listings", "笔挂单") : "–"}</span>
        <div>
          <label className="search-field"><Icon name="search" size={17} /><input type="search" inputMode="numeric" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={t("Find till #", "查找机器编号")} aria-label={t("Find by till number", "按机器编号查找")} /></label>
          <label className="market-select">
            <span className="sr-only">{t("Filter by rarity", "按稀有度筛选")}</span>
            <select className="field-input" id="market-edition" value={editionFilter} onChange={(event) => setEditionFilter(event.target.value as typeof editionFilter)}>
              <option value="all">{t("All rarities", "全部稀有度")}</option>
              {EDITIONS.map((edition) => <option key={edition.key} value={edition.key}>{t(edition.rarity[0], edition.rarity[1])}</option>)}
            </select>
            <Icon name="chevron" size={16} />
          </label>
          <label className="market-select">
            <span className="sr-only">{t("Sort listings", "挂单排序")}</span>
            <select className="field-input" id="market-sort" value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="price">{t("Lowest price", "售价从低到高")}</option>
              <option value="earnings">{t("Most 30d earnings", "近 30 天佣金最高")}</option>
            </select>
            <Icon name="chevron" size={16} />
          </label>
        </div>
      </div>
      {visible.length ? (
        <div className="market-grid" data-ui>
          {visible.map(({ listing, stats }) => (
            <article className="panel market-card" key={listing.id}>
              <Link href={"/m/" + listing.id} className="market-image" aria-label={t("View till ", "查看机器 ") + tillNumber(listing.id)}><TillImage id={listing.id} /></Link>
              <div className="market-card-body">
                <div className="market-card-title"><h2><Link href={"/m/" + listing.id}>{t("Till", "机器")} {tillNumber(listing.id)}</Link></h2><EditionBadge edition={editionOf(listing.id)} /></div>
                <dl className="quote-summary">
                  <div><dt>{t("Seller", "卖家")}</dt><dd title={listing.seller}>{shortWallet(listing.seller)}</dd></div>
                  <div><dt>{t("Active buyers", "有效买家")}</dt><dd>{formatCount(stats.active.length, locale)}</dd></div>
                  <div><dt>{t("30d commissions", "近 30 天佣金")}</dt><dd><Balance amount={stats.commission} /></dd></div>
                  <div><dt>{t("Listing expires", "挂单到期")}</dt><dd>{dateLabel(listing.expires, locale)}</dd></div>
                </dl>
                <div className="market-price"><span>{t("Asking price", "挂牌价")}</span><strong><Balance amount={listing.price} /></strong></div>
                <BuyTill listing={listing} />
              </div>
            </article>
          ))}
        </div>
      ) : <div className="panel"><Empty title={market ? t("No matching tills", "没有符合条件的机器") : marketError ? t("Elysium data unavailable", "暂时无法读取 Elysium 数据") : t("Syncing Elysium", "正在同步 Elysium")} detail={market ? t("Try another till number or check back for new listings.", "可尝试其他机器编号，或稍后查看新挂单。") : t("Listings come from the market contract.", "挂单以市场合约记录为准。")}>{market && (filter || editionFilter !== "all") && <button className="button secondary" type="button" onClick={() => { setFilter(""); setEditionFilter("all"); }}>{t("Clear filters", "清除筛选")}</button>}</Empty></div>}
    </main>
  );
}
