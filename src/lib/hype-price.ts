import { bn } from './number';
export const HYPE_PRICE_URL = 'https://api.binance.com/api/v3/avgPrice?symbol=HYPEUSDT';
export const HYPE_PRICE_INTERVAL = 5 * 60 * 1000;
export async function fetchHypePrice(signal?:AbortSignal,fetcher:typeof fetch=fetch):Promise<string>{
 const response=await fetcher(HYPE_PRICE_URL,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000),credentials:'omit'});
 if(!response.ok)throw new Error('priceUnavailable');
 const data=await response.json();
 if(typeof data?.price!=='string'||!bn(data.price).isFinite()||!bn(data.price).gt(0))throw new Error('invalidPrice');
 return bn(data.price).toFixed();
}
