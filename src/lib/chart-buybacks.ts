import type { PlatformFunding } from './platform-funding';

export type ChartBuyback = PlatformFunding['buybacks'][number];
export const CHART_PADDING = { top: 12, right: 104, bottom: 28, left: 12 } as const;

// Liveline 0.0.7 reserves 1.5% at the right of its candle viewport, including
// when lineMode is enabled. Use the same time projection for the marker overlay.
export function groupChartBuybacks(
  buybacks: readonly ChartBuyback[], now: number, dataEnd: number,
  window: number, candleWidth: number, width: number,
) {
  const right = now + window * 0.015, left = right - window;
  const groups: { position: number; records: ChartBuyback[] }[] = [];
  const seen = new Set<string>();
  const minimumGap = 28 / Math.max(1, width);
  for (const record of [...buybacks].sort((a, b) => a.at - b.at)) {
    const time = record.at / 1000;
    if (!Number.isFinite(time) || time < left || time > Math.min(now, dataEnd) || seen.has(record.id)) continue;
    if (!/^\d+$/.test(record.spentWei) || !/[1-9]/.test(record.spentWei) ||
        !/^\d+$/.test(record.burnedWei) || !/[1-9]/.test(record.burnedWei)) continue;
    seen.add(record.id);
    // Candles are drawn around the midpoint of their bucket. At the edge of
    // the plot keep the transaction's actual position if its midpoint is out.
    const center = candleWidth > 0 ? (Math.floor(time / candleWidth) + 0.5) * candleWidth : time;
    const position = ((center >= left && center <= right ? center : time) - left) / window;
    const prior = groups.at(-1);
    if (prior && position - prior.position < minimumGap) prior.records.push(record);
    else groups.push({ position, records: [record] });
  }
  return groups;
}
