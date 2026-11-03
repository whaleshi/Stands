import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
await fs.mkdir('qa/final-detail',{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
const page=await browser.newPage({viewport:{width:1440,height:984}});
for(const [width,language,theme] of [[320,'zh','light'],[390,'en','dark'],[768,'en','light'],[1113,'zh','light']]){
 await page.setViewportSize({width,height:984});
 await page.goto('http://localhost:4173/',{waitUntil:'networkidle'});
 await page.evaluate(({language,theme})=>{localStorage.setItem('stands-language',language);localStorage.setItem('stands-theme',JSON.stringify(theme));},{language,theme});
 await page.goto('http://localhost:4173/?token=echo',{waitUntil:'networkidle'});await page.waitForTimeout(1400);
 const stats=await page.locator('.detail-market-stats>div').evaluateAll(els=>els.map(el=>{const box=el.getBoundingClientRect();return {left:box.left,right:box.right,top:box.top,bottom:box.bottom,children:[...el.children].map(child=>{const b=child.getBoundingClientRect();return{left:b.left,right:b.right}})};}));
 for(const value of stats)for(const child of value.children)assert.ok(child.left>=value.left-1&&child.right<=value.right+1,`${width}: metric clipped`);
 const badge=await page.locator('.chart-canvas').evaluate(el=>{const panel=el.closest('.price-panel').getBoundingClientRect();const value=[...el.querySelectorAll('div')].find(item=>item.children.length===0&&item.textContent?.startsWith('$'));if(!value)return null;const box=value.getBoundingClientRect();return {right:box.right,panel:panel.right};});
 if(badge)assert.ok(badge.right<=badge.panel-6,`${width}: USD badge outside card`);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.screenshot({path:`qa/final-detail/detail-${width}.png`});
 if(width===320||width===768){await page.locator('.site-footer').getByRole('button').click();await page.locator('.public-rules>section').first().waitFor();await page.waitForTimeout(500);await page.screenshot({path:`qa/final-detail/rules-${width}.png`});await page.locator('.rules-back').click();}
}
console.log('PASS 4 final detail layouts: metric containment, bounded USD badge, rulebook and no page overflow');
}finally{await browser.close();}
