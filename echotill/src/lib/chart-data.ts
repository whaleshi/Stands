import type { CandlePoint, LivelinePoint } from "liveline";
import type { Trade } from "./market";

export const CHART_SCALE = 1000;

export const RANGES = [
  { key: "1H", seconds: 3600, interval: 300 },
  { key: "4H", seconds: 14400, interval: 600 },
  { key: "1D", seconds: 86400, interval: 1800 },
] as const;
export type Range = typeof RANGES[number];

export function toChart(trades: Trade[], range: Range, now: number) {
  const { seconds, interval } = range;
  const start = now - seconds;
  const ticks = trades.filter((trade) => Number.isFinite(trade.price) && trade.price > 0 && trade.time <= now)
    .sort((a, b) => a.time - b.time || a.id - b.id);
  const visible = ticks.filter((trade) => trade.time >= start);
  const points = new Map<number, number>();
  const groups = new Map<number, CandlePoint>();
  for (const trade of visible) {
    const price = trade.price * CHART_SCALE;
    const time = Math.floor(trade.time / interval) * interval;
    points.set(trade.time, price);
    const candle = groups.get(time);
    if (!candle) groups.set(time, { time, open: price, high: price, low: price, close: price });
    else {
      candle.high = Math.max(candle.high, price);
      candle.low = Math.min(candle.low, price);
      candle.close = price;
    }
  }
  const line: LivelinePoint[] = Array.from(points, ([time, value]) => ({ time, value }));
  const liveTime = Math.floor(now / interval) * interval;
  const live = groups.get(liveTime);
  groups.delete(liveTime);
  const value = (visible.at(-1)?.price ?? 0) * CHART_SCALE;
  const base = (ticks.findLast((trade) => trade.time < start)?.price ?? visible[0]?.price ?? 0) * CHART_SCALE;
  return { line, candles: [...groups.values()], live, value, change: value && base ? (value / base - 1) * 100 : undefined };
}
