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
  let balanceCalls=0,failBalance=false;
  await page.route(/https:\/\/rpc\.(eleos\.fun|thekleos\.xyz)(\/rpc)?\/?$/, async route => {
    const payload=route.request().postDataJSON();
    const respond=request=>{
      let result='0x0';
      if(request.method==='eth_chainId')result='0x1863d';
      if(request.method==='eth_getBalance')result='0x56bc75e2d63100000';
      if(request.method==='eth_call'){
        if(request.params[0].to.toLowerCase()==='0xca11bde05977b3631167028862be2a173976ca11'){
          balanceCalls++;
          const calls=decodeFunctionData({abi:multicall3Abi,data:request.params[0].data}).args[0];
          result=encodeFunctionResult({abi:multicall3Abi,functionName:'aggregate3',result:calls.map(call=>({success:!failBalance,returnData:failBalance?'0x':encodeFunctionResult({abi:multicall3Abi,functionName:'getEthBalance',result:100000000000000000000n})}))});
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
  await page.evaluate(()=>{
    window.balanceTexts=[];
    const node=document.querySelector('.wallet-button');
    new MutationObserver(()=>window.balanceTexts.push(node.textContent)).observe(node,{childList:true,subtree:true,characterData:true});
  });
  const initial=balanceCalls;
  await page.waitForTimeout(2500);
  assert.equal(balanceCalls,initial,'balances must not refresh every 2 seconds');
  failBalance=true;
  await page.waitForTimeout(3000);
  assert.equal(balanceCalls,initial+1,'balances refresh once after 5 seconds');
  assert.match(await page.locator('.wallet-button').textContent(),/100 HYPE/,'partial RPC failure must retain native balance');
  failBalance=false;
  await page.locator('.token-card').first().click();
  await page.locator('.detail-page').waitFor({timeout:30000});
  await page.waitForTimeout(1200);
  const texts=await page.evaluate(()=>window.balanceTexts);
  assert(!texts.some(text=>text.includes('—')||text.includes('NaN')),JSON.stringify(texts));
  assert.match(await page.locator('.wallet-button').textContent(),/100 HYPE/);
  assert.deepEqual(errors,[]);
  console.log('PASS wallet balances: 5-second polling, retained values on partial failures and page changes, no balance placeholder flicker');
}finally{await browser.close();}
