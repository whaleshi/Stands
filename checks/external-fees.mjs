import { chromium } from 'playwright';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
await fs.mkdir('qa/external-fees',{recursive:true});
await build({entryPoints:['src/lib/external-fees.ts','src/lib/market-catalog.ts'],bundle:true,platform:'node',format:'esm',define:{'import.meta.env':JSON.stringify({VITE_DATA_MODE:'demo'})},outdir:'qa/external-fee-model'});
const model=await import('../qa/external-fee-model/external-fees.js?'+Date.now());
const {externalAssets}=await import('../qa/external-fee-model/market-catalog.js?'+Date.now());
const {externalFeeAllocation,validExternalQuote,validExternalExecution,externalFeeTotals,addKnown}=model;
assert.deepEqual(externalFeeAllocation(100),{serviceFeeHype:1,buybackHype:.2,platformIncomeHype:.8});
assert.deepEqual(externalFeeAllocation(80),{serviceFeeHype:.8,buybackHype:.16,platformIncomeHype:.64});
assert.deepEqual(externalFeeAllocation(1e-8),{serviceFeeHype:1e-10,buybackHype:2e-11,platformIncomeHype:8e-11});
assert.equal(addKnown(.1,.2),.3);
assert.equal(addKnown(3,null),null);assert.equal(addKnown(0,0),0);
const now=Date.now(),wallet='0x71C4A3c9e52D6f83b1aE8640C35209dE6a7B8a2F';
const q={assetId:externalAssets[0].id,wallet,side:'buy',input:100,slippage:1,venueId:'auto',id:'q1',network:'Elysium',venue:'Boxa · HYPE',poolAddress:externalAssets[0].venues[0].pool,expiresAt:now+30000,feeBaseHype:100,...externalFeeAllocation(100),protocolFees:[{label:'Pool',amount:1,symbol:'HYPE'}],expectedReceived:98,minReceived:97.02,gasHype:2,priceImpact:.5};
assert.ok(validExternalQuote(q));assert.ok(validExternalQuote({...q,feeBaseHype:80,...externalFeeAllocation(80)}));
assert.equal(validExternalQuote({...q,serviceFeeHype:2}),false);
assert.equal(validExternalQuote({...q,input:1e-12,feeBaseHype:1e-10,...externalFeeAllocation(1e-10)}),false);
assert.equal(validExternalQuote({...q,side:'sell',expectedReceived:100}),false);
assert.ok(validExternalQuote({...q,side:'sell',expectedReceived:99,minReceived:98.01}));
const execution={id:'r1',quoteId:q.id,assetId:q.assetId,wallet,side:'buy',input:100,venue:q.venue,submittedAt:now,txHash:'0x'+'a'.repeat(64),status:'confirmed',actual:{feeBaseHype:100,...externalFeeAllocation(100),netReceived:98,collectedAt:now}};
assert.ok(validExternalExecution(execution));assert.equal(validExternalExecution({...execution,status:'failed'}),false);
assert.equal(validExternalExecution({...execution,actual:{}}),false);
const failed={...execution,id:'r2',txHash:'0x'+'b'.repeat(64),status:'failed',actual:undefined};
assert.ok(validExternalExecution(failed));
assert.equal(externalFeeTotals(null),null);
const empty=externalFeeTotals({updatedAt:now,executions:[],buybacks:[]});assert.equal(empty.serviceFeeHype,0);assert.equal(empty.burned,0);
const total=externalFeeTotals({updatedAt:now,executions:[execution,execution,failed],buybacks:[]});
assert.equal(total.serviceFeeHype,1);assert.equal(total.buybackHype,.2);assert.equal(total.platformIncomeHype,.8);assert.equal(total.spentHype,0);assert.equal(total.burned,0);
const uncollected=externalFeeTotals({updatedAt:now,executions:[{...execution,actual:{...execution.actual,collectedAt:null}}],buybacks:null});assert.equal(uncollected.serviceFeeHype,1);assert.equal(uncollected.buybackHype,0);assert.equal(uncollected.spentHype,null);
assert.equal(externalFeeTotals({updatedAt:now,executions:[execution],buybacks:[]},now+1).buybackHype,0);
console.log('PASS 1% fee basis, refunds/gas separation, 20/80 conservation, once-per-execution deduplication, failed/uncollected receipts and unknown-vs-zero');

// This adapter exists only in the ignored QA bundle, never in the shipped app.
await fs.writeFile('qa/external-fees/entry.tsx',`
import React from 'react';import{createRoot}from'react-dom/client';import'@fontsource-variable/manrope';
import '../../src/styles/global.css';import '../../src/styles/overrides.css';import App from '../../src/app/App';
import {I18nProvider}from'../../src/providers/I18nProvider';import{ProductProvider}from'../../src/providers/ProductProvider';
import{ExternalTradingProvider}from'../../src/providers/ExternalTradingProvider';import RuleStory from '../../src/components/rules/scenes/RuleStory';
const params=new URLSearchParams(location.search),mode=params.get('case')||'success';
const stamp=Date.now(),hash=n=>'0x'+n.toString(16).padStart(64,'0');let count=0,nonce=0,receipts=JSON.parse(localStorage.getItem('stands-external-receipts-v1')||'[]');const quotes=new Map();
window.__submits=0;window.__records=()=>receipts;
const adapter={supports:()=>true,balances:async()=>({hype:1000,tokens:100000}),
quote:async r=>{const base=r.side==='buy'?r.input:100,fee=base*.01,buyback=fee*.2,q={...r,id:'quote-'+(++nonce),network:'Elysium',venue:'Boxa · HYPE',poolAddress:'0x'+('f'.repeat(40)),expiresAt:Date.now()+30000,feeBaseHype:base,serviceFeeHype:mode==='invalid'?fee*2:fee,buybackHype:buyback,platformIncomeHype:fee-buyback,protocolFees:[{label:'Pool',amount:1,symbol:'HYPE'}],expectedReceived:r.side==='buy'?base-fee-1:base-fee,minReceived:(r.side==='buy'?base-fee-1:base-fee)*.99,gasHype:.00012,priceImpact:.5};quotes.set(q.id,q);return q;},
submit:async q=>{window.__submits++;if(mode==='cancel')throw new Error('cancelled');await new Promise(r=>setTimeout(r,100));return{id:'test-'+(++count),txHash:hash(count),explorerUrl:'https://example.com/tx/'+hash(count)};},
receipt:async row=>{await new Promise(r=>setTimeout(r,450));if(mode==='unknown')throw new Error('query unavailable');if(row.status==='confirmed')return row;const q=quotes.get(row.quoteId);const out=mode==='failed'?{...row,status:'failed'}:{...row,status:'confirmed',actual:{feeBaseHype:q.feeBaseHype,serviceFeeHype:q.serviceFeeHype,buybackHype:q.buybackHype,platformIncomeHype:q.platformIncomeHype,netReceived:q.expectedReceived,collectedAt:Date.now()}};receipts=[out,...receipts.filter(r=>r.txHash!==out.txHash)];return out;},
trades:async()=>receipts,fees:async()=>({updatedAt:Date.now(),executions:receipts,buybacks:[],nativeFunding:{protocolFeesHype:100,platformIncomeHype:30,collections:[['self',30],['invite',10],['expired',5]].map(([source,hype],i)=>({id:'native-'+i,source,hype,at:stamp,txHash:hash(100+i)}))}})};
const story=params.has('story');document.documentElement.dataset.theme=params.get('theme')||'light';
createRoot(document.getElementById('root')).render(<I18nProvider><ProductProvider><ExternalTradingProvider adapter={adapter}>{story?<div style={{maxWidth:752,padding:'0 16px',margin:'0 auto'}}><RuleStory kind="external-fees" theme={params.get('theme')==='dark'?'dark':'light'}/></div>:<App/>}</ExternalTradingProvider></ProductProvider></I18nProvider>);
`);
await build({entryPoints:['qa/external-fees/entry.tsx'],bundle:true,format:'esm',jsx:'automatic',outfile:'qa/external-fees/app.js',loader:{'.woff2':'file','.woff':'file'},assetNames:'assets/[name]-[hash]',define:{'process.env.NODE_ENV':'"production"'}});
await fs.writeFile('qa/external-fees/index.html','<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script type="module" src="/app.js"></script></html>');
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname),relative=name==='/'?'index.html':name.slice(1);if(relative.includes('..')){res.writeHead(400);res.end();return;}try{let file=path.resolve('qa/external-fees',relative);try{await fs.access(file);}catch{file=path.resolve('public',relative);}const data=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(data);}catch{res.writeHead(404);res.end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port+'/';
const browser=await chromium.launch({channel:'chrome',headless:true});const errors=[];
try{
 const context=await browser.newContext({viewport:{width:1440,height:984},permissions:['clipboard-read','clipboard-write'],reducedMotion:'reduce'}),p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://127.0.0.1:4173/?page=markets',{waitUntil:'networkidle'});
 const row=p.locator('.market-row').first();await row.getByRole('button',{name:'复制合约地址 ORB',exact:true}).click();
 assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),externalAssets[0].address);assert.match(p.url(),/page=markets/);assert.equal(await row.locator('.market-contract-copy').getAttribute('title'),'已复制');
 assert.match(await p.locator('.market-table-head').innerText(),/价格 \/ 市值/);assert.equal(await p.locator('.market-coverage-note').count(),0);assert.ok(!(await p.locator('.market-liquidity').first().innerText()).includes('储备'));
 await row.locator('.market-row-open').focus();await p.keyboard.press('Enter');assert.match(p.url(),/asset=elysium/);
 await p.getByLabel('外部币交易金额',{exact:true}).fill('100');assert.match(await p.locator('.quote-facts').innerText(),/服务费 · 1%\s*—/);assert.ok(await p.locator('.external-trade-panel .primary').isDisabled());
 await p.goto('http://127.0.0.1:4173/?page=platform',{waitUntil:'networkidle'});assert.equal(await p.locator('.platform-source-facts .fact').count(),4);assert.match(await p.locator('.platform-source-facts .fact').last().innerText(),/20%[\s\S]*— HYPE/);assert.match(await p.locator('.platform-revenue').innerText(),/30%[\s\S]*80%[\s\S]*— HYPE/);
 await p.goto('http://127.0.0.1:4173/?page=rules',{waitUntil:'networkidle'});assert.equal(await p.locator('.rule-story').count(),4);assert.match(await p.locator('#rule-section-4').innerText(),/0.2 HYPE[\s\S]*0.8 HYPE/);
 console.log('PASS contract-copy without navigation, accessible row opening, clean market labels, unquoted fee —, fourth source and shared bilingual rules');

 for(const mode of ['success','failed','unknown','cancel','invalid']){
  const c=await browser.newContext({viewport:{width:1440,height:984},reducedMotion:'reduce'});await c.addInitScript(()=>sessionStorage.setItem('stands-wallet-connected','1'));const page=await c.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url+'?asset='+encodeURIComponent(externalAssets[0].id)+'&case='+mode,{waitUntil:'networkidle'});
  const before=await page.evaluate(()=>localStorage.getItem('stands-release-v2'));
  await page.getByLabel('外部币交易金额',{exact:true}).fill('100');const preview=page.locator('.external-trade-panel .primary');
  if(mode==='invalid'){await page.getByText('报价暂不可用',{exact:true}).first().waitFor();assert.ok(await preview.isDisabled());assert.equal(await page.evaluate(()=>window.__submits),0);await c.close();continue;}
  await preview.getByText('预览买入',{exact:true}).waitFor();await preview.click();const dialog=page.getByRole('dialog');assert.match(await dialog.locator('.external-fee-allocation').innerText(),/1 HYPE[\s\S]*0.2 HYPE[\s\S]*0.8 HYPE/);assert.match(await dialog.locator('.external-confirm-facts').innerText(),/98 ORB[\s\S]*97.02 ORB/);
  await dialog.getByRole('button',{name:'确认买入',exact:true}).click();
  if(mode==='cancel'){await dialog.getByRole('alert').waitFor();assert.match(await dialog.getByRole('alert').innerText(),/输入已保留/);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('stands-external-receipts-v1')||'[]').length),0);}
  else {await dialog.locator('.external-result-note').waitFor();await page.waitForTimeout(700);const result=await dialog.locator('.external-result-note').innerText();assert.match(result,mode==='success'?/交易已完成[\s\S]*20%[\s\S]*80%/:mode==='failed'?/未成功执行，不收取/:/状态待核对/);assert.equal(await page.evaluate(()=>window.__submits),1);if(mode==='success')assert.match(await dialog.locator('.external-receipt').innerText(),/已归集/);if(mode==='failed')assert.match(await dialog.locator('.external-receipt').innerText(),/Stands 服务费\s*0 HYPE/);}
  await dialog.getByRole('button',{name:'关闭弹窗',exact:true}).click();assert.equal(await page.getByLabel('外部币交易金额',{exact:true}).inputValue(),'100');
  assert.equal(await page.evaluate(()=>localStorage.getItem('stands-release-v2')),before,'external execution must not alter native vaults or claimable user income');
  if(mode==='success'){
   await page.getByRole('button',{name:'刷新报价',exact:true}).click();await page.locator('.external-trade-panel .trade-switch').getByRole('button',{name:'卖出',exact:true}).click();await page.getByLabel('外部币交易金额',{exact:true}).fill('100');await page.getByRole('button',{name:'预览卖出',exact:true}).click();assert.match(await page.getByRole('dialog').locator('.external-confirm-facts').innerText(),/99 HYPE[\s\S]*98.01 HYPE/);await page.getByRole('dialog').getByRole('button',{name:'确认卖出',exact:true}).click();await page.waitForTimeout(900);await page.getByRole('dialog').getByRole('button',{name:'关闭弹窗',exact:true}).click();
   await page.locator('.rail nav').getByRole('button',{name:'平台币',exact:true}).click();assert.match(await page.locator('.platform-summary').innerText(),/45.4000[\s\S]*0.0000[\s\S]*0[\s\S]*45.4000/);assert.match(await page.locator('.platform-source-facts .fact').last().innerText(),/0.4 HYPE/);assert.match(await page.locator('.platform-revenue').innerText(),/1.6 HYPE[\s\S]*31.6 HYPE/);
   const widths=await page.locator('.platform-source-bars>span').evaluateAll(els=>els.map(el=>parseFloat(el.style.width)));assert.ok(Math.abs(widths.reduce((a,b)=>a+b,0)-100)<.001);
   await page.locator('#platform-records').getByRole('button',{name:'回购与销毁',exact:true}).click();await page.getByRole('button',{name:'归集来源',exact:true}).click();await page.locator('.platform-source-filter').getByRole('button',{name:/外部交易服务费/}).click();assert.equal(await page.locator('.collection-record').count(),2);assert.match(await page.locator('.collection-record').first().innerText(),/已归集/);
   await page.screenshot({path:'qa/external-fees/funded-platform.png',fullPage:true});
  }
  if(mode==='unknown'){await page.reload({waitUntil:'networkidle'});assert.match(await page.locator('.external-trade-panel .primary').innerText(),/已有待确认交易/);assert.equal(await page.evaluate(()=>window.__submits),0);await page.getByRole('button',{name:'查看交易进度',exact:true}).click();assert.equal(await page.locator('.external-history>details').count(),1);}
  await c.close();
 }
 console.log('PASS buy/sell net receipts and fee split, cancellation, failure, pending recovery, invalid quote rejection, source sums and immutable user-income vaults');
 for(const width of [320,390,880,1440])for(const lang of ['zh','en'])for(const theme of ['light','dark']){
  await p.setViewportSize({width,height:984});await p.goto('http://127.0.0.1:4173/',{waitUntil:'networkidle'});await p.evaluate(({lang,theme})=>{localStorage.setItem('stands-language',lang);localStorage.setItem('stands-theme',JSON.stringify(theme));},{lang,theme});
  for(const route of ['?asset='+encodeURIComponent(externalAssets[0].id),'?page=platform']){await p.goto('http://127.0.0.1:4173/'+route,{waitUntil:'networkidle'});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(lang==='en')assert.ok(!/[\u3400-\u9fff]/.test(await p.locator('main').innerText()));if([390,1440].includes(width)&&lang==='zh')await p.screenshot({path:'qa/external-fees/'+(route.includes('asset')?'detail':'platform')+'-'+width+'-'+theme+'.png',fullPage:true});}
 }
 assert.deepEqual(errors,[]);console.log('PASS 32 responsive external-fee/platform variants, both languages and themes, with no page errors');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
