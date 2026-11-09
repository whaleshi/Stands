"use client";

import { useEffect, useMemo, useState } from "react";
import { Liveline, type CandlePoint, type LivelinePoint } from "liveline";
import { useReducedMotion } from "motion/react";
import { CHART_SCALE, RANGES, toChart, type Range } from "@/lib/chart-data";
import { INITIAL_SUPPLY, numeric, spot } from "@/lib/market";
import { deployment } from "@/lib/contracts";
import { formatCount, formatMoney, timeLabel } from "@/lib/locale";
import { useApp } from "./providers";
import { Icon } from "./icons";
import { TokenIcon } from "./ui";

function SparseChart({ candles, line, range, now, narrow, lineMode, formatTime }: {
  candles: CandlePoint[]; line: LivelinePoint[]; range: Range; now: number; narrow: boolean;
  lineMode: boolean; formatTime: (time: number) => string;
}) {
  const width = narrow ? 360 : 640;
  const height = narrow ? 191 : 260;
  const left = 3, right = width - 64, top = 16, bottom = height - 24;
  const high = Math.max(...candles.map((candle) => candle.high));
  const low = Math.min(...candles.map((candle) => candle.low));
  const padding = Math.max((high - low) * 0.12, high * 0.0005);
  const ceiling = high + padding;
  const span = ceiling - (low - padding);
  const y = (price: number) => top + (ceiling - price) / span * (bottom - top);
  const start = now - range.seconds;
  const x = (time: number) => left + (time - start) / range.seconds * (right - left);
  const bodyWidth = Math.max(3, (right - left) * range.interval / range.seconds * 0.65);
  const lastPoint = line.at(-1);
  const label = (price: number) => (price / CHART_SCALE).toFixed(6);

  return (
    <svg className="sparse-chart" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((step) => {
        const price = ceiling - span * step / 4;
        const level = y(price);
        return <g key={step}>
          <path d={`M${left} ${level}H${right}`} stroke="var(--line)" strokeDasharray="2 3" />
          <text x={right + 7} y={level} dominantBaseline="middle">{label(price)}</text>
        </g>;
      })}
      {[start, start + range.seconds / 2, now].map((time, index) => (
        <text key={time} x={x(time)} y={height - 5} textAnchor={index === 0 ? "start" : index === 2 ? "end" : "middle"}>{formatTime(time)}</text>
      ))}
      {lineMode ? <g fill="#a95017">
        {line.length > 1 && <polyline fill="none" stroke="#a95017" strokeWidth={2} points={line.map(({ time, value }) => `${x(time)},${y(value)}`).join(" ")} />}
        {lastPoint && <circle cx={x(lastPoint.time)} cy={y(lastPoint.value)} r={3} />}
      </g> : <g className="sparse-candles">
        {candles.map((candle) => {
          const center = Math.max(left + bodyWidth / 2, Math.min(right - bodyWidth / 2, x(candle.time + range.interval / 2)));
          const color = candle.close >= candle.open ? "var(--up)" : "var(--down)";
          return <g key={candle.time}>
            <title>{formatTime(candle.time)} · O {label(candle.open)} · H {label(candle.high)} · L {label(candle.low)} · C {label(candle.close)}</title>
            <path d={`M${center} ${y(candle.high)}V${y(candle.low)}`} stroke={color} />
            <rect x={center - bodyWidth / 2} y={y(Math.max(candle.open, candle.close))} width={bodyWidth}
              height={Math.max(1.5, Math.abs(y(candle.open) - y(candle.close)))} fill={color} />
          </g>;
        })}
      </g>}
    </svg>
  );
}

export function MarketChart() {
  const { state, now, t, locale, market, marketError } = useApp();
  const [lineMode, setLineMode] = useState(false);
  const [range, setRange] = useState<Range>(RANGES[1]);
  const [narrow, setNarrow] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    const query = window.matchMedia("(max-width: 640px)");
    const sync = () => setNarrow(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const chart = useMemo(() => toChart(state.trades, range, now), [state.trades, range, now]);
  const candles = chart.live ? [...chart.candles, chart.live] : chart.candles;
  const price = state.pool.sqrt ? spot(state.pool) : undefined;
  const volume = useMemo(() => state.trades.reduce((total, trade) => (
    trade.time >= now - 86_400 ? total + trade.hype + (trade.side === "sell" ? trade.fee : 0n) : total
  ), 0n), [state.trades, now]);
  const timeRange = range.key === "1H" ? t("1h", "1 小时") : range.key === "4H" ? t("4h", "4 小时") : t("24h", "24 小时");
  const priceText = price?.toFixed(6) ?? "–";
  const change = chart.change;
  const priceChange = change === undefined ? "–" : (change > 0 ? "+" : "") + change.toFixed(2) + "%";
  const empty = marketError ? t("Elysium data unavailable", "暂时无法读取 Elysium 数据")
    : !market ? t("Syncing Elysium", "正在同步 Elysium")
      : t("No trades in this window", "该时段暂无成交");

  return (
    <section className="panel market-chart" aria-labelledby="chart-title" data-ui>
      <div className="chart-heading">
        <div>
          <h2 id="chart-title"><TokenIcon symbol="ECHO" size={24} />{deployment.tokenSymbol} <span className="muted">/</span> HYPE</h2>
          <div className="chart-price"><strong>{priceText}</strong><span>HYPE</span></div>
        </div>
        <div className="chart-change">
          <span className={(change ?? 0) > 0.0001 ? "positive" : (change ?? 0) < -0.0001 ? "negative" : "muted"}>{priceChange}</span>
          <span>{timeRange}</span>
        </div>
      </div>

      <div className="chart-toolbar">
        <div className="segmented compact" role="group" aria-label={t("Chart range", "K 线时间范围")}>
          {RANGES.map((item, i) => (
            <button type="button" key={item.key} aria-pressed={range.key === item.key} onClick={() => setRange(item)}>{locale === "zh" ? ["1时", "4时", "1天"][i] : item.key}</button>
          ))}
        </div>
        <div className="chart-controls">
          <div className="segmented compact" role="group" aria-label={t("Chart type", "图表类型")}>
            <button type="button" aria-label={t("Candlesticks", "K 线")} title={t("Candlesticks", "K 线")} aria-pressed={!lineMode} onClick={() => setLineMode(false)}><Icon name="candle" size={16} /></button>
            <button type="button" aria-label={t("Line chart", "折线图")} title={t("Line chart", "折线图")} aria-pressed={lineMode} onClick={() => setLineMode(true)}><Icon name="line" size={16} /></button>
          </div>
        </div>
      </div>

      <div className="chart-canvas" role="img" aria-label={deployment.tokenSymbol + t(" price in HYPE over ", " 价格走势，范围 ") + timeRange + ". " + priceText + " HYPE"}>
        {chart.candles.length >= 2 ? <Liveline
          key={reduce ? String(lineMode) : "echotill"}
          data={chart.line} value={chart.value}
          mode="candle" candles={chart.candles} liveCandle={chart.live} candleWidth={range.interval}
          lineMode={lineMode} lineData={chart.line} lineValue={chart.value}
          window={range.seconds} color="#a95017" theme="light" fill={false} badge={false}
          momentum={false} pulse={!reduce} lerpSpeed={reduce ? 1 : 0.12}
          formatValue={(value) => (value / CHART_SCALE).toFixed(5)} formatTime={(time) => timeLabel(time, locale)}
          emptyText={t("Waiting for trades", "等待成交记录")}
          padding={{ left: 2, right: narrow ? 58 : 70, top: 18, bottom: 25 }}
        /> : candles.length ? (
          // Liveline 0.0.7 requires two closed bars, even when a live bar is present.
          <SparseChart candles={candles} line={chart.line} range={range} now={now} narrow={narrow} lineMode={lineMode}
            formatTime={(time) => timeLabel(time, locale)} />
        ) : <p className="panel-empty">{empty}</p>}
      </div>
      <dl className="chart-metrics">
        <div><dt>{t("24h volume", "24 小时成交额")}</dt><dd>{market ? formatMoney(volume, locale, 2) : "–"} <span>HYPE</span></dd></div>
        <div><dt>{t("FDV", "完全稀释估值")}</dt><dd>{price === undefined ? "–" : formatCount(Math.round(price * numeric(INITIAL_SUPPLY)), locale)} <span>HYPE</span></dd></div>
        <div><dt>{t("HYPE in pool", "池内 HYPE")}</dt><dd>{market ? formatMoney(state.pool.hype, locale, 2) : "–"} <span>HYPE</span></dd></div>
      </dl>
    </section>
  );
}
