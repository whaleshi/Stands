import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext(), page = await context.newPage();
  const base = 'http://localhost:5173';
  await context.route('https://x.com/i/oauth2/authorize?*', route => route.fulfill({ contentType: 'text/html', body: '<title>X authorization test</title>' }));
  await page.goto(base + '/create');
  await page.evaluate(async () => {
    const { openXPopup, authorizeXPopup } = await import('/src/integrations/x-popup.ts');
    const button = document.createElement('button'); button.textContent = 'Popup test'; document.body.append(button);
    button.onclick = () => {
      window.testPopup = openXPopup();
      window.popupResult = 'waiting';
      authorizeXPopup(window.testPopup, 'https://x.com/i/oauth2/authorize?state=' + 'a'.repeat(64), new AbortController().signal).then(() => window.popupResult = 'linked', error => window.popupResult = error.message);
    };
  });
  const popupEvent = page.waitForEvent('popup'); await page.getByRole('button', { name: 'Popup test', exact: true }).click();
  const popup = await popupEvent; await popup.waitForURL('https://x.com/**');
  assert.equal(page.url(), base + '/create');
  await page.evaluate(() => new BroadcastChannel('stands-x-auth:' + 'a'.repeat(64)).postMessage({type:'stands-x-auth',state:'wrong',result:'linked'}));
  await page.waitForTimeout(200); assert.equal(await page.evaluate(() => window.popupResult), 'waiting');
  // Simulate the same-origin completion page, including cases where opener is detached.
  await context.route(base + '/popup-test', route => route.fulfill({ contentType: 'text/html', body: `<script>window.opener=null;new BroadcastChannel('stands-x-auth:'+'a'.repeat(64)).postMessage({type:'stands-x-auth',state:'a'.repeat(64),result:'linked'});</script>` }));
  await popup.goto(base + '/popup-test');
  await page.waitForFunction(() => window.popupResult === 'linked');
  assert.equal(page.url(), base + '/create');
  await page.evaluate(async () => {
    const { openXPopup } = await import('/src/integrations/x-popup.ts');
    const original = window.open; window.open = () => null;
    try { openXPopup(); } catch (error) { window.blockedError = error.message; } finally { window.open = original; }
  });
  assert.equal(await page.evaluate(() => window.blockedError), 'popupBlocked');
  console.log('X popup: original page preserved, state checked, opener-independent completion and blocked popup passed');
} finally { await browser.close(); }
