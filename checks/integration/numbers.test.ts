import {QueryClient} from '@tanstack/react-query';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bn, formatBigNumberDown, formatCompactNumber } from '../../src/lib/number';
import { fetchHypePrice, HYPE_PRICE_INTERVAL, HYPE_PRICE_URL } from '../../src/lib/hype-price';
import { slippageMinimum } from '../../src/lib/stands-client';

test('decimal arithmetic preserves decimal inputs, uint256 amounts and rounds down', () => {
  assert.equal(bn('0.1').plus('0.2').toFixed(), '0.3');
  assert.equal(formatBigNumberDown('1234.56789', 2), '1,234.56');
  assert.equal(formatBigNumberDown('-1.239', 2), '-1.23');
  assert.equal(formatBigNumberDown(0, 2, {trimTrailingZeros:false}), '0.00');
  assert.equal(formatCompactNumber('0.000000092'), '0.0₇92');
  assert.equal(formatCompactNumber('-0.000123456'), '-0.0₃1234');
  assert.equal(formatCompactNumber('999999'), '999.99K');
  assert.equal(formatCompactNumber('123456789012345678901234567890', {decimals:18}), '123.45B');
  assert.equal(formatCompactNumber('1', {decimals:18}), '0.0₁₇1');
  const output = (1n << 256n) - 1n;
  assert.equal(slippageMinimum(output, 123), output * 9877n / 10000n);
});

test('Binance query caches for five minutes, deduplicates callers and preserves the last quote on failure',async()=>{
 let calls=0;
 const fetcher=(async(url:string)=>{assert.equal(url,HYPE_PRICE_URL);calls++;return calls===1?new Response(JSON.stringify({price:'24.123456789012345678'})):new Response('',{status:503});}) as typeof fetch;
 const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
 const options={queryKey:['hype-usd'],queryFn:()=>fetchHypePrice(undefined,fetcher),staleTime:HYPE_PRICE_INTERVAL};
 const values=await Promise.all([client.fetchQuery(options),client.fetchQuery(options)]);
 assert.deepEqual(values,['24.123456789012345678','24.123456789012345678']);assert.equal(calls,1);
 await client.fetchQuery(options);assert.equal(calls,1);
 client.setQueryData(options.queryKey,values[0],{updatedAt:Date.now()-HYPE_PRICE_INTERVAL});
 await assert.rejects(client.fetchQuery(options),/priceUnavailable/);assert.equal(calls,2);
 assert.equal(client.getQueryData(options.queryKey),values[0]);
 await assert.rejects(fetchHypePrice(undefined,(async()=>new Response(JSON.stringify({price:'NaN'}))) as typeof fetch),/invalidPrice/);
 client.clear();
});
