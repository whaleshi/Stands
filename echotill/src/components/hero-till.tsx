"use client";

import Link from "next/link";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { homeActivity, type MachineEvent, type TickerEvent } from "@/lib/home-activity";
import { deployment } from "@/lib/contracts";
import { formatMoney } from "@/lib/locale";
import { tillNumber } from "@/lib/market";
import { Icon, MorphIcon } from "./icons";
import { useApp } from "./providers";
import { ExplorerAddress } from "./ui";

const PAPER_INTERVAL = 4400;

function MachineReceipt({ event, side, animated }: { event: MachineEvent; side: "left" | "right"; animated: boolean }) {
  const { t } = useApp();
  const label = side === "left" ? t("Lit till", "已点亮")
    : event.kind === "purchase" ? t("Received", "新入手") : t("New till", "新机器");
  return (
    <div className={`hero-receipt hero-receipt-${side}${animated ? " paper-print" : ""}`} data-ui>
      <span className="paper-label">{label}</span>
      <strong>{tillNumber(event.till)}</strong>
      <ExplorerAddress address={event.owner} leading={2} className="paper-wallet" />
    </div>
  );
}

function ActivityTicker({ entries, playing, single }: { entries: TickerEvent[]; playing: boolean; single: boolean }) {
  const { locale, t } = useApp();
  const labels = { buy: t("Buy", "买入"), sell: t("Sell", "卖出"), burn: t("Burn", "销毁") };
  const scrolling = !single && entries.length > 1;
  const renderEntries = () => entries.map(({ id, kind, amount }) => (
    <li className="hero-screen-event" key={id}>
      <span data-kind={kind}>{labels[kind]}</span><span>{formatMoney(amount, locale, 2)} {deployment.tokenSymbol}</span>
    </li>
  ));

  return (
    <div className="hero-screen" role="region" aria-label={t(`Recent ${deployment.tokenSymbol} activity`, `近期 ${deployment.tokenSymbol} 动态`)} data-ui>
      {entries.length ? (
        <div key={entries[0].id} className={"hero-tape" + (scrolling ? " hero-tape-scroll" : "")}
          style={{ animationDuration: `${entries.length * 2.4}s`, animationPlayState: playing ? "running" : "paused" }}>
          <ul className="hero-tape-line">{renderEntries()}</ul>
          {scrolling && <ul className="hero-tape-line" aria-hidden="true">{renderEntries()}</ul>}
        </div>
      ) : <span>{t("No activity yet", "暂无动态")}</span>}
    </div>
  );
}

export function HeroTill() {
  const { state, t } = useApp();
  const { activity, trades } = state;
  const { arrivals, lit, ticker } = useMemo(() => homeActivity({ activity, trades }), [activity, trades]);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [paper, setPaper] = useState({ head: 0, offset: 0 });
  const [tape, setTape] = useState({ head: 0, offset: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const paperHead = arrivals[0]?.id ?? 0;
  const tapeHead = ticker[0]?.id ?? 0;
  const paperOffset = paper.head === paperHead ? paper.offset : 0;
  const tapeOffset = tape.head === tapeHead ? tape.offset : 0;
  const arrival = arrivals.at(paperOffset % Math.max(1, arrivals.length));
  const light = lit.at(paperOffset % Math.max(1, lit.length));
  const tapeEntry = ticker.at(tapeOffset % Math.max(1, ticker.length));
  const playing = !paused && !reduced;
  const hasActivity = Boolean(arrival || light || tapeEntry);
  const description = t(
    "Light to share HYPE. Earn on first and repeat referral buys.",
    "点亮分 HYPE，分享链接赚首单和复购佣金。",
  );
  const characters = Array.from(description);
  const advancePaper = useCallback(() => setPaper((current) => ({
    head: paperHead,
    offset: current.head === paperHead ? current.offset + 1 : 1,
  })), [paperHead]);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(preference.matches);
    sync();
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!playing || arrivals.length < 2) return;
    const timer = window.setInterval(() => {
      if (!stage.current?.querySelector(".hero-receipt:is(:hover, :focus-within)")) advancePaper();
    }, PAPER_INTERVAL);
    return () => window.clearInterval(timer);
  }, [advancePaper, arrivals.length, playing]);

  const control = reduced ? t("Next activity", "下一条动态") : playing ? t("Pause activity", "暂停动态") : t("Play activity", "播放动态");
  const handleControl = () => {
    if (reduced) {
      advancePaper();
      setTape({ head: tapeHead, offset: tapeOffset + 1 });
    } else setPaused((value) => !value);
  };

  return (
    <section className="hero" aria-labelledby="hero-title">
      <h1 id="hero-title" className="sr-only">Echotill</h1>
      <div className="page-width hero-inner">
        <div className="hero-stage enter" ref={stage}>
          <div className="hero-artwork">
            <img className="hero-photo" src="/images/till-studio.webp" srcSet="/images/till-small.webp 520w, /images/till-studio.webp 1200w" sizes="(max-width: 680px) 116vw, (max-width: 900px) 560px, 790px" width="1200" height="1200" alt={t("Silver Echotill register with an amber indicator", "带橙色指示灯的银白色 Echotill 收银台")} fetchPriority="high" />
            <ActivityTicker entries={reduced && tapeEntry ? [tapeEntry] : ticker} playing={playing} single={reduced} />
            {light && <MachineReceipt key={`lit-${light.id}`} event={light} side="left" animated={playing} />}
            {arrival && <MachineReceipt key={`arrived-${arrival.id}`} event={arrival} side="right" animated={playing} />}
          </div>
        </div>
        <div className="hero-caption enter">
          <p className="hero-description">
            <span className="sr-only">{description}</span>
            <span key={description} aria-hidden="true" style={{ "--typing-step": `${850 / characters.length}ms` } as CSSProperties}>
              {characters.map((character, index) => (
                <span className="hero-description-character" key={index} style={{ "--typing-index": index } as CSSProperties}>
                  {character}
                </span>
              ))}
            </span>
          </p>
          <div className="hero-controls">
            <Link href="/swap" className="button primary hero-cta">{t("Open Swap", "打开交易")}<Icon name="arrow" size={19} /></Link>
            {hasActivity && <button type="button" className="hero-activity-control" onClick={handleControl}>
              <MorphIcon name={reduced ? "right" : playing ? "pause" : "play"} size={16} />{control}
            </button>}
          </div>
        </div>
      </div>
    </section>
  );
}
