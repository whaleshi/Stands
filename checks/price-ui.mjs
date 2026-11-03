import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({channel:"chrome",headless:true});
try {
  const page = await browser.newPage();
  await page.clock.install();
  let requests = 0;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://api.binance.com/api/v3/avgPrice?symbol=HYPEUSDT', async route => {
    requests++;
    await route.fulfill({json:{price:'24.123456789012345678',mins:5},headers:{'access-control-allow-origin':'*'}});
  });
  await page.goto('http://localhost:5173/');
  await page.waitForFunction(() => document.querySelector('nav'));
  await page.waitForFunction(() => document.readyState === 'complete');
  // All subscribers share a single store, despite StrictMode's double mount.
  await page.waitForTimeout(300);
  assert.equal(requests,1);
  const links = await page.locator('nav a').all();
  if (links.length) { await links[0].click(); await page.waitForTimeout(100); }
  await page.clock.fastForward(299000);
  assert.equal(requests,1);
  await page.clock.fastForward(1000);
  await page.waitForTimeout(200);
  assert.equal(requests,2);
  assert.deepEqual(errors,[]);
  console.log('PASS browser-global Binance quote: one initial request; one refresh at 5 minutes; no runtime errors');
} finally {await browser.close();}
