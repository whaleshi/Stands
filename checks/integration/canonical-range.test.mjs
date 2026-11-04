import {test} from 'node:test';import assert from 'node:assert/strict';
import {scanCanonicalRange} from '../../shared/canonical-range.mjs';
const hash=n=>'0x'+n.toString(16).padStart(64,'0');
const header=n=>({number:BigInt(n),hash:hash(n),parentHash:hash(n-1),timestamp:BigInt(n)});
test('a thousand empty blocks need five header reads and retain rollback boundaries',async()=>{
 const calls=[];
 const range=await scanCanonicalRange({from:1000n,to:1999n,previous:{hash:hash(999)},readBlock:async n=>{calls.push(n);return header(Number(n));},readLogs:async()=>[]});
 assert.equal(calls.length,5);assert.deepEqual(range.blocks.map(b=>Number(b.number)),[999,1000,1998,1999]);
 assert.equal(range.endBlock.number,1999n);
});
test('all event blocks have verified headers without fetching intervening empty blocks',async()=>{
 const calls=[];const logs=[{blockNumber:1500n,blockHash:hash(1500)}];
 const range=await scanCanonicalRange({from:1000,to:1999,readBlock:async n=>{calls.push(n);return header(Number(n));},readLogs:async()=>logs});
 assert.equal(calls.length,6);assert.equal(range.logs,logs);assert.ok(range.blocks.some(b=>b.number===1500n));
 await assert.rejects(scanCanonicalRange({from:1000,to:1999,readBlock:async n=>header(Number(n)),readLogs:async()=>[{...logs[0],blockHash:hash(9)}]}),/pinned block chain/);
});
test('a fork during an empty range is rejected before any cursor is committed',async()=>{
 let fork=false;
 await assert.rejects(scanCanonicalRange({from:1000,to:1999,readBlock:async n=>({...header(Number(n)),hash:hash(Number(n)+(fork?10000:0))}),readLogs:async()=>{fork=true;return [];}}),/Chain changed/);
});
test('ranges reject removed, out-of-range and incomplete mined logs',async()=>{
 for(const log of [{blockNumber:1500n,blockHash:hash(1500),removed:true},{blockNumber:999n,blockHash:hash(999)},{blockNumber:null,blockHash:hash(1500)}]){
  await assert.rejects(scanCanonicalRange({from:1000,to:1999,readBlock:async n=>header(Number(n)),readLogs:async()=>[log]}),/Incomplete mined log/);
 }
});
