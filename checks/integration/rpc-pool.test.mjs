import {test} from 'node:test';import assert from 'node:assert/strict';
import {createRpcPool} from '../../shared/rpc-pool.mjs';
const genesis='0x'+'a'.repeat(64);
const ok=result=>new Response(JSON.stringify({jsonrpc:'2.0',id:1,result}));
function setup(handler,urls=['https://one.test','https://two.test']) {
 let clock=0;const calls=[];const events=[];
 const pool=createRpcPool(urls,{chainId:99901,genesisHash:genesis,minIntervalMs:0,cooldownMs:30000,now:()=>clock,sleep:async()=>{},onSwitch:e=>events.push(e),fetcher:async(url,init)=>{
   const {method,params}=JSON.parse(init.body);calls.push({url,method,params});
   const special=await handler(url,method,params);if(special)return special;
   return ok(method==='eth_chainId'?'0x1863d':method==='eth_getBlockByNumber'?{hash:genesis}:'0x100');
 }});
 return {pool,calls,events,advance:ms=>clock+=ms};
}
test('429 switches endpoint and skips it during cooldown, then recovers',async()=>{
 let fail=true;const s=setup((url,m)=>url.includes('one')&&m==='eth_blockNumber'&&fail?new Response(JSON.stringify({error:{code:-32005,message:'Too many requests'}}),{status:429}):null);
 assert.equal(await s.pool.request({method:'eth_blockNumber'}),'0x100');assert.equal(s.events[0].reason,'unavailable');
 const count=s.calls.filter(x=>x.url.includes('one')).length;
 await s.pool.request({method:'eth_blockNumber'});assert.equal(s.calls.filter(x=>x.url.includes('one')).length,count);
 // Both down: fail fast rather than sleeping for an unbounded cooldown inside a request.
 const t=setup(()=>new Response(JSON.stringify({error:{message:'busy'}}),{status:503}));
 await assert.rejects(t.pool.request({method:'eth_blockNumber'}),e=>e.name==='RpcUnavailableError'&&e.retryAfterMs===30000);
 const n=t.calls.length;await assert.rejects(t.pool.request({method:'eth_blockNumber'}));assert.equal(t.calls.length,n);
 fail=false;s.advance(30001);
});
test('wrong chain and wrong genesis are excluded before business reads',async()=>{
 for(const wrong of ['chain','genesis']){
  const s=setup((url,m)=>url.includes('one')?(m==='eth_chainId'&&wrong==='chain'?ok('0x1'):m==='eth_getBlockByNumber'&&wrong==='genesis'?ok({hash:'0xwrong'}):null):null);
  await s.pool.request({method:'eth_blockNumber'});
  assert.equal(s.calls.some(c=>c.url.includes('one')&&c.method==='eth_blockNumber'),false);
  assert.equal(s.events[0].reason,'chainMismatch');
 }
});
test('contract reverts preserve code and data without sending to another node',async()=>{
 const s=setup((_u,m)=>m==='eth_call'?new Response(JSON.stringify({error:{code:3,message:'execution reverted',data:'0x1234'}})):null);
 await assert.rejects(s.pool.request({method:'eth_call',params:[]}),e=>e.code===3&&e.data==='0x1234');
 assert.equal(s.calls.some(c=>c.url.includes('two')),false);
});
test('network failure fails over; concurrent callers are bounded to one in-flight fetch',async()=>{
 let active=0,max=0;
 const s=setup(async(url,m)=>{if(url.includes('one'))throw Error('socket');active++;max=Math.max(active,max);await new Promise(r=>setTimeout(r,1));active--;return null;});
 await Promise.all(Array.from({length:10},()=>s.pool.request({method:'eth_blockNumber'})));
 assert.equal(max,1);assert.equal(s.events[0].reason,'unavailable');
});

test('lagging or missing block responses fail over instead of triggering a reorg',async()=>{
 let phase=0;
 const s=setup((url,m,params)=>{
  if(m==='eth_blockNumber')return ok(phase===0?'0x200':url.includes('one')?'0x100':'0x201');
  if(m==='eth_getBlockByNumber'&&params[0]!=='0x0')return url.includes('two')?ok(null):ok({hash:genesis,number:'0x200'});
 });
 await s.pool.request({method:'eth_blockNumber'});phase=1;
 assert.equal(await s.pool.request({method:'eth_blockNumber'}),'0x201');
 await assert.rejects(s.pool.request({method:'eth_getBlockByNumber',params:['0x201',false]}),e=>e.name==='RpcUnavailableError');
});


test('pruned historical state fails over without changing the requested block',async()=>{
 const params=[{to:'0x1111111111111111111111111111111111111111',data:'0x06fdde03'},'0x68607'];
 const s=setup((url,m)=>url.includes('one')&&m==='eth_call'
  ?new Response(JSON.stringify({error:{code:-32602,message:'missing trie node abc state 0xabc is not available, not found'}})):null);
 assert.equal(await s.pool.request({method:'eth_call',params}),'0x100');
 const reads=s.calls.filter(c=>c.method==='eth_call');
 assert.deepEqual(reads.map(c=>c.url),['https://one.test','https://two.test']);
 assert.ok(reads.every(c=>JSON.stringify(c.params)===JSON.stringify(params)));
});


test('exhausted pools retain safe per-endpoint reasons instead of hiding 429 and network errors',async()=>{
 const raw='0x'+'ab'.repeat(100);
 const s=setup((url,m)=>m==='eth_blockNumber'?new Response(JSON.stringify({error:{code:-32005,message:'rate limited; '+raw+' https://rpc.test/private-key'}}),{status:429}):null);
 await assert.rejects(s.pool.request({method:'eth_blockNumber'}),e=>{
   assert.equal(e.name,'RpcUnavailableError');assert.equal(e.failures.length,2);assert.ok(e.details.includes('one.test'));assert.ok(e.details.includes('429'));assert.ok(e.details.includes('rate limited'));assert.ok(!e.details.includes(raw));assert.ok(!e.details.includes('private-key'));return true;
 });
});
