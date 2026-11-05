import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.argv[2]??'http://localhost:5174';
const directory=await fetch(base+'/api/markets/ascend?sort=mcap',{signal:AbortSignal.timeout(35000)}).then(r=>r.json());
assert.ok(directory.success&&directory.data.items.length);
const external='/token/'+directory.data.items[0].address+'?from=markets&source=ascend';
const browser=await chromium.launch({channel:'chrome'});
const setup=page=>page.addInitScript(()=>{
 localStorage.setItem('stands-language','en');localStorage.setItem('stands-theme','"dark"');
});
async function chart(page,path){
 await page.goto(base+path,{waitUntil:'domcontentloaded'});
 const panel=page.locator('.chart-panel').first();
 await panel.getByRole('button',{name:'1d',exact:true}).waitFor();
 assert.equal(await panel.getByRole('button',{name:'1d',exact:true}).getAttribute('aria-pressed'),'true');
 assert.equal(await panel.getByRole('button',{name:'Line chart',exact:true}).getAttribute('aria-pressed'),'true');
 await panel.getByRole('button',{name:'Candlestick chart',exact:true}).click();
 assert.equal(await panel.getByRole('button',{name:'Candlestick chart',exact:true}).getAttribute('aria-pressed'),'true');
 await panel.getByRole('button',{name:'30m',exact:true}).click();
 const canvas=page.locator('.chart-canvas[data-pannable="true"]').first();
 await canvas.locator('canvas').waitFor({timeout:30000});
 await canvas.scrollIntoViewIfNeeded();
 return canvas;
}
async function mousePan(page,path){
 const plot=await chart(page,path);
 const before=Number(await plot.getAttribute('data-view-end'));
 const bounds=await plot.boundingBox();
 await page.mouse.move(bounds.x+80,bounds.y+bounds.height/2);
 await page.mouse.down();
 await page.mouse.move(bounds.x+180,bounds.y+bounds.height/2,{steps:14});
 await page.mouse.up();
 await page.waitForTimeout(350);
 const end=Number(await plot.getAttribute('data-view-end'));
 assert.ok(end<before-30,JSON.stringify({before,end}));
 assert.equal(await plot.getAttribute('data-following'),'false');
 const vol=page.locator('.chart-volume-history').first();
 if(await vol.count())assert.equal(Number(await vol.getAttribute('data-view-end')),end);
 await page.waitForTimeout(1300);
 assert.equal(Number(await plot.getAttribute('data-view-end')),end,'History drifts after release');
 const panel=plot.locator('..');
 await panel.getByRole('button',{name:'Line chart',exact:true}).click();
 assert.equal(Number(await plot.getAttribute('data-view-end')),end,'Mode switch lost anchor');
 await panel.getByRole('button',{name:'Candlestick chart',exact:true}).click();
 await plot.focus();
 await page.keyboard.press('ArrowLeft');
 assert.ok(Number(await plot.getAttribute('data-view-end'))<end);
 await panel.getByRole('button',{name:'Back to live',exact:true}).click();
 assert.equal(await plot.getAttribute('data-following'),'true');
 await panel.getByRole('button',{name:'Pause chart',exact:true}).click();
 const pauseEnd=Number(await plot.getAttribute('data-view-end'));
 await page.waitForTimeout(1300);
 assert.equal(Number(await plot.getAttribute('data-view-end')),pauseEnd);
 await panel.getByRole('button',{name:'Resume chart',exact:true}).click();
 console.log('PASS mouse pan, fixed history, synchronized volume, line/candle, keyboard, live and pause:',path);
 return plot;
}
try{
 const p=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));await setup(p);
 await p.goto(base+'/markets',{waitUntil:'domcontentloaded'});
 await p.locator('.market-source-tabs>button').first().waitFor();
 assert.deepEqual(await p.locator('.market-source-tabs>button').evaluateAll(xs=>xs.map(x=>x.textContent.trim().replace(/\s*\d[\d,]*$|\s*—$/,''))),['All','Stands','Ascend','Boxa','Ronspad','Kleos']);
 assert.deepEqual(await p.locator('.launchpad-logos img').evaluateAll(xs=>xs.map(x=>x.alt)),['Stands','Ascend','Boxa','Ronspad','Kleos']);
 await mousePan(p,'/platform');
 await mousePan(p,external);
 assert.deepEqual(errors,[]);
 const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 await setup(phone);const touch=await phone.context().newCDPSession(phone);
 const plot=await chart(phone,'/platform');
 await plot.evaluate(el=>el.scrollIntoView({block:'center'}));
 let bounds=await plot.boundingBox();let before=Number(await plot.getAttribute('data-view-end'));
 const start={x:bounds.x+50,y:bounds.y+bounds.height/2};
 await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[start]});
 for(let i=1;i<=12;i++){
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start.x+i*7,y:start.y+2}]});
  await phone.waitForTimeout(17);
 }
 await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await phone.waitForTimeout(500);
 const end=Number(await plot.getAttribute('data-view-end'));
 assert.ok(end<before-60,JSON.stringify({before,end}));
 await plot.locator('..').screenshot({path:'/tmp/stands-chart-pan-mobile.png'});
 await plot.locator('..').getByRole('button',{name:'Back to live',exact:true}).click();
 await plot.evaluate(el=>el.scrollIntoView({block:'center'}));
 bounds=await plot.boundingBox();const yBefore=await phone.evaluate(()=>scrollY);
 const vertical={x:bounds.x+70,y:bounds.y+bounds.height*.75};
 await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[vertical]});
 for(let i=1;i<=12;i++){
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:vertical.x+1,y:vertical.y-i*10}]});
  await phone.waitForTimeout(17);
 }
 await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await phone.waitForTimeout(700);
 const yAfter=await phone.evaluate(()=>scrollY);
 assert.ok(yAfter>yBefore+30,JSON.stringify({yBefore,yAfter}));
 assert.equal(await plot.getAttribute('data-following'),'true','Vertical scroll panned the chart');
 assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 console.log('PASS real touch drag, return live, vertical page scrolling and narrow layout');
}finally{await browser.close();}
