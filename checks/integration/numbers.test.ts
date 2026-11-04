import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bn, formatBigNumberDown, formatCompactNumber } from '../../src/lib/number';
import { createHypePriceFeed } from '../../server/hype-price';
import { HYPE_PRICE_INTERVAL, HYPE_PRICE_MAX_AGE } from '../../shared/hype-price';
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

test('HYPE/USD price survives a failed source, deduplicates requests and expires stale quotes',async()=>{
 const at = 1_000_000, price = '24.123456789012345678';
 let now = at, calls = 0, unavailable = false;
 const fetcher: typeof fetch = async (url) => {
   calls++;
   if (unavailable) return new Response('', { status: 451 });
   if (String(url).includes('kraken.com')) return Response.json({error: [], result: {HYPEUSD: {c: ['0']}}});
   return Response.json({data: {base: 'HYPE', currency: 'USD', amount: price}});
 };
 const quote = createHypePriceFeed(fetcher, () => now);
 const fresh = {price, observedAt: at, stale: false};
 assert.deepEqual(await Promise.all([quote(), quote()]), [fresh, fresh]);
 assert.equal(calls, 2);
 assert.deepEqual(await quote(), fresh);
 assert.equal(calls, 2);
 now += HYPE_PRICE_INTERVAL;
 unavailable = true;
 assert.deepEqual(await quote(), {...fresh, stale: true});
 await new Promise<void>(resolve => setImmediate(resolve));
 assert.deepEqual(await quote(), {...fresh, stale: true});
 assert.equal(calls, 4);
 now = at + HYPE_PRICE_MAX_AGE;
 assert.equal(await quote(), null);
 assert.equal(calls, 6);
});
