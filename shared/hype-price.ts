export const HYPE_PRICE_PATH = '/api/prices/hype';
export const HYPE_PRICE_INTERVAL = 5 * 60_000;
export const HYPE_PRICE_MAX_AGE = 15 * 60_000;

export type HypePrice = {
  price: string;
  observedAt: number;
  stale: boolean;
};

export function isPositivePrice(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && /^\d+(?:\.\d+)?$/.test(value) && /[1-9]/.test(value);
}
