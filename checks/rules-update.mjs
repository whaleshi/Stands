import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { build } from "esbuild";
await fs.mkdir("qa/rules", { recursive: true });
await build({entryPoints:["src/components/rules/content.ts"],bundle:true,platform:"node",format:"esm",outfile:"qa/rules-content.mjs"});
const {rulesIntro,ruleSections}=await import("../qa/rules-content.mjs?at="+Date.now());
assert.equal(ruleSections.length,12);
for(const section of [{blocks:rulesIntro},...ruleSections])for(const b of section.blocks){
 if(b.type==="table"){assert.equal(b.headers[0].length,b.headers[1].length);assert.equal(b.rows[0].length,b.rows[1].length);for(const locale of [0,1])for(const row of b.rows[locale])assert.equal(row.length,b.headers[locale].length);}
 if(b.type==="list")assert.equal(b.items[0].length,b.items[1].length);
}
const browser=await chromium.launch({channel:"chrome",headless:true});
const context=await browser.newContext({viewport:{width:1113,height:984}}),page=await context.newPage(),errors=[];
page.on("pageerror",error=>errors.push(error.message));
let groups=0;const pass=name=>{groups++;console.log("PASS "+name);};
const openRules=async()=>{await page.locator(".banner-actions .rules-entry").click();await page.locator(".public-rules>section").first().waitFor();await page.waitForTimeout(400);};
try{
 await page.goto("http://localhost:4173/",{waitUntil:"networkidle"});
 await openRules();
 assert.equal(await page.locator(".public-rules>section").count(),12);
 assert.equal(await page.locator(".public-rules table").count(),10);
 assert.match(await page.locator(".rules-updated").innerText(),/2026 年 11 月 3 日/);
 assert.match(await page.locator("#rule-section-6").innerText(),/0.10 HYPE[\s\S]*0.60 HYPE/);
 assert.match(await page.locator("#rule-section-9").innerText(),/100%[\s\S]*均为 0[\s\S]*均为 0，Gas 另计/);
 await page.locator(".rules-toc").getByRole("button",{name:/手续费如何分配/}).click();
 await page.waitForTimeout(600);
 await page.screenshot({path:"qa/rules/allocation-pc.png"});
 const head=await page.locator(".rules-page-header").boundingBox();
 await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
 const after=await page.locator(".rules-page-header").boundingBox();
 assert.ok(Math.abs(head.y-after.y)<1);
 assert.equal(await page.getByRole("dialog").count(),0);
 assert.equal(await page.locator(".rule-story").count(),3);
 await page.locator(".rules-back").click();
 await page.locator(".brand-banner").waitFor();
 pass("complete bilingual rulebook structure, allocation examples, platform rules, contents navigation and standalone route, three stories and fixed secondary header");

 await page.goto("http://localhost:4173/token/echo",{waitUntil:"networkidle"});
 await page.locator(".chart-canvas canvas").waitFor();await page.waitForTimeout(1100);
 assert.equal(await page.locator(".price-head .price").innerText(),"$0.000002286");
 assert.deepEqual(await page.locator(".detail-market-stats dd").allTextContents(),["$2.29K","$695.8","31","12.90%","$2.2K"]);
 assert.match(await page.locator(".chart-toolbar").innerText(),/价格 · USD/);
 assert.equal((await page.locator(".chart-status").innerText()).trim(),"ECHO / HYPE · Tax 2% 买入 · 4% 卖出");
 assert.ok(!/nHYPE|价格走势/.test(await page.locator(".price-panel").innerText()));
 const count=await page.locator(".detail-market-stats dd").nth(2).innerText();
 await page.locator(".wallet-button").click();
 await page.getByRole("button",{name:"连接此钱包",exact:true}).click();
 await page.getByRole("dialog").waitFor({state:"detached"});
 assert.equal(await page.locator(".detail-market-stats dd").nth(2).innerText(),count);
 await page.locator(".activity-panel").getByRole("button",{name:"持仓",exact:true}).click();
 const top10=await page.locator(".holder-line>b").allTextContents();
 assert.ok(Math.abs(top10.reduce((sum,value)=>sum+parseFloat(value),0)-12.90)<.06);
 assert.equal(await page.locator(".first-buy-panel").count(),0);
 assert.equal(await page.locator(".launch-info-panel h2").innerText(),"发行资料");
 assert.equal(await page.locator(".launch-info-panel").getAttribute("open"),null);
 await page.locator(".launch-info-panel>summary").click();
 assert.equal(await page.locator(".launch-initial-buy").getAttribute("open"),null);
 await page.locator(".launch-initial-buy summary").click();
 assert.match(await page.locator(".launch-initial-buy").innerText(),/收币地址/);
 await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:"qa/rules/detail-usd-pc.png"});
 pass("USD price/volume/chart, all five reconciled market metrics, stable holder counts and permanent issuance details");

 await page.goto("http://localhost:4173/",{waitUntil:"networkidle"});
 const badge=page.locator(".verified-mark").first();
 assert.equal(await badge.locator("line").count(),3);
 const dimensions=await badge.evaluate(el=>({badge:el.getBoundingClientRect().width,check:el.querySelector("svg:last-child").getAttribute("width")}));
 assert.ok(Number(dimensions.check)<=dimensions.badge*.7);
 const loop=await badge.evaluate(el=>new Promise(resolve=>{const lines=[...el.querySelectorAll("line")];let previous=false,rises=0;const start=performance.now();function sample(){const active=Number(getComputedStyle(lines[2]).opacity)>.5;if(active&&!previous)rises++;previous=active;if(performance.now()-start<8100)requestAnimationFrame(sample);else resolve({rises,persistent:lines.every((line,i)=>line===el.querySelectorAll("line")[i])});}sample();}));
 assert.ok(loop.rises>=2);assert.equal(loop.persistent,true);
 await page.emulateMedia({reducedMotion:"reduce"});await page.waitForTimeout(450);
 const reduced=await badge.evaluate(el=>new Promise(resolve=>{const line=el.querySelectorAll("line")[2];let active=false;const start=performance.now();function sample(){active ||= Number(getComputedStyle(line).opacity)>.1;if(performance.now()-start<3000)requestAnimationFrame(sample);else resolve(active);}sample();}));
 assert.equal(reduced,false);
 await page.emulateMedia({reducedMotion:"no-preference"});
 pass("smaller check, repeated visible morphs with persistent strokes and static reduced-motion state");

 let variants=0;
 for(const width of [320,390,768,1440])for(const language of ["zh","en"])for(const theme of ["light","dark"]){
  await page.setViewportSize({width,height:900});
  await page.evaluate(({language,theme})=>{localStorage.setItem("stands-language",language);localStorage.setItem("stands-theme",JSON.stringify(theme));},{language,theme});
  await page.goto("http://localhost:4173/",{waitUntil:"networkidle"});await openRules();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${width}/${language}/${theme}: page overflow`);
  assert.equal(await page.locator(".public-rules>section").count(),12);
  if(language==="en")assert.ok(!/[\u3400-\u9fff]/.test(await page.locator(".public-rules").innerText()));
  const box=await page.locator(".rules-page-header").boundingBox();
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  assert.ok(Math.abs((await page.locator(".rules-page-header").boundingBox()).y-(await page.locator(".topbar").boundingBox()).height)<1);
  if(width===390&&language==="en"&&theme==="dark"){await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:"qa/rules/rules-h5-dark.png"});}
  await page.locator(".rules-back").click();await page.locator(".brand-banner").waitFor();
  await page.goto("http://localhost:4173/token/echo",{waitUntil:"networkidle"});await page.waitForTimeout(300);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${width}/${language}/${theme}: detail overflow`);
  assert.equal(await page.locator(".detail-market-stats dd").count(),5);
  if(language==="en")assert.ok(!/[\u3400-\u9fff]/.test(await page.locator("main").innerText()));
  if(width===390&&language==="zh"&&theme==="light"){await page.waitForTimeout(900);await page.screenshot({path:"qa/rules/detail-usd-h5.png"});}
  await page.goto("http://localhost:4173/bridge",{waitUntil:"networkidle"});
  assert.equal(await page.locator("h1").innerText(),language==="zh"?"跨链":"Bridge");
  assert.equal(await page.locator(".bridge-heading p,.bridge-heading .back").count(),0);
  variants++;
 }
 pass(`${variants} rulebook/detail/bridge width-language-theme variants: readable, bounded and simplified`);
 assert.deepEqual(errors,[]);console.log(`${groups} rules/detail refinement groups passed`);
}finally{await browser.close();}
