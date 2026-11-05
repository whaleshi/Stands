import type { IncomingMessage, ServerResponse } from 'node:http';
import { HYPE_PRICE_INTERVAL, HYPE_PRICE_MAX_AGE, HYPE_PRICE_PATH, isPositivePrice, type HypePrice } from '../shared/hype-price';

const feeds = [
  {
    url: 'https://api.kraken.com/0/public/Ticker?pair=HYPEUSD',
    price: (json: unknown) => {
      const body = json as { error?: unknown; result?: { HYPEUSD?: { c?: unknown } } } | null;
      const trade = body?.result?.HYPEUSD?.c;
      return Array.isArray(body?.error) && !body.error.length && Array.isArray(trade) ? trade[0] : undefined;
    },
  },
  {
    url: 'https://api.coinbase.com/v2/prices/HYPE-USD/spot',
    price: (json: unknown) => {
      const data = (json as { data?: { base?: unknown; currency?: unknown; amount?: unknown } } | null)?.data;
      return data?.base === 'HYPE' && data.currency === 'USD' ? data.amount : undefined;
    },
  },
] as const;

export function createHypePriceFeed(fetcher = fetch, now = Date.now) {
  let last: Omit<HypePrice, 'stale'> | undefined;
  let pending: Promise<void> | undefined;
  let retryAt = 0;
  const current = () => {
    const age = last ? now() - last.observedAt : Infinity;
    return last && age < HYPE_PRICE_MAX_AGE ? { ...last, stale: age >= HYPE_PRICE_INTERVAL } : null;
  };
  return async function quote() {
    const cached = current();
    if (cached && !cached.stale) return cached;
    if (!pending && now() >= retryAt) {
      pending = Promise.any(feeds.map(async ({url, price: parse}) => {
        const res = await fetcher(url, {
          headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(4500),
        });
        if (!res.ok) throw Error('priceUnavailable');
        const price = parse(await res.json());
        if (!isPositivePrice(price)) throw Error('invalidPrice');
        return price;
      })).then(price => {
        last = { price, observedAt: now() };
      }, () => {
        retryAt = now() + 15_000;
      }).finally(() => { pending = undefined; });
    }
    if (cached) return cached;
    await pending;
    return current();
  };
}

export const getHypePriceQuote = createHypePriceFeed();

export async function handleHypePrice(req: IncomingMessage, res: ServerResponse, url: URL) {
  if (url.pathname !== HYPE_PRICE_PATH) return false;
  const send = (status: number, body: unknown) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    });
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    send(405, { success: false, error: { code: 'methodNotAllowed' } });
    return true;
  }
  const data = await getHypePriceQuote();
  if (data) send(200, { success: true, data });
  else send(503, { success: false, error: { code: 'priceUnavailable' } });
  return true;
}
