import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    const address = '0x0000000000000000000000000000000000000123';
    let chainId = "0x7b", authorized = false;
    const listeners = {};
    window.changeWallet = address => (listeners.accountsChanged || []).forEach(handler => handler([address]));
    window.changeChain = next => { chainId = next; (listeners.chainChanged || []).forEach(handler => handler(next)); };
    window.walletCalls = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async value => { window.copiedAddress = value; } } });
    window.ethereum = { isMetaMask: true, isConnected: () => true,
      on: (event, handler) => { (listeners[event] ||= []).push(handler); },
      removeListener: (event, handler) => { listeners[event] = (listeners[event] || []).filter(h => h !== handler); },
      request: async ({ method, params }) => {
        window.walletCalls.push(method);
        if (method === 'eth_accounts') return authorized ? [address] : [];
        if (method === 'eth_requestAccounts') { authorized = true; return [address]; }
        if (method === 'eth_chainId') return chainId;
        if (method === 'wallet_switchEthereumChain') { window.changeChain(params[0].chainId); return null; }
        if (method === 'wallet_getCapabilities') return {};
        throw new Error('unsupported ' + method);
      },
    };
    window.addEventListener('eip6963:requestProvider', () => {
      window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: {
        info: { uuid: 'a33b8e6f-d2cf-4caf-ae5d-efbc7fb682fa', name: 'MetaMask', rdns: 'io.metamask',
          icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>' },
        provider: window.ethereum,
      } }));
    });
    localStorage.setItem('stands-release-v2', JSON.stringify({ balance: 999999, tokens: [{ name: 'fixture leak' }] }));
  });
  await page.route('**/api/health', route => route.fulfill({ json: { success: true, data: { chainId: 123, deploymentId: 'test', indexedBlock: '42', updatedAt: new Date().toISOString(), projectionReady: false } } }));
  await page.route('http://127.0.0.1:18545/', async route => {
    const payload = route.request().postDataJSON();
    const result = r => ({ jsonrpc: '2.0', id: r.id, result: r.method === 'eth_getBalance' ? '0xde0b6b3a7640000' : r.method === 'eth_chainId' ? '0x7b' : '0x1' });
    await route.fulfill({ json: Array.isArray(payload) ? payload.map(result) : result(payload), headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.goto(process.env.STANDS_TEST_BASE_URL || 'http://127.0.0.1:4174', { waitUntil: 'networkidle' });
  await page.getByText('链上数据暂不可用', { exact: true }).waitFor();
  assert.equal(await page.locator('.token-card').count(), 0);
  assert.ok(!(await page.locator('body').innerText()).includes('fixture leak'));
  await page.locator('.wallet-button').click();
  await page.getByRole('dialog').waitFor();
  assert.ok(!(await page.evaluate(() => window.walletCalls)).includes('eth_requestAccounts'));
  await page.screenshot({ path: 'qa/rainbowkit-connect.png', fullPage: true, animations: 'disabled' });
  const metamask = page.getByRole('button', { name: /MetaMask/ });
  if (await metamask.count()) await metamask.first().click();
  else { const injected = page.getByRole('button', { name: /Injected|Browser Wallet/ }); if (await injected.count()) await injected.first().click(); }
  try { await page.waitForFunction(() => document.querySelector('.wallet-button')?.textContent?.includes('1.00 HYPE'), undefined, { timeout: 10000 }); } catch (error) { console.log('Wallet verification failed:', await page.evaluate(() => window.walletCalls)); throw error; }
  assert.match(await page.locator('.wallet-button').innerText(), /1(?:\.00)? HYPE/);
  await page.locator('.wallet-button').click();
  await page.getByRole('dialog').waitFor();
  assert.match(await page.getByRole('dialog').innerText(), /0123/);
  assert.equal(await page.locator('[aria-labelledby="rk_account_modal_title"]').count(), 0);
  await page.getByRole('button', { name: '关闭弹窗', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await page.evaluate(() => window.changeChain('0x1'));
  await page.locator('.wallet-button').click();
  await page.getByRole('button', { name: '切换网络', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Elysium/ }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await page.waitForFunction(() => window.walletCalls.includes('wallet_switchEthereumChain'));
  await page.evaluate(() => window.changeWallet('0x0000000000000000000000000000000000000456'));
  await page.locator('.wallet-button').click();
  await page.getByRole('dialog').waitFor();
  assert.match(await page.getByRole('dialog').innerText(), /0456/);
  assert.equal(await page.locator('[aria-labelledby="rk_account_modal_title"]').count(), 0);
  await page.getByRole('button', { name: '复制', exact: true }).click();
  assert.equal(await page.evaluate(() => window.copiedAddress), '0x0000000000000000000000000000000000000456');
  await page.waitForFunction(() => [...document.querySelectorAll('.overlay')].every(el => Number(getComputedStyle(el).opacity) > 0.99));
  await page.screenshot({ path: 'qa/connected-wallet.png', fullPage: true });
  await page.getByRole('dialog').getByRole('button', { name: /断开|Disconnect/ }).click();
  await page.getByRole('button', { name: '创建', exact: true }).click();
  await page.getByText('发行合约接入中', { exact: true }).waitFor();
  assert.equal(await page.locator('.create-form').count(), 0);
  assert.ok(!(await page.evaluate(() => window.walletCalls)).some(method => /sendTransaction|sign/.test(method)));
  assert.deepEqual(errors, []);
  await page.screenshot({ path: 'qa/live-wallet.png', fullPage: true });
  console.log('PASS live mode: real connector/RPC balance, no fixtures, account/chain switching, disconnect and no mock transactions');
} finally { await browser.close(); }
