import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { encodeFunctionResult,decodeFunctionData,multicall3Abi } from 'viem';
import fs from 'node:fs';
const factoryAbi=JSON.parse(fs.readFileSync('contracts/abi/StandsFactory.json','utf8'));
const deployment=JSON.parse(fs.readFileSync('contracts/elysium.json','utf8'));
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
const account = privateKeyToAccount(generatePrivateKey());
const relay = process.env.STANDS_TEST_RELAY_FAILURE === '1';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.exposeFunction('testWalletSign', message => account.signMessage({ message: { raw: message } }));
  await page.addInitScript(({ address, relay }) => {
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
        if(method==='wallet_addEthereumChain'){window.lastAddedChain=params[0];return null;}
        if(method==='wallet_switchEthereumChain')return null;
        if(method==='eth_sendTransaction'){window.txAttempts=(window.txAttempts||0)+1;window.lastTransaction=params[0];throw new Error(relay?'Kleos relay: only Kleos, ElysPump and BOXA trades are relayed':'User rejected transaction');}
        throw new Error('Unsupported test RPC ' + method);
      },
    };
    window.addEventListener('eip6963:requestProvider', () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: {
      info: { uuid: 'a33b8e6f-d2cf-4caf-ae5d-efbc7fb682fa', name: 'MetaMask', rdns: 'io.metamask', icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>' }, provider: window.ethereum,
    } })));
  }, { address: account.address, relay });
  await page.route(/https:\/\/rpc\.(eleos\.fun|thekleos\.xyz)(\/rpc)?\/?$/, async route => {
    const payload=route.request().postDataJSON();
    const respond=request=>{
      let result='0x0';
      if(request.method==='eth_chainId')result='0x1863d';
      if(request.method==='eth_getBalance')result='0x56bc75e2d63100000';
      if(request.method==='eth_call'){
        if(request.params[0].to.toLowerCase()==='0xca11bde05977b3631167028862be2a173976ca11'){
          const calls=decodeFunctionData({abi:multicall3Abi,data:request.params[0].data}).args[0];
          result=encodeFunctionResult({abi:multicall3Abi,functionName:'aggregate3',result:calls.map(call=>({success:true,returnData:encodeFunctionResult({abi:multicall3Abi,functionName:'getEthBalance',result:100000000000000000000n})}))});
        }else result=encodeFunctionResult({abi:factoryAbi,functionName:'createToken',result:1n});
      }
      if(request.method==='eth_getBlockByNumber')result={hash:deployment.genesisHash,number:'0x0',timestamp:'0x1',parentHash:deployment.genesisHash,transactions:[],gasLimit:'0x1c9c380',gasUsed:'0x0',difficulty:'0x0',size:'0x1',baseFeePerGas:'0x1'};
      return {jsonrpc:'2.0',id:request.id,result};
    };
    await route.fulfill({json:Array.isArray(payload)?payload.map(respond):respond(payload),headers:{'Access-Control-Allow-Origin':'*'}});
  });
  const base = process.env.STANDS_TEST_BASE_URL || 'http://localhost:5173';
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.locator('.wallet-button').click();
  await page.getByRole('dialog').getByRole('button', { name: /MetaMask/ }).click();
  await page.waitForFunction(() => document.querySelector('.wallet-button')?.classList.contains('connected'));
  assert.ok(!(await page.evaluate(() => window.walletCalls)).includes('personal_sign'));
  await page.waitForFunction(()=>document.querySelector('.wallet-button')?.textContent?.includes('100 HYPE'));
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await page.locator('.wallet-button').click();
  await page.getByRole('button', { name: '签名登录', exact: true }).click();
  await page.getByText('已签名登录', { exact: true }).waitFor();
  const session = await page.evaluate(async () => (await (await fetch('/api/auth/session')).json()).data);
  assert.equal(session.authenticated, true); assert.equal(session.address, account.address.toLowerCase());
  await page.getByRole('button', { name: '关闭弹窗', exact: true }).click();
  await page.locator('.rail nav').getByRole('button',{name:'创建',exact:true}).click();
  await page.getByRole('radio',{name:/自主发行/}).click();
  await page.getByLabel('代币名称',{exact:true}).fill('ABI Wiring Test');
  await page.getByLabel('代币简称',{exact:true}).fill('ABITEST');
  await page.locator('.create-form .consent input').check();
  await page.getByRole('button',{name:'预览并创建',exact:true}).click();
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=1);
  await page.getByRole('button',{name:'确认并发送交易',exact:true}).click();
  if(relay){
    await page.getByRole('alert').filter({hasText:'RPC 拒绝转发 Stands'}).waitFor();
    assert.equal(await page.getByRole('button',{name:'更新钱包 RPC',exact:true}).count(),0);
    assert.equal(await page.evaluate(()=>window.lastAddedChain),undefined);
    assert.equal(await page.evaluate(()=>window.txAttempts),1,'relay rejection must not automatically resend a transaction');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=1);
  }else await page.getByRole('alert').filter({hasText:'操作已取消'}).waitFor();
  const sent=await page.evaluate(()=>window.lastTransaction);
  assert.equal(sent.to.toLowerCase(),deployment.addresses.factory.toLowerCase());
  assert.equal(sent.value||'0x0','0x0');
  assert.equal(await page.getByText('链上交易已确认',{exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  await page.evaluate(async csrf=>{await fetch('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:'{}'})},session.csrfToken);
  if(relay)console.log('PASS relay rejection UI: no RPC update action, no automatic resend, no real transaction');
  console.log('Live creation UI: wallet session, factory ABI simulation, user rejection and no false confirmation passed; no transaction sent');
}finally{await browser.close()}
