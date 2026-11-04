import {useQuery} from '@tanstack/react-query';
import {request} from '../lib/api';
import {HYPE_PRICE_INTERVAL,HYPE_PRICE_MAX_AGE,HYPE_PRICE_PATH,isPositivePrice,type HypePrice} from '../../shared/hype-price';

async function fetchQuote(signal: AbortSignal) {
  const quote = await request<HypePrice>(HYPE_PRICE_PATH, {signal, timeoutMs: 6500});
  if (!isPositivePrice(quote?.price) || !Number.isSafeInteger(quote.observedAt) || quote.observedAt <= 0 || typeof quote.stale !== 'boolean') {
    throw Error('invalidPrice');
  }
  return quote;
}

export function useHypePrice(poll=false){
  const query = useQuery({
    queryKey: ['hype-usd'], queryFn: ({signal}) => fetchQuote(signal), staleTime: HYPE_PRICE_INTERVAL,
    refetchInterval: poll ? query => query.state.status === 'error' || query.state.data?.stale ? 30_000 : HYPE_PRICE_INTERVAL : false,
    refetchOnWindowFocus: poll, refetchOnReconnect: poll, retry: 1, retryDelay: 1000,
  });
  const quote = query.data;
  const price = quote && Date.now() - quote.observedAt < HYPE_PRICE_MAX_AGE ? quote.price : null;
  return { price, hypeUsd: price ?? 'NaN', updatedAt: quote?.observedAt ?? null, stale: query.isError || quote?.stale === true || (!!quote && price === null) };
}
