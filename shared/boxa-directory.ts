export type BoxaMarketWindow = "1h" | "6h" | "24h";
export type ExternalMarketSource = 'boxa' | 'ronspad' | 'kleos' | 'ascend';
type BoxaMetric = Partial<Record<BoxaMarketWindow, number | null>>;
export type BoxaDirectoryToken = {
  address: string;
  name?: string;
  symbol?: string;
  createdAt?: number | null;
  creator?: string | null;
  description?: string;
  websiteUrl?: string;
  xUrl?: string;
  telegramUrl?: string;
  sparkline?: number[] | null;
  marketImage?: string | null;
  market?: { observedAt?: string };
  pool?: string | null;
  poolVersion?: string | null;
  quoteAsset?: string | null;
  priceHype?: number | null;
  marketCapHype?: number | null;
  fdvHype?: number | null;
  tvlHype?: number | null;
  reserveHype?: number | null;
  holders?: number | null;
  top10Pct?: number | null;
  windows?: { volumeHype?: BoxaMetric; changePct?: BoxaMetric; buys?: BoxaMetric; sells?: BoxaMetric };
};

export type BoxaMarketTrade = {
  hash: `0x${string}`;
  logIndex: number;
  at: number;
  side: 'buy' | 'sell';
  hype: number;
  tokens: number;
  trader?: `0x${string}`;
};

export type BoxaCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeHype: number;
};

export type BoxaChartSpan = '6h' | '24h';
export type BoxaChartHistory = { candles: BoxaCandle[]; observedAt: number; candleWidth: number };
