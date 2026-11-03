import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
const account = privateKeyToAccount(generatePrivateKey());
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.exposeFunction('testWalletSign', message => account.signMessage({ message: { raw: message } }));
  await page.addInitScript(({ address }) => {
    let authorized = sessionStorage.getItem('test-wallet-authorized') === '1';
    const listeners = {};
    window.walletCalls = [];
    window.changeWallet = next => (listeners.accountsChanged || []).forEach(fn => fn([next]));
    window.ethereum = { isMetaMask: true, isConnected: () => true,
      on: (event, fn) => { (listeners[event] ||= []).push(fn); },
      removeListener: (event, fn) => { listeners[event] = (listeners[event] || []).filter(x => x !== fn); },
      request: async ({ method, params }) => {
        window.walletCalls.push(method);
        if (method === 'eth_accounts') return authorized ? [address] : [];
        if (method === 'eth_requestAccounts') { authorized = true; sessionStorage.setItem('test-wallet-authorized', '1'); return [address]; }
        if (method === 'eth_chainId') return '0x1863d';
        if (method === 'personal_sign') return window.testWalletSign(params[0]);
        if (method === 'wallet_getCapabilities') return {};
        throw new Error('Unsupported test RPC ' + method);
      },
    };
    window.addEventListener('eip6963:requestProvider', () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: {
      info: { uuid: 'a33b8e6f-d2cf-4caf-ae5d-efbc7fb682fa', name: 'MetaMask', rdns: 'io.metamask', icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>' }, provider: window.ethereum,
    } })));
  }, { address: account.address });
  await page.route('https://rpc.thekleos.xyz/rpc', async route => {
    const payload = route.request().postDataJSON(), result = request => ({ jsonrpc: '2.0', id: request.id, result: request.method === 'eth_chainId' ? '0x1863d' : '0x0' });
    await route.fulfill({ json: Array.isArray(payload) ? payload.map(result) : result(payload), headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  const base = process.env.STANDS_TEST_BASE_URL || 'http://localhost:5173';
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.locator('.wallet-button').click();
  await page.getByRole('dialog').getByRole('button', { name: /MetaMask/ }).click();
  await page.waitForFunction(() => document.querySelector('.wallet-button')?.classList.contains('connected'));
  assert.ok(!(await page.evaluate(() => window.walletCalls)).includes('personal_sign'));
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await page.locator('.wallet-button').click();
  await page.getByRole('button', { name: '签名登录', exact: true }).click();
  await page.getByText('已签名登录', { exact: true }).waitFor();
  const session = await page.evaluate(async () => (await (await fetch('/api/auth/session')).json()).data);
  assert.equal(session.authenticated, true); assert.equal(session.address, account.address.toLowerCase());
  await page.getByRole('button', { name: '关闭弹窗', exact: true }).click();
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelector('.wallet-button')?.classList.contains('connected'));
  await page.locator('.wallet-button').click();
  await page.getByText('已签名登录', { exact: true }).waitFor();
  await page.getByRole('button', { name: '关闭弹窗', exact: true }).click();
  await page.getByRole('button', { name: '我的', exact: true }).click();
  await page.locator('.profile-x-link').click();
  await page.getByRole('button', { name: '授权并绑定 X', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'X 授权尚未配置' }).waitFor();
  assert.equal(await page.locator('.account-suggestions').count(), 0);
  await page.getByRole('button', { name: '关闭弹窗', exact: true }).click();
  await page.evaluate(() => window.changeWallet('0x0000000000000000000000000000000000000456'));
  await page.locator('.wallet-button').click();
  await page.getByText('钱包已连接，尚未登录', { exact: true }).waitFor();
  await page.getByRole('button', { name: '断开连接', exact: true }).click();
  const loggedOut = await page.evaluate(async () => (await (await fetch('/api/auth/session')).json()).data);
  assert.equal(loggedOut.authenticated, false);
  assert.ok(!(await page.evaluate(() => window.walletCalls)).includes('eth_sendTransaction'));
  assert.deepEqual(errors, []);
  console.log('PASS wallet signature login, HttpOnly session restore, real X binding entry, missing configuration, account switch and logout');
} finally { await browser.close(); }
