import {ChartSkeleton} from "./MarketSkeleton";
import {continuousChartLine} from "../../lib/chart-line";
import {bn,sum} from "../../lib/number";
import { useEffect, useMemo, useState } from "react";
import { Liveline } from "liveline";
import { useReducedMotion } from "motion/react";
import { ChartNoAxesCombined, ChartCandlestick } from "lucide-react";
import { MorphIcon } from "../ui/icons";
import BrandState from "../ui/BrandState";
import { useI18n } from "../../hooks/useI18n";
import { useChartPan } from "../../hooks/useChartPan";
import { usdCompact, usdPrice } from "../../lib/market";
import { CHART_PADDING, type ChartBuyback } from "../../lib/chart-buybacks";
import { ChartBuybacks } from "./ChartBuybacks";
import "./price-chart.css";
export default function PriceChart({
  base,
  symbol,
  buyTax,
  sellTax,
  theme,
  createdAt,
  loading = false,
  loadError = false,
  onRetry,
  empty = false,
  emptyTitle,
  defaultLine = true,
  history,
  volumeHistory,
  candleHistory,
  candleWidth = 120,
  frozen = false,
  contextLabel,
  onRangeChange,
  onPauseChange,
  buybacks,
}: {
  base: number;
  symbol: string;
  buyTax: number;
  sellTax: number;
  theme: "light" | "dark";
  createdAt: number;
  loading?: boolean;
  loadError?: boolean;
  onRetry?:()=>void;
  empty?: boolean;
  emptyTitle?: string;
  defaultLine?: boolean;
  history?: { time: number; value: number }[];
  volumeHistory?: { time: number; value: number }[];
  candleHistory?:{time:number;open:number;high:number;low:number;close:number}[];
  candleWidth?: number;
  frozen?: boolean;
  contextLabel?: string;
  onRangeChange?: (seconds: number) => void;
  onPauseChange?: (paused: boolean) => void;
  buybacks?: readonly ChartBuyback[];
}) {
  // Scale tiny USD prices for chart geometry; every visible value converts back to USD.
  const chartBase = bn(base).times(1e9).toNumber();
  const reduced = useReducedMotion();
  const { t, language } = useI18n();
  // Keep source timestamps intact for navigation, volumes and buyback markers.
  // Liveline uses a wall-clock viewport; rebase only its display timestamps.
  const [clock, setClock] = useState(() => Date.now() / 1000);
  const [paused, setPaused] = useState(false);
  const [markerPause, setMarkerPause] = useState<{now: number; end: number}>();
  const [line, setLine] = useState(defaultLine);
  const [window, setWindow] = useState(86400);
  const [points, setPoints] = useState(() => {
    if (empty) return [];
    if (history) return history.map(point => ({ time: point.time, value: bn(point.value).times(1e9).toNumber() }));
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
  const [snapshot, setSnapshot] = useState<{points:typeof points; candles:typeof candleHistory; volumes:typeof volumeHistory}>();
  // Pause the source snapshot, keeping the renderer free to pan and fade axis labels.
  const sourcePoints = paused && snapshot ? snapshot.points : points;
  const candleSource = paused && snapshot ? snapshot.candles : candleHistory;
  const volumes = paused && snapshot ? snapshot.volumes : volumeHistory;
  useEffect(() => {
    if (empty || loading || loadError) return;
    const id = setInterval(() => setClock(Date.now() / 1000), 1000);
    return () => clearInterval(id);
  }, [empty, loading, loadError]);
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
  useEffect(()=>{
    if(history&&(!paused||onPauseChange))setPoints(history.map(point=>({time:point.time,value:bn(point.value).times(1e9).toNumber()})));
  },[history,paused,onPauseChange]);
  const sourceCandles = useMemo(() => {
    if(candleSource)return candleSource.map(bar=>({...bar,open:bn(bar.open).times(1e9).toNumber(),high:bn(bar.high).times(1e9).toNumber(),low:bn(bar.low).times(1e9).toNumber(),close:bn(bar.close).times(1e9).toNumber()}));
    const bars = new Map<
      number,
      { time: number; open: number; high: number; low: number; close: number }
    >();
    for (const p of sourcePoints) {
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
  }, [sourcePoints,candleSource]);
  const dataEnd = Math.max(sourcePoints.at(-1)?.time ?? 0, sourceCandles.at(-1)?.time ?? 0);
  const first = Math.min(sourcePoints[0]?.time ?? Infinity, sourceCandles[0]?.time ?? Infinity);
  const latest = markerPause?.now ?? (frozen ? dataEnd : clock);
  const pan = useChartPan(first, latest, window, !empty && !loading && !loadError);
  const viewEnd = pan.anchor;
  const historyOffset = frozen || paused || pan.browsing ? clock - viewEnd : 0;
  const linePoints = useMemo(() => {
    const visible = sourcePoints.filter(point => point.time <= viewEnd);
    const last = visible.at(-1);
    if (last && last.time < viewEnd) visible.push({time:viewEnd,value:last.value});
    return continuousChartLine(visible,window).map(point=>({...point,time:point.time+historyOffset}));
  },[sourcePoints,window,viewEnd,historyOffset]);
  const candles = useMemo(() => sourceCandles.filter(bar=>bar.time<=viewEnd)
    .map(bar=>({...bar,time:bar.time+historyOffset})),[sourceCandles,viewEnd,historyOffset]);
  const volumeLeft=viewEnd-window*0.985;
  const visibleVolumes = (volumes || []).filter(point => point.time >= volumeLeft && point.time<=viewEnd);
  const maxVolume = Math.max(1, ...visibleVolumes.map(point => point.value));
  const live = candles.at(-1);
  const value = linePoints.at(-1)?.value || 0;
  function returnLive() {
    pan.reset();
    setMarkerPause(undefined);
    setSnapshot(undefined);
    setPaused(false);
    if (paused) onPauseChange?.(false);
  }
  return (
    <section className="chart-panel">
      <div className="chart-toolbar">
        <span>
          {t("价格", "Price")} <span className="muted">· USD</span>
        </span>
        <div className="chart-controls">
          {pan.browsing && <button type="button" className="chart-return-live" onClick={returnLive}>
            {t("返回实时", "Back to live")}
          </button>}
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
            onClick={() => {
              setMarkerPause(paused ? undefined : {now:viewEnd,end:dataEnd});
              setSnapshot(paused ? undefined : {points, candles:candleHistory, volumes:volumeHistory});
              if (paused) pan.reset();
              setPaused(!paused);
              onPauseChange?.(!paused);
            }}
          >
            <MorphIcon shape={paused ? "play" : "pause"} size={17} />
          </button>
        </div>
      </div>
      <div className="chart-canvas" data-empty={empty || undefined} data-pannable={pan.canPan || undefined}
        data-dragging={pan.dragging || undefined} data-view-end={viewEnd} data-following={!pan.browsing}
        role="group" aria-label={t("价格图表，左右拖动查看历史", "Price chart, drag horizontally to view history")}
        tabIndex={pan.canPan ? 0 : undefined} {...pan.handlers}>
        {loading ? <ChartSkeleton/> : loadError ? <div className="chart-empty-state"><BrandState compact kind="error" title={t("图表加载失败", "Unable to load chart")} actionLabel={t("重试", "Retry")} onAction={onRetry}/></div> : !empty && <Liveline
          key={`${window}:${line}`}
          padding={CHART_PADDING}
          data={empty ? [] : linePoints}
          value={value}
          emptyText=""
          theme={theme}
          color={theme === "light" ? "#3271c8" : "#80b7ff"}
          mode="candle"
          lineMode={line}
          lineData={empty ? [] : linePoints}
          lineValue={value}
          candles={empty ? [] : candles.slice(0, -1)}
          liveCandle={empty ? undefined : live}
          candleWidth={candleWidth}
          window={window}
          showValue={false}
          grid={true}
          fill={false}
          momentum={false}
          badge={true}
          badgeVariant="minimal"
          scrub={!reduced && !pan.dragging}
          cursor={pan.canPan ? pan.dragging ? "grabbing" : "grab" : "crosshair"}
          pulse={!reduced && !pan.browsing && !paused}
          formatValue={(v) => usdPrice(bn(v).div(1e9))}
          formatTime={(t) =>
            new Date((t - historyOffset) * 1000).toLocaleTimeString(language === "zh" ? "zh-CN" : "en-US", {
              hour: "2-digit",
              minute: "2-digit",
            })
          }
        />}
        {!loading && !loadError && !empty && !!buybacks?.length &&
          <ChartBuybacks records={buybacks} now={viewEnd} dataEnd={markerPause?.end ?? dataEnd} window={window} candleWidth={line ? 0 : candleWidth}/>}
        {!loading && !loadError && empty && (
          <div className="chart-empty-state">
            <BrandState compact title={emptyTitle || t("暂无行情", "No market data")}/>
          </div>
        )}
      </div>
      {!!visibleVolumes.length && !empty && !loading && !loadError && <div className="chart-volume-history" data-view-end={viewEnd}><div><span>{t("成交量 · USD", "Volume · USD")}</span><b>{usdCompact(sum(visibleVolumes.map(point=>point.value)))}</b></div><svg viewBox="0 0 600 44" preserveAspectRatio="none" role="img" aria-label={t("当前图表区间成交量", "Volume in the chart window")}>{visibleVolumes.map(point => <rect key={point.time} x={(point.time-volumeLeft)/window*600} y={44 - point.value / maxVolume * 40} width={Math.max(.5,candleWidth/window*600*.65)} height={point.value / maxVolume * 40}/>)}</svg></div>}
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
              onClick={() => { returnLive(); setWindow(Number(sec)); onRangeChange?.(Number(sec)); }}
              className={window === sec ? "active" : ""}
              aria-pressed={window === sec}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="sr-only">
        {t("当前价格", "Current price")} {empty ? "—" : usdPrice(bn(value).div(1e9))} USD
      </p>
    </section>
  );
}
