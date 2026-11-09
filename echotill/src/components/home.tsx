"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef } from "react";
import { homeTotals } from "@/lib/home-activity";
import { deployment } from "@/lib/contracts";
import { formatCount, formatMoney } from "@/lib/locale";
import { COLLECTION_SIZE, DAY, TERM, raw, type MarketState } from "@/lib/market";
import { HeroTill } from "./hero-till";
import { Icon } from "./icons";
import { useApp } from "./providers";

const lampColumns = 128;
const lampPitch = 5;
const lampSize = 3;
const lampWidth = lampColumns * lampPitch;
const lampHeight = COLLECTION_SIZE / lampColumns * lampPitch;

function TillLights({ tills }: { tills: MarketState["tills"] }) {
  const patternId = useId();
  const litPath = useMemo(() => Object.values(tills).map(({ id }) => {
    // An odd stride distributes consecutive serials across all 4,096 cells.
    const cell = ((id - 1) * 1597) % COLLECTION_SIZE;
    const x = (cell % lampColumns) * lampPitch + 1;
    const y = Math.floor(cell / lampColumns) * lampPitch + 1;
    return `M${x} ${y}h${lampSize}v${lampSize}h-${lampSize}z`;
  }).join(""), [tills]);

  return (
    <svg className="ledger-lights" viewBox={`0 0 ${lampWidth} ${lampHeight}`} aria-hidden="true" focusable="false">
      <defs>
        <pattern id={patternId} width={lampPitch} height={lampPitch} patternUnits="userSpaceOnUse">
          <rect x="1" y="1" width={lampSize} height={lampSize} className="ledger-light-off" />
        </pattern>
      </defs>
      <rect width={lampWidth} height={lampHeight} fill={`url(#${patternId})`} />
      <path d={litPath} className="ledger-light-on" />
    </svg>
  );
}

export function Home() {
  const { t, locale, state, market, marketError } = useApp();
  const main = useRef<HTMLElement>(null);
  const totals = useMemo(() => homeTotals(state), [state]);
  const supply = formatCount(COLLECTION_SIZE, locale);
  const lit = market ? formatCount(totals.lit, locale) : "–";
  const unlit = formatCount(COLLECTION_SIZE - totals.lit, locale);
  const ledgerDetails = [
    { label: t("Shared rewards", "公共奖励"), value: formatMoney(totals.sharedRewards, locale), unit: "HYPE" },
    { label: t("Referral rewards", "邀请奖励"), value: formatMoney(totals.referralRewards, locale), unit: "HYPE" },
    { label: t("Total volume", "累计成交额"), value: formatMoney(totals.volume, locale, 2), unit: "HYPE" },
    { label: t("Attributed repeat buys", "归属复购笔数"), value: formatCount(totals.repeatBuys, locale) },
  ];

  useEffect(() => {
    if (!main.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) {
        entry.target.classList.add("arrived");
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.14 });
    main.current.querySelectorAll("[data-reveal]").forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  const threshold = market && raw(market.status.referralMinimum) + "\u00a0HYPE";
  const days = TERM / DAY;
  const playSteps = [
    {
      href: "/swap",
      title: t(`Buy ${deployment.tokenSymbol}`, `买入 ${deployment.tokenSymbol}`),
      text: t("Use “Buy enough to light” in Swap to get a quote for your first till.", `在交易页用「买够点亮」查看补足 1 枚 ${deployment.tokenSymbol} 的报价。`),
    },
    {
      href: "/desk",
      title: t("Light a till", "点亮机器"),
      text: t(`Burn 1 ${deployment.tokenSymbol} in My Tills to light your own numbered till.`, `在「我的机器」销毁 1 枚 ${deployment.tokenSymbol}，点亮一台编号机器。`),
    },
    {
      href: "#rewards-title",
      title: t("Earn HYPE", "赚取 HYPE"),
      text: t("Your rewards go into the ledger in My Tills, ready to claim.", "奖励记入账本，在「我的机器」领取 HYPE。"),
    },
  ];
  const rewards = [
    {
      key: "shared",
      title: t("Shared rewards", "公共奖励"),
      text: t(
        "Lit tills share a portion of each Echotill trade, weighted by edition.",
        "官网买卖划出部分 HYPE，按机型权重分给所有亮机。",
      ),
      ratesLabel: t("Share of trade value contributed to shared rewards", "划入公共奖励的交易金额比例"),
      rates: [
        [t("Attributed buys", "归属买入"), "1.2%"],
        [t("Regular buys or sells", "普通买入或卖出"), "2.2%"],
      ],
    },
    {
      key: "invitation",
      title: t("Referral rewards", "邀请奖励"),
      text: t(
        `A qualifying first buy via your link starts a ${days}-day window. ${threshold ? `The minimum is ${threshold} before fees. ` : ""}Repeat buys from that wallet credit your till.`,
        `分享机器链接。首笔合格买入${threshold ? `扣费前满 ${threshold}，` : ""}开启 ${days}\u00a0天归属。同钱包期内复购，佣金仍记给原机器。`,
      ),
      ratesLabel: t("Rewards on each attributed buy", "每笔归属买入的奖励"),
      rates: [
        [t("Till owner’s commission", "机主佣金"), "0.8%"],
        [t("Buyer cashback", "买家返现"), "0.2%"],
      ],
    },
  ];

  return (
    <main id="main" className="home" ref={main}>
      <HeroTill />

      <section className="home-ledger" aria-labelledby="ledger-title">
        <div className="page-width home-ledger-inner">
          <div className="ledger-overview">
            <header className="ledger-credit" data-reveal>
              <h2 id="ledger-title">{t("Total rewards credited", "全站累计入账奖励")}</h2>
              <p className="ledger-credit-value"><span>{market ? formatMoney(totals.totalRewards, locale) : "–"}</span> <small>HYPE</small></p>
            </header>
            <figure className="ledger-machines" data-ui data-reveal>
              <figcaption className="ledger-machine-heading">
                <h3>{t("Tills lit", "已点亮机器")}</h3>
                <p className="ledger-machine-count">{lit} <small>/ {supply}</small></p>
              </figcaption>
              <TillLights tills={state.tills} />
              <div className="ledger-machine-notes">
                <span>{t("One dot per serial", "每格对应一个机器编号")}</span>
                <span>{market ? t(`${unlit} unlit serials`, `${unlit} 个未点亮编号`)
                  : marketError ? t("Elysium data unavailable", "暂时无法读取 Elysium 数据") : t("Syncing Elysium", "正在同步 Elysium")}</span>
              </div>
            </figure>
          </div>
          <dl className="ledger-summary" data-ui data-reveal>
            {ledgerDetails.map(({ label, value, unit }) => (
              <div key={label}><dt>{label}</dt><dd>{market ? value : "–"}{unit && <> <small>{unit}</small></>}</dd></div>
            ))}
          </dl>
        </div>
      </section>

      <section className="home-rewards page-width" aria-labelledby="play-title">
        <div className="home-play">
          <h2 id="play-title" data-reveal>
            <span>{t("Light your", "点亮你的")}</span>{" "}<span>{t("first till", "第一台机器")}</span>
          </h2>
          <ol className="home-play-steps" data-ui role="list">
            {playSteps.map((step, index) => (
              <li key={step.href} data-reveal>
                <Link className="home-play-step" href={step.href} aria-labelledby={`play-step-${index + 1}`}>
                  <div>
                    <h3 id={`play-step-${index + 1}`}>{step.title}</h3>
                    <p>{step.text}</p>
                  </div>
                  <span className="play-step-arrow"><Icon name="arrow" size={20} /></span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
        <div className="home-earnings" data-ui>
          <div className="reward-printer" aria-hidden="true" />
          <div className="reward-receipt" data-reveal>
            <h3 className="home-reward-title" id="rewards-title">{t("Two ways to earn HYPE", "两种方式赚 HYPE")}</h3>
            {rewards.map((reward) => (
              <article className="reward-path" key={reward.key}>
                <div>
                  <h4>{reward.title}</h4>
                  <p>{reward.text}</p>
                </div>
                <dl className="reward-rates" aria-label={reward.ratesLabel}>
                  {reward.rates.map(([label, rate]) => <div key={label}><dt>{label}</dt><dd>{rate}</dd></div>)}
                </dl>
              </article>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
