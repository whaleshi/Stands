// Liveline reserves 1.5% of the candle viewport to the right of its time anchor.
export function clampChartEnd(end: number, first: number, latest: number, window: number) {
  const earliest = Math.min(latest, first + window * 0.985);
  return Math.max(earliest, Math.min(latest, end));
}

export function panChartEnd(end: number, pixels: number, width: number, first: number, latest: number, window: number) {
  return clampChartEnd(end - pixels / Math.max(1, width) * window, first, latest, window);
}
