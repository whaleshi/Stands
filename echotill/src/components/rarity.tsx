"use client";

import Link from "next/link";
import { formatCount, localeTag } from "@/lib/locale";
import { COLLECTION_SIZE, EDITIONS, editionCounts, formatEditionWeight } from "@/lib/rarity";
import { useApp } from "./providers";
import { EditionBadge, PageHeading, TillImage } from "./ui";
import { Icon } from "./icons";

export function Rarity() {
  const { locale, state, market, t } = useApp();
  const ids = Object.values(state.tills).map((till) => till.id);
  const counts = editionCounts(ids);
  const unlit = COLLECTION_SIZE - ids.length;
  const percent = new Intl.NumberFormat(localeTag(locale), { style: "percent", maximumFractionDigits: 2 });

  return (
    <main id="main" className="page-width app-page page-rarity">
      <PageHeading title={t("Rarity", "稀有度")} />
      <dl className="panel collection-summary" data-ui>
        <div><dt>{t("Collection size", "系列总量")}</dt><dd>{formatCount(COLLECTION_SIZE, locale)}</dd></div>
        <div><dt>{t("Tills lit", "已点亮")}</dt><dd>{market ? formatCount(ids.length, locale) : "–"}</dd></div>
        <div><dt>{t("Unlit till numbers", "未点亮编号")}</dt><dd>{market ? formatCount(unlit, locale) : "–"}</dd></div>
      </dl>
      <section aria-labelledby="edition-title" className="rarity-catalogue">
        <div className="panel-heading rarity-heading"><h2 id="edition-title">{t("Register editions", "机型图鉴")}</h2><Link href="/market" className="text-link">{t("Open market", "打开市场")}<Icon name="arrow" size={16} /></Link></div>
        <div className="rarity-grid" data-ui>
          {EDITIONS.map((edition) => {
            const lit = counts.get(edition.key) ?? 0;
            const remaining = edition.supply - lit;
            return (
              <article className="panel edition-card" data-edition={edition.key} key={edition.key}>
                <TillImage edition={edition} />
                <div className="edition-card-body">
                  <div className="edition-card-heading">
                    <div><h3>{t(edition.name[0], edition.name[1])}</h3><EditionBadge edition={edition} /></div>
                    <dl className="edition-weight"><dt>{t("Weight", "权重")}</dt><dd>{formatEditionWeight(edition)}</dd></dl>
                  </div>
                  <dl className="quote-summary">
                    <div><dt>{t("Supply cap", "发行上限")}</dt><dd>{formatCount(edition.supply, locale)}</dd></div>
                    <div><dt>{t("Lit", "已点亮")}</dt><dd>{market ? formatCount(lit, locale) : "–"}</dd></div>
                    <div><dt>{t("Unlit", "未点亮")}</dt><dd>{market ? formatCount(remaining, locale) : "–"}</dd></div>
                    <div><dt>{t("Unlit share", "剩余占比")}</dt><dd>{market && unlit ? percent.format(remaining / unlit) : "–"}</dd></div>
                  </dl>
                  <Link className="text-link edition-market-link" href={"/market?edition=" + edition.key}>{t("View listings", "查看挂单")}<Icon name="arrow" size={15} /></Link>
                </div>
              </article>
            );
          })}
        </div>
        <p className="rarity-note">{t("Each till number has a fixed edition. Unlit share is the edition’s share of all unlit numbers. A lit till earns shared HYPE in proportion to its weight among all lit tills.", "每个机器编号对应固定机型。剩余占比是该机型未点亮数量占全部未点亮编号的比例。每台亮机按自身权重占全部亮机总权重的比例分得公共 HYPE 奖励。")}</p>
      </section>
    </main>
  );
}
