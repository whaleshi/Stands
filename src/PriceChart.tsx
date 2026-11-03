import { useEffect, useMemo, useState } from "react";
import { Liveline } from "liveline";
import { useReducedMotion } from "motion/react";
import { ChartNoAxesCombined, ChartCandlestick } from "lucide-react";
import { MorphIcon } from "./icons";
import BrandState from "./BrandState";
import { useI18n } from "./i18n";
import { usdPrice } from "./market";
export default function PriceChart({
  base,
  symbol,
  buyTax,
  sellTax,
  theme,
  createdAt,
  empty = false,
  emptyTitle,
  defaultLine = true,
}: {
  base: number;
  symbol: string;
  buyTax: number;
  sellTax: number;
  theme: "light" | "dark";
  createdAt: number;
  empty?: boolean;
  emptyTitle?: string;
  defaultLine?: boolean;
}) {
  // Scale tiny USD prices for chart geometry; every visible value converts back to USD.
  const chartBase = base * 1e9;
  const reduced = useReducedMotion();
  const { t, language } = useI18n();
  const [paused, setPaused] = useState(false);
  const [line, setLine] = useState(defaultLine);
  const [window, setWindow] = useState(1800);
  const [points, setPoints] = useState(() => {
    if (empty) return [];
    const now = Math.floor(Date.now() / 1000);
    const length = Math.min(361, Math.max(1, Math.floor((Date.now() - createdAt) / 60000) + 1));
    return Array.from({ length }, (_, i) => ({
      time: now - (length - 1 - i) * 60,
      value:
        chartBase *
        (length === 1 ? 1 : 0.76 +
          (0.24 * i) / Math.max(1, length - 1) +
          Math.sin((Math.PI * i) / Math.max(1, length - 1)) *
            (0.025 * Math.sin(i * 0.17) + 0.012 * Math.sin(i * 0.73))),
    }));
  });
  useEffect(() => {
    if (paused || reduced || empty) return;
    const id = setInterval(() => {
      setPoints((p) =>
        [
          ...p,
          {
            time: Math.floor(Date.now() / 1000),
            value: chartBase,
          },
        ].slice(-600),
      );
    }, 2000);
    return () => clearInterval(id);
  }, [paused, reduced, empty, chartBase]);
  const candles = useMemo(() => {
    const bars = new Map<
      number,
      { time: number; open: number; high: number; low: number; close: number }
    >();
    for (const p of points) {
      const time = Math.floor(p.time / 120) * 120;
      const b = bars.get(time);
      if (b) {
        b.high = Math.max(b.high, p.value);
        b.low = Math.min(b.low, p.value);
        b.close = p.value;
      } else
        bars.set(time, {
          time,
          open: p.value,
          high: p.value,
          low: p.value,
          close: p.value,
        });
    }
    return [...bars.values()];
  }, [points]);
  const live = candles.at(-1);
  const value = points.at(-1)?.value || 0;
  return (
    <section className="chart-panel">
      <div className="chart-toolbar">
        <span>
          {t("价格", "Price")} <span className="muted">· USD</span>
        </span>
        <div className="chart-controls">
          <button
            className={line ? "selected" : ""}
            aria-label={t("切换折线图", "Line chart")}
            aria-pressed={line}
            onClick={() => setLine(true)}
          >
            <ChartNoAxesCombined size={18} />
          </button>
          <button
            className={!line ? "selected" : ""}
            aria-label={t("切换 K 线图", "Candlestick chart")}
            aria-pressed={!line}
            onClick={() => setLine(false)}
          >
            <ChartCandlestick size={18} />
          </button>
          <button
            aria-label={paused ? t("恢复行情", "Resume chart") : t("暂停行情", "Pause chart")}
            aria-pressed={paused}
            onClick={() => setPaused(!paused)}
          >
            <MorphIcon shape={paused ? "play" : "pause"} size={17} />
          </button>
        </div>
      </div>
      <div className="chart-canvas" data-empty={empty || undefined}>
        {!empty && <Liveline
          padding={{ right: 104 }}
          data={empty ? [] : points}
          value={value}
          emptyText=""
          theme={theme}
          color={theme === "light" ? "#3271c8" : "#80b7ff"}
          mode="candle"
          lineMode={line}
          lineData={empty ? [] : points}
          lineValue={value}
          candles={empty ? [] : candles.slice(0, -1)}
          liveCandle={empty ? undefined : live}
          candleWidth={120}
          window={window}
          showValue={false}
          grid={true}
          fill={false}
          momentum={false}
          badge={true}
          badgeVariant="minimal"
          scrub={!reduced}
          paused={paused || !!reduced}
          pulse={!reduced}
          formatValue={(v) => usdPrice(v / 1e9)}
          formatTime={(t) =>
            new Date(t * 1000).toLocaleTimeString(language === "zh" ? "zh-CN" : "en-US", {
              hour: "2-digit",
              minute: "2-digit",
            })
          }
        />}
        {empty && (
          <div className="chart-empty-state">
            <BrandState
              title={emptyTitle || t("还没有成交", "No trades yet")}

              compact
            />
          </div>
        )}
      </div>
      <div className="chart-bottom">
        <span className="chart-status">
          <i className={paused ? "dot paused" : "dot"} />
          {symbol} / HYPE · Tax {buyTax}% {t("买入", "Buy")} · {sellTax}% {t("卖出", "Sell")}
        </span>
        <div className="range">
          {[
            [1800, t("30分", "30m")],
            [3600, t("1时", "1h")],
            [21600, t("6时", "6h")],
            [86400, t("1天", "1d")],
          ].map(([sec, label]) => (
            <button
              key={sec}
              onClick={() => setWindow(Number(sec))}
              className={window === sec ? "active" : ""}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="sr-only">
        {t("当前价格", "Current price")} {empty ? "—" : usdPrice(value / 1e9)} USD
      </p>
    </section>
  );
}
