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
import { usdCompact, usdPrice } from "../../lib/market";
import { CHART_PADDING, type ChartBuyback } from "../../lib/chart-buybacks";
import { ChartBuybacks } from "./ChartBuybacks";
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
  // Freeze the source data, not Liveline's renderer: pausing the renderer also
  // stops axis-label fade-out and leaves overlapping labels after range changes.
  // Liveline uses a wall-clock viewport. Render a frozen historical snapshot
  // in that viewport, while its labels retain the original source timestamps.
  const historyOffset = useMemo(() => frozen && history?.length ? Math.floor(Date.now() / 1000) - history.at(-1)!.time : 0, [frozen, history]);
  const [paused, setPaused] = useState(false);
  const [markerPause, setMarkerPause] = useState<{now: number; end: number}>();
  const [line, setLine] = useState(defaultLine);
  const [window, setWindow] = useState(1800);
  const [points, setPoints] = useState(() => {
    if (empty) return [];
    if (history) return history.map(point => ({ time: point.time + historyOffset, value: bn(point.value).times(1e9).toNumber() }));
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
  useEffect(()=>{
    if(history&&(!paused||onPauseChange))setPoints(history.map(point=>({time:point.time+historyOffset,value:bn(point.value).times(1e9).toNumber()})));
  },[history,historyOffset,paused,onPauseChange]);
  const candles = useMemo(() => {
    if(candleHistory)return candleHistory.map(bar=>({...bar,time:bar.time+historyOffset,open:bn(bar.open).times(1e9).toNumber(),high:bn(bar.high).times(1e9).toNumber(),low:bn(bar.low).times(1e9).toNumber(),close:bn(bar.close).times(1e9).toNumber()}));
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
  }, [points,candleHistory,historyOffset]);
  const linePoints=useMemo(()=>continuousChartLine(points,window),[points,window]);
  const volumeEnd=history?.at(-1)?.time||volumeHistory?.at(-1)?.time||0;
  const visibleVolumes = (volumeHistory || []).filter(point => point.time > volumeEnd-window && point.time<=volumeEnd);
  const volumeLeft=volumeEnd-window*0.985;
  const maxVolume = Math.max(1, ...visibleVolumes.map(point => point.value));
  const live = candles.at(-1);
  const value = points.at(-1)?.value || 0;
  const sourceNow = Date.now() / 1000 - historyOffset;
  const markerTime = markerPause ?? { now: sourceNow, end: history?.at(-1)?.time ?? sourceNow };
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
            onClick={() => {
              setMarkerPause(paused ? undefined : markerTime);
              setPaused(!paused);
              onPauseChange?.(!paused);
            }}
          >
            <MorphIcon shape={paused ? "play" : "pause"} size={17} />
          </button>
        </div>
      </div>
      <div className="chart-canvas" data-empty={empty || undefined}>
        {loading ? <ChartSkeleton/> : loadError ? <div className="chart-empty-state"><BrandState compact kind="error" title={t("图表加载失败", "Unable to load chart")} actionLabel={t("重试", "Retry")} onAction={onRetry}/></div> : !empty && <Liveline
          key={`${window}:${line}:${paused}`}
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
          scrub={!reduced}
          paused={paused}
          pulse={!reduced}
          formatValue={(v) => usdPrice(bn(v).div(1e9))}
          formatTime={(t) =>
            new Date((t - historyOffset) * 1000).toLocaleTimeString(language === "zh" ? "zh-CN" : "en-US", {
              hour: "2-digit",
              minute: "2-digit",
            })
          }
        />}
        {!loading && !loadError && !empty && !!buybacks?.length &&
          <ChartBuybacks records={buybacks} now={markerTime.now} dataEnd={markerTime.end} window={window} candleWidth={line ? 0 : candleWidth}/>}
        {!loading && !loadError && empty && (
          <div className="chart-empty-state">
            <BrandState compact title={emptyTitle || t("暂无行情", "No market data")}/>
          </div>
        )}
      </div>
      {!!visibleVolumes.length && !empty && !loading && !loadError && <div className="chart-volume-history"><div><span>{t("成交量 · USD", "Volume · USD")}</span><b>{usdCompact(sum(visibleVolumes.map(point=>point.value)))}</b></div><svg viewBox="0 0 600 44" preserveAspectRatio="none" role="img" aria-label={t("当前图表区间成交量", "Volume in the chart window")}>{visibleVolumes.map(point => <rect key={point.time} x={(point.time-volumeLeft)/window*600} y={44 - point.value / maxVolume * 40} width={Math.max(.5,candleWidth/window*600*.65)} height={point.value / maxVolume * 40}/>)}</svg></div>}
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
              onClick={() => { setWindow(Number(sec)); onRangeChange?.(Number(sec)); }}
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
