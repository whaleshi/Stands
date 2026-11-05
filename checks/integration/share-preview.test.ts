import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {createSharePreview,previewHtml} from '../../server/share-preview';
import {allowedShareImage,rasterDimensions,renderShareImage} from '../../server/share-image';
import {shareCopy,type ShareContent} from '../../src/lib/share-content';
const address='0x6e8812741b360ced4c1b56d98565810ba13a9f24';
const link='https://stands.social/token/'+address;
const content:ShareContent={id:'14',name:'Happy',symbol:'HAPPY',source:'Stands',art:'brand',color:'#eee',kind:'endorsement',state:'pending',verified:false,target:{id:'123',handle:'bazingahappy',name:'Happy',art:'brand',color:'#eee'},reward:1.7914,deadline:Date.now()+86400000,valuation:'MC',valuationUsd:12345,change24h:2.5};
test('approved Chinese copy, emoji and line breaks are preserved in all three share intents',()=>{
  assert.equal(shareCopy(content,link,'zh'),'👋 @bazingahappy，有人把对你的支持，做成了 $HAPPY。\n\n现在，邀请你亲自站台，认领已累积的手续费奖励。\n'+link);
  assert.equal(shareCopy({...content,state:'endorsed',verified:true},link,'zh'),'$HAPPY，等到本人了。\n@bazingahappy 已确认站台，回应了这份支持。\n'+link);
  assert.equal(shareCopy({...content,kind:'market'},link,'zh'),'Happy $HAPPY，你会为它站台吗？\n看走势，看最新成交，也看看谁在参与。\n'+link);
  for(const sample of [content,{...content,state:'endorsed' as const},{...content,kind:'market' as const}])assert.ok(!/[\u3400-\u9fff]/.test(shareCopy(sample,link,'en')));
  assert.ok(shareCopy(content,link,'en').startsWith('👋 @bazingahappy,'));
  assert.doesNotMatch(shareCopy({...content,state:'expired',reward:null},link,'zh'),/已累积|待认领/);
});
test('initial HTML contains exactly one set of escaped token-specific crawler tags',()=>{
  const input='<html><head><title>old</title><meta property="og:image" content="old.png"><meta name="twitter:card" content="summary"><meta name="description" content="old"></head><body><div id="root"></div><script src="/assets/app.js"></script></body></html>';
  const html=previewHtml(input,{...content,name:'<script>alert(1)</script>',symbol:'HAPPY" onload="evil'},link,link+'/image.png','zh');
  assert.equal((html.match(/property="og:image"/g)||[]).length,1);
  assert.equal((html.match(/name="twitter:card"/g)||[]).length,1);
  assert.match(html,/summary_large_image/);assert.match(html,/og:image:width" content="1200/);
  assert.doesNotMatch(html,/<script>alert/);assert.doesNotMatch(html,/" onload="evil/);
  assert.match(html,/<script src="\/assets\/app.js"><\/script>/);
});
test('public GET/HEAD HTML and PNG agree, snapshots bind facts, cache and failures are safe',async t=>{
  let calls=0,rendered=0,current=content;
  const handler=createSharePreview({load:async request=>{calls++;assert.equal(request.address,address);return current;},render:async c=>{rendered++;assert.equal(c.reward,1.7914);return renderShareImage(c,'zh');}});
  const server=createServer(async(req,res)=>{if(!await handler(req,res,new URL(req.url!,'http://localhost'))){res.writeHead(404);res.end();}});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  const response=await fetch(base+'/token/'+address+'?share=endorsement&lang=zh&ref=community-14&reward=999&state=endorsed');
  assert.equal(response.status,200);const html=await response.text();
  assert.match(html,/👋 @bazingahappy/);assert.doesNotMatch(html,/999|localhost|old.png/);
  assert.match(html,/og:url" content="[^\"]*ref=community-14/);
  const imageUrl=new URL(html.match(/property="og:image" content="([^"]+)"/)![1].replaceAll('&amp;','&'));
  current={...content,reward:999};
  const png=await fetch(base+imageUrl.pathname+imageUrl.search);assert.equal(png.status,200);assert.match(png.headers.get('content-type')!,/image\/png/);
  const buffer=Buffer.from(await png.arrayBuffer());assert.deepEqual(rasterDimensions(buffer),[1200,630]);
  const second=await fetch(base+imageUrl.pathname+imageUrl.search,{headers:{'If-None-Match':png.headers.get('etag')!}});assert.equal(second.status,304);
  const head=await fetch(base+'/token/'+address+'?share=endorsement&lang=zh',{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
  assert.equal((await fetch(base+imageUrl.pathname+imageUrl.search,{method:'HEAD'})).status,200);
  assert.equal((await fetch(base+'/token/'+address,{method:'POST'})).status,405);
  assert.equal((await fetch(base+'/token/'+address+'?source=evil')).status,400);
  assert.equal(calls,1);assert.equal(rendered,1);
});
test('renderer outputs the shared 1200x630 layout with verified badge only for endorsed tokens',async()=>{
  for(const verified of [false,true]){
    const png=await renderShareImage({...content,verified,state:verified?'endorsed':'pending'},'zh');
    const canvas=createCanvas(1200,630),ctx=canvas.getContext('2d');ctx.drawImage(await loadImage(png),0,0);
    assert.deepEqual([...ctx.getImageData(600,590,1,1).data],[255,255,255,255]);
    const pixels=ctx.getImageData(200,55,950,140).data;let blue=0;
    for(let i=0;i<pixels.length;i+=4)if(pixels[i]===29&&pixels[i+1]===155&&pixels[i+2]===240)blue++;
    assert.equal(blue>20,verified);
  }
});
test('remote image input rejects local networks, credentials, redirects and unsupported raster headers',()=>{
  for(const uri of ['file:///etc/passwd','http://127.0.0.1/a','https://127.0.0.1/a','https://localhost/a','https://169.254.169.254/a','https://pbs.twimg.com.evil.test/a','https://user:pass@pbs.twimg.com/a','https://pbs.twimg.com:444/a'])assert.equal(allowedShareImage(uri),false);
  assert.equal(allowedShareImage('https://pbs.twimg.com/profile_images/avatar.png'),true);
  assert.equal(allowedShareImage('https://stands.mypinata.cloud/ipfs/cid'),true);
  assert.equal(rasterDimensions(Buffer.from('<svg onload="evil"/>')),undefined);
});
test('a failed preview keeps the app HTML available without exposing backend failures',async t=>{
  const handler=createSharePreview({load:async()=>{throw Error('postgresql://private credentials');}});
  const server=createServer(async(req,res)=>{await handler(req,res,new URL(req.url!,'http://localhost'));});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  const page=await fetch(base+'/token/'+address);assert.equal(page.status,200);assert.match(await page.text(),/<div id="root">/);
  const image=await fetch(base+'/api/share/image/'+address+'.png');assert.equal(image.status,503);assert.equal(image.headers.get('retry-after'),'5');assert.doesNotMatch(await image.text(),/postgres|private|credentials/);
});
