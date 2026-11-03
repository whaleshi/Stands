import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
await fs.mkdir('qa/handoff',{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:984},reducedMotion:'reduce',acceptDownloads:true});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const url='http://localhost:4173/';
try{
 await page.goto(url+'?page=create',{waitUntil:'networkidle'});
 assert.equal(await page.getByRole('radio',{name:/^邀请本人站台/}).getAttribute('aria-checked'),'true');
 assert.equal(await page.getByRole('radio',{name:/^自主发行/}).getAttribute('aria-checked'),'false');
 assert.match(await page.locator('.launch-preview').innerText(),/45%/);
 await page.getByRole('radio',{name:/^自主发行/}).click();await page.reload({waitUntil:'networkidle'});
 assert.equal(await page.getByRole('radio',{name:/^自主发行/}).getAttribute('aria-checked'),'true');
 await page.getByRole('radio',{name:/^邀请本人站台/}).click();
 for(const width of [390,1440])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height:984});await page.waitForTimeout(150);
  await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
  const styles=await page.locator('.create-form input[placeholder],.create-form textarea[placeholder]').evaluateAll(els=>els.map(el=>{const s=getComputedStyle(el,'::placeholder');return {size:s.fontSize,weight:s.fontWeight,color:s.color,opacity:s.opacity};}));
  assert.ok(styles.length>=8);for(const s of styles){assert.deepEqual(s,styles[0]);assert.equal(s.size,width===390?'16px':'14px');assert.equal(s.weight,'450');}
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.screenshot({path:`qa/handoff/create-${width}-${theme}.png`});
 }
 console.log('PASS default invite, intentional choice persistence, unified hints in PC/H5 and both themes');
 for(const [draft,expected] of [[{name:'',mode:'self'},'invite'],[{name:'Saved work',mode:'self'},'self'],[{name:'',mode:'self',modeChosen:true},'self']]){
  await page.evaluate(draft=>sessionStorage.setItem('stands-create-draft',JSON.stringify(draft)),draft);await page.reload({waitUntil:'networkidle'});
  assert.equal(await page.getByRole('radio',{name:expected==='invite'?/^邀请本人站台/:/^自主发行/}).getAttribute('aria-checked'),'true');
 }
 await page.getByLabel('代币名称',{exact:true}).fill('Keep my draft');
 await page.locator('.page-heading .text-button').click();
 await page.locator('.rules-page-header').waitFor();
 assert.match(page.url(),/page=rules/);assert.equal(await page.locator('.rule-story').count(),3);
 await page.evaluate(()=>window.scrollTo(0,1000));
 const sticky=await page.locator('.rules-page-header').boundingBox();
 const top=await page.locator('.topbar').boundingBox();assert.ok(Math.abs(sticky.y-top.height)<2);
 await page.locator('.rules-back').click();await page.locator('.create-form').waitFor();
 assert.equal(await page.getByLabel('代币名称',{exact:true}).inputValue(),'Keep my draft');
 console.log('PASS secondary rules route, sticky header, three stories and back-to-draft preservation');
 for(const width of [390,1440]){
  await page.setViewportSize({width,height:984});await page.waitForTimeout(150);await page.goto(url+'?page=bridge',{waitUntil:'networkidle'});
  for(const direction of ['充值','提现']){
   await page.locator('.bridge-switch').getByRole('button',{name:direction,exact:true}).click();
   const styles=await page.locator('.bridge-network-top').evaluateAll(els=>els.map(el=>[...el.children].map(child=>{const s=getComputedStyle(child);return {size:s.fontSize,weight:s.fontWeight};})));
   for(const row of styles)assert.deepEqual(row[0],row[1]);
  }
 }
 console.log('PASS bridge network names match From/To type in both directions and sizes');
 await page.goto(url+'?page=platform',{waitUntil:'networkidle'});
 assert.equal(await page.getByRole('button',{name:'交易待开放',exact:true}).isDisabled(),true);
 assert.equal(await page.getByRole('button',{name:'切换 K 线图',exact:true}).getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('.platform-price-panel canvas').count(),0);
 assert.match(await page.locator('.platform-price-panel').innerText(),/等待开盘/);
 assert.equal(await page.locator('.platform-market-facts dd').allTextContents().then(v=>v.join('|')),'—|—|—');
 await page.getByLabel('平台币交易金额',{exact:true}).fill('0.5');
 await page.getByLabel('平台币滑点百分比',{exact:true}).fill('2');
 await page.getByRole('button',{name:'充值 HYPE',exact:true}).click();assert.match(page.url(),/from=platform/);
 await page.getByRole('button',{name:'返回平台币',exact:true}).click();
 assert.equal(await page.getByLabel('平台币交易金额',{exact:true}).inputValue(),'0.5');assert.equal(await page.getByLabel('平台币滑点百分比',{exact:true}).inputValue(),'2');
 await page.locator('#platform-records').getByRole('button',{name:'机制与发行资料',exact:true}).click();
 assert.match(await page.locator('#platform-records').innerText(),/1,000,000,000[\s\S]*60 HYPE[\s\S]*0% \/ 0%/);
 console.log('PASS unissued platform: empty market, candle default, no fake waveform, known issuance and bridge draft return');
 for(const [id,copy] of [['mira',/已认领.*站台份额/],['kai',/待认领奖励/],['echo',/历史奖励已转入回购/]]){
  await page.goto(url+'?token='+id,{waitUntil:'networkidle'});await page.getByRole('button',{name:'分享代币',exact:true}).click();
  const dialog=page.getByRole('dialog');assert.match(await dialog.locator('textarea').inputValue(),copy);
  assert.ok(!/买入费|卖出费/.test(await dialog.innerText()));
  const poster=dialog.locator('.share-poster canvas');assert.equal(await poster.getAttribute('width'),'1200');assert.equal(await poster.getAttribute('height'),'630');
  await dialog.getByRole('button',{name:'保存图片',exact:true}).waitFor();
  await page.waitForFunction(()=>!document.querySelector('.share-poster-tools button').disabled);
  const downloading=page.waitForEvent('download');await dialog.getByRole('button',{name:'保存图片',exact:true}).click();
  const download=await downloading;const target='qa/handoff/'+id+'-share.png';await download.saveAs(target);
  const png=await fs.readFile(target);assert.equal(png.readUInt32BE(16),1200);assert.equal(png.readUInt32BE(20),630);
  await dialog.locator('textarea').fill('My own post');
  assert.match(await dialog.getByRole('link',{name:'发布到 X',exact:true}).getAttribute('href'),/My%20own%20post/);
  await dialog.getByRole('button',{name:'关闭弹窗',exact:true}).click();await dialog.waitFor({state:'detached'});
 }
 console.log('PASS 1200×630 PNG downloads, pending/expired/claimed share copy, no tax copy and editable X intent');
 for(const width of [320,390,768,1440])for(const language of ['zh','en'])for(const theme of ['light','dark']){
  await page.setViewportSize({width,height:984});await page.waitForTimeout(150);await page.evaluate(({language,theme})=>{localStorage.setItem('stands-language',language);localStorage.setItem('stands-theme',JSON.stringify(theme));},{language,theme});
  await page.goto(url+'?page=platform',{waitUntil:'networkidle'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${width}/${language}/${theme}: platform overflow`);
  if(language==='en')assert.ok(!/[\u3400-\u9fff]/.test(await page.locator('main').innerText()));
  if((width===390||width===1440)&&language==='zh')await page.screenshot({path:`qa/handoff/platform-${width}-${theme}.png`,fullPage:true});
 }
 console.log('PASS 16 responsive bilingual platform variants');
 await page.goto(url+'?token=mira',{waitUntil:'networkidle'});
 const disclosure=page.locator('.launch-info-panel');assert.equal(await disclosure.getAttribute('open'),null);
 await disclosure.locator(':scope>summary').focus();await page.keyboard.press('Enter');assert.equal(await disclosure.getAttribute('open'),'');
 await page.reload({waitUntil:'networkidle'});assert.equal(await disclosure.getAttribute('open'),null);
 assert.deepEqual(errors,[]);console.log('PASS default-collapsed issuance, keyboard opening, refresh reset and no browser errors');
}finally{await browser.close();}
