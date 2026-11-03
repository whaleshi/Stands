import { useEffect, useMemo, useState } from "react";
import { Liveline } from "liveline";
import { useReducedMotion } from "motion/react";
import { ChartNoAxesCombined, ChartCandlestick } from "lucide-react";
import { MorphIcon } from "../ui/icons";
import BrandState from "../ui/BrandState";
import { useI18n } from "../../hooks/useI18n";
import { usdCompact, usdPrice } from "../../lib/market";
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
  history,
  volumeHistory,
  frozen = false,
  contextLabel,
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
  history?: { time: number; value: number }[];
  volumeHistory?: { time: number; value: number }[];
  frozen?: boolean;
  contextLabel?: string;
}) {
  // Scale tiny USD prices for chart geometry; every visible value converts back to USD.
  const chartBase = base * 1e9;
  const reduced = useReducedMotion();
  const { t, language } = useI18n();
  // Liveline uses a wall-clock viewport. Render a frozen historical snapshot
  // in that viewport, while its labels retain the original source timestamps.
  const historyOffset = useMemo(() => frozen && history?.length ? Math.floor(Date.now() / 1000) - history.at(-1)!.time : 0, [frozen, history]);
  const [paused, setPaused] = useState(false);
  const [line, setLine] = useState(defaultLine);
  const [window, setWindow] = useState(1800);
  const [points, setPoints] = useState(() => {
    if (empty) return [];
    if (history) return history.map(point => ({ time: point.time + historyOffset, value: point.value * 1e9 }));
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
    if (paused || reduced || empty || frozen) return;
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
  }, [paused, reduced, empty, chartBase, frozen]);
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
  const visibleVolumes = (volumeHistory || []).filter(point => point.time > (volumeHistory?.at(-1)?.time || 0) - window);
  const maxVolume = Math.max(1, ...visibleVolumes.map(point => point.value));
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
          paused={paused || !!reduced || frozen}
          pulse={!reduced}
          formatValue={(v) => usdPrice(v / 1e9)}
          formatTime={(t) =>
            new Date((t - historyOffset) * 1000).toLocaleTimeString(language === "zh" ? "zh-CN" : "en-US", {
              hour: "2-digit",
              minute: "2-digit",
            })
          }
        />}
        {empty && (
          <div className="chart-empty-state">
            <BrandState compact title={emptyTitle || t("暂无行情", "No market data")}/>
          </div>
        )}
      </div>
      {!!visibleVolumes.length && !empty && <div className="chart-volume-history"><div><span>{t("成交量 · USD", "Volume · USD")}</span><b>{usdCompact(visibleVolumes.reduce((sum, point) => sum + point.value, 0))}</b></div><svg viewBox="0 0 600 44" preserveAspectRatio="none" role="img" aria-label={t("当前图表区间成交量", "Volume in the chart window")}>{visibleVolumes.map((point, i) => <rect key={point.time} x={i / visibleVolumes.length * 600} y={44 - point.value / maxVolume * 40} width={Math.max(1, 600 / visibleVolumes.length * .65)} height={Math.max(1, point.value / maxVolume * 40)}/>)}</svg></div>}
      <div className="chart-bottom">
        <span className="chart-status">
          <i className={paused ? "dot paused" : "dot"} />
          {contextLabel || <>{symbol} / HYPE · Tax {buyTax}% {t("买入", "Buy")} · {sellTax}% {t("卖出", "Sell")}</>}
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
