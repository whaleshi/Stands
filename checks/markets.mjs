import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { build } from 'esbuild';
await fs.mkdir('qa/markets',{recursive:true});
await build({entryPoints:['src/lib/market-catalog.ts','src/lib/demo-data.ts'],bundle:true,platform:'node',format:'esm',define:{'import.meta.env':JSON.stringify({VITE_DATA_MODE:'demo'})},outdir:'qa/market-model'});
const model=await import('../qa/market-model/market-catalog.js?at='+Date.now());
const {createInitialStore}=await import('../qa/market-model/demo-data.js?at='+Date.now());
const {externalAssets,catalog,selectMarkets,marketTotals,assetValuation,referenceVolumes,assetKey}=model;
const initial=createInitialStore(),assets=catalog(initial.tokens);
assert.equal(assets.length,14);assert.equal(new Set(assets.map(a=>a.id)).size,14);
assert.equal(assetKey(externalAssets[0].address.toUpperCase()),externalAssets[0].id);
assert.equal(selectMarkets(assets,externalAssets[0].address.toUpperCase(),'all','24','volume').length,1);
const names=selectMarkets(assets,'Day One','all','24','volume');assert.equal(names.length,2);assert.notEqual(names[0].address,names[1].address);
assert.equal(assets.filter(a=>a.id===externalAssets[0].id).length,1);assert.equal(externalAssets[0].venues.length,2);
for(const window of ['1','6','24']){
 const list=selectMarkets(assets,'','Boxa',window,'volume'),sum=marketTotals(list,window);
 assert.equal(sum.count,2);assert.ok(Math.abs(sum.volumeUsd-list.reduce((v,a)=>v+a.windows[window].volumeUsd,0))<.01);
 for(const asset of externalAssets){const volumes=referenceVolumes(asset),latest=volumes.at(-1).time;const actual=volumes.filter(v=>v.time>latest-Number(window)*3600).reduce((v,row)=>v+row.value,0);assert.ok(Math.abs(actual-asset.windows[window].volumeUsd)<.01);}
}
assert.equal(assetValuation(externalAssets[2]),externalAssets[2].priceUsd*16_800_000);
assert.equal(assetValuation(externalAssets[5]),externalAssets[5].priceUsd*84_000_000);
assert.ok(externalAssets.every(a=>a.state!=='available'));
console.log('PASS catalog identity, exact contract search, duplicate names, multi-pool merge, window reconciliation and per-token valuation basis');
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:1440,height:984},acceptDownloads:true});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
const url='http://127.0.0.1:4173/';
const nav=name=>page.locator('.rail nav').getByRole('button',{name,exact:true});
const financial=()=>page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('stands-release-v2'));return JSON.stringify({balance:s.balance,holdings:s.holdings,withdrawals:s.withdrawals,tokens:s.tokens});});
async function connect(){await page.locator('.wallet-button').click();await page.getByRole('dialog').getByRole('button',{name:'连接此钱包',exact:true}).click();await page.getByRole('dialog').waitFor({state:'detached'});}
try{
 await page.goto(url+'?page=markets',{waitUntil:'networkidle'});
 assert.deepEqual(await page.locator('.rail nav button').allTextContents(),['发现','行情','创建','平台币','个人中心']);
 assert.equal(await page.locator('.market-row').count(),14);
 assert.match(await page.locator('.market-row').first().innerText(),/Orbit Club/);
 await page.locator('.market-source-tabs').getByRole('button',{name:/^Boxa/}).click();assert.equal(await page.locator('.market-row').count(),2);
 await page.locator('.market-period').getByRole('button',{name:'1h',exact:true}).click();assert.match(await page.locator('.market-overview').innerText(),/1h/);
 await page.getByRole('button',{name:'排序方式',exact:true}).click();await page.getByRole('menuitemradio',{name:'市值',exact:true}).click();
 await page.locator('.market-source-tabs').getByRole('button',{name:/^全部/}).click();
 await page.getByLabel('搜索名称、简称或合约地址',{exact:true}).fill(externalAssets[0].address.toUpperCase());assert.equal(await page.locator('.market-row').count(),1);
 await page.locator('.market-row').click();assert.match(page.url(),/asset=elysium/);
 assert.equal(await page.locator('.verified-mark,.endorsement,.deadline-note,.opening-cap').count(),0);
 await page.locator('.chart-canvas canvas').waitFor();await page.waitForTimeout(1000);
 const colored=await page.locator('.chart-canvas canvas').evaluateAll(els=>els.reduce((sum,c)=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])>30&&d[i+3]>20)n++;return sum+n},0));assert.ok(colored>100,'historical chart must paint its price series');
 await page.getByRole('button',{name:'切换折线图',exact:true}).click();assert.equal(await page.getByRole('button',{name:'切换折线图',exact:true}).getAttribute('aria-pressed'),'true');
 await page.locator('.external-venue-top').getByRole('button',{name:'HYPE / ORB',exact:true}).click();assert.equal(await page.locator('.chart-canvas canvas').count(),0);assert.match(await page.locator('.chart-empty-state').innerText(),/此池行情待同步/);
 await page.locator('.external-venue-top').getByRole('button',{name:'Boxa · HYPE',exact:true}).click();
 await page.locator('.activity-panel').getByRole('button',{name:'项目资料',exact:true}).click();assert.match(await page.locator('.external-project-facts').innerText(),/100,000,000[\s\S]*78,000,000/);assert.ok(!/1,000,000,000|60 HYPE/.test(await page.locator('.external-project-facts').innerText()));
 await page.locator('.activity-panel').getByRole('button',{name:'成交',exact:true}).click();await page.getByRole('button',{name:'Stands 入口',exact:true}).click();assert.match(await page.locator('.activity-panel').innerText(),/交易记录待同步/);
 await connect();const untouched=await financial();
 await page.getByLabel('外部币交易金额',{exact:true}).fill('0.5');await page.getByLabel('外部币滑点百分比',{exact:true}).fill('2.5');
 assert.equal(await page.locator('.external-trade-panel .primary').isDisabled(),true);assert.match(await page.locator('.quote-facts').innerText(),/Stands 服务费 · 1%[\s\S]*—/);
 await page.getByRole('button',{name:'充值 HYPE',exact:true}).click();assert.match(page.url(),/from=external/);await page.reload({waitUntil:'networkidle'});await page.getByRole('button',{name:'返回买卖',exact:true}).click();
 assert.equal(await page.getByLabel('外部币交易金额',{exact:true}).inputValue(),'0.5');assert.equal(await page.getByLabel('外部币滑点百分比',{exact:true}).inputValue(),'2.5');assert.equal(await financial(),untouched);
 await page.locator('.back').click();assert.equal(await page.getByLabel('搜索名称、简称或合约地址',{exact:true}).inputValue(),externalAssets[0].address.toUpperCase());
 console.log('PASS filters, contract-first search, historical chart/mode/pool states, original supplies, disabled external routes and bridge/back draft preservation');
 await nav('个人中心').click();assert.equal(await page.getByRole('button',{name:'我的资产',exact:true}).getAttribute('aria-pressed'),'true');assert.equal(await page.locator('.asset-position').count(),4);
 await page.locator(`[data-position="${externalAssets[0].id}"]`).getByRole('button',{name:'卖出',exact:true}).click();assert.equal(await page.locator('.external-trade-panel .trade-switch .active').innerText(),'卖出');
 await page.getByRole('button',{name:'25%',exact:true}).click();const quantity=await page.getByLabel('外部币交易金额',{exact:true}).inputValue();assert.equal(quantity,'3125');
 await page.reload({waitUntil:'networkidle'});assert.equal(await page.getByLabel('外部币交易金额',{exact:true}).inputValue(),quantity);
 await page.locator('.back').click();await page.getByRole('button',{name:'提现',exact:true}).click();assert.equal(await page.locator('.bridge-switch .active').innerText(),'提现');
 assert.deepEqual(await page.locator('.bridge-network-top b').allTextContents(),['Elysium','HyperEVM']);await page.getByRole('button',{name:'充值',exact:true}).click();await page.reload({waitUntil:'networkidle'});assert.equal(await page.locator('.bridge-switch .active').innerText(),'充值');
 await page.getByRole('button',{name:'返回资产',exact:true}).click();await page.locator('.wallet-button').click();assert.equal(await page.locator('.wallet-tools button').count(),3);await page.getByRole('dialog').getByRole('button',{name:'我的资产',exact:true}).click();
 console.log('PASS unified native/external wallet positions, sell entry, sell draft refresh, wallet tools and bidirectional bridge refresh');
 await nav('行情').click();await page.getByLabel('搜索名称、简称或合约地址',{exact:true}).fill('MIRA');await page.locator('.market-row').click();assert.match(page.url(),/token=mira&from=markets/);assert.equal(await page.locator('.detail-person .verified-mark').count(),1);
 await page.getByLabel('买入 HYPE 金额',{exact:true}).fill('.1');await page.getByRole('button',{name:'预览买入',exact:true}).click();await page.getByRole('button',{name:'确认买入',exact:true}).click();await page.getByRole('heading',{name:'交易已完成',exact:true}).waitFor();await page.getByRole('button',{name:'关闭弹窗',exact:true}).click();
 await nav('个人中心').click();assert.equal(await page.locator(`[data-position="${assetKey(initial.tokens[0].address)}"]`).count(),1);await page.locator(`[data-position="${assetKey(initial.tokens[0].address)}"]`).getByRole('button',{name:'卖出',exact:true}).click();assert.equal(await page.locator('.trade-switch .active').innerText(),'卖出');
 await page.getByRole('button',{name:'25%',exact:true}).click();await page.getByRole('button',{name:'预览卖出',exact:true}).click();await page.getByRole('button',{name:'确认卖出',exact:true}).click();await page.getByRole('heading',{name:'交易已完成',exact:true}).waitFor();await page.getByRole('button',{name:'关闭弹窗',exact:true}).click();
 console.log('PASS Stands token trading via Markets, purchase reflected in Assets and holding-to-sell completion');
 await page.locator('.wallet-button').click();await page.getByRole('button',{name:'断开连接',exact:true}).click();await nav('个人中心').click();await page.locator('.profile-x-link').click();assert.equal(await page.getByRole('status').innerText(),'请先连接钱包');assert.equal(await page.getByRole('dialog').count(),0);
 const center=await page.locator('.rail-about').evaluate(el=>{const a=el.getBoundingClientRect(),b=el.querySelector('svg').getBoundingClientRect();return {x:(a.left+a.right-b.left-b.right)/2,y:(a.top+a.bottom-b.top-b.bottom)/2};});assert.ok(Math.abs(center.x)<.5&&Math.abs(center.y)<.5);
 console.log('PASS exact wallet-first Toast and centered information icon');
 const matrix=await browser.newContext({reducedMotion:'reduce'}),m=await matrix.newPage();m.on('pageerror',e=>errors.push(e.message));
 for(const width of [320,390,768,1440])for(const language of ['zh','en'])for(const theme of ['light','dark']){
  await m.setViewportSize({width,height:984});await m.goto(url,{waitUntil:'networkidle'});await m.evaluate(({language,theme})=>{localStorage.setItem('stands-language',language);localStorage.setItem('stands-theme',JSON.stringify(theme));sessionStorage.setItem('stands-wallet-connected','1');},{language,theme});
  for(const path of ['?page=markets','?asset='+encodeURIComponent(externalAssets[0].id),'?page=profile']){
   await m.goto(url+path,{waitUntil:'networkidle'});assert.ok(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${width}/${language}/${theme}/${path}: overflow`);
   if(language==='en')assert.ok(!/[\u3400-\u9fff]/.test(await m.locator('main').innerText()),`${path}: untranslated text`);
   if([390,1440].includes(width)&&language==='zh')await m.screenshot({path:`qa/markets/${path.includes('asset')?'external':path.includes('profile')?'assets':'markets'}-${width}-${theme}.png`,fullPage:true});
  }
 }
 assert.deepEqual(errors,[]);console.log('PASS 48 responsive market/external/asset variants in Chinese/English and light/dark with no page errors');
}finally{await browser.close();}
