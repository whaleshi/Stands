import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  let calls = [];
  await page.route('**/api/x/users?*', async route => {
    const handle = new URL(route.request().url()).searchParams.get('username'); calls.push(handle);
    if (handle === 'olduser') await new Promise(r => setTimeout(r, 1200));
    await route.fulfill({ json: { success: true, data: { id: handle === 'olduser' ? '1' : '2', handle, name: `User ${handle}`, art: 'brand', color: '#eee' } } }).catch(() => {});
  });
  await page.goto('http://localhost:5173/create');
  const input = page.getByRole('textbox', { name: /站台对象 X 账号|Endorser X account/ });
  await input.fill('');
  await input.pressSequentially('@boz', { delay: 80 });
  await page.waitForTimeout(300); assert.equal(calls.length, 0);
  await page.getByText('User boz', { exact: true }).waitFor(); assert.deepEqual(calls, ['boz']);
  await input.fill('@olduser'); await page.waitForTimeout(750);
  await input.fill('@newuser'); await page.getByText('User newuser', { exact: true }).waitFor();
  await page.waitForTimeout(800); assert.equal(await page.getByText('User olduser', { exact: true }).count(), 0);
  calls = []; await input.fill('@manual');
  await page.getByRole('button', { name: /核对账号|Look up/, exact: true }).click();
  await page.getByText('User manual', { exact: true }).waitFor();
  await page.waitForTimeout(800); assert.deepEqual(calls, ['manual']);
  await input.fill('@invalid!'); await page.waitForTimeout(700); assert.deepEqual(calls, ['manual']);
  assert.deepEqual(errors, []);
  console.log('X lookup: debounce, manual lookup, stale response and invalid input passed');
} finally { await browser.close(); }
