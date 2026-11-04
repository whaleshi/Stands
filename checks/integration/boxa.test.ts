import {test} from 'node:test';import assert from 'node:assert/strict';
import {encodeAbiParameters,encodeEventTopics,type Address,type Hex,type PublicClient,type WalletClient} from 'viem';
import {parseBoxaAmount,quoteBoxa,boxaTradeResult,submitBoxa,type BoxaPool,type BoxaQuote} from '../../src/lib/boxa';
import {abis,stands} from '../../src/lib/contracts';
const expectedAdapter = stands.boxaHypeAdapter?.address ?? stands.addresses.boxaAdapter;
const token='0x1111111111111111111111111111111111111111' as Address,account='0x2222222222222222222222222222222222222222' as Address,poolId=('0x'+'a'.repeat(64)) as Hex;
const pool:BoxaPool={token,symbol:'BOXA',decimals:18,poolId,enabled:true,authorized:true,ready:true,buybackReady:true,liquidity:'1'};
test('Boxa amounts retain all digits and reject fractional raw units',()=>{
 assert.equal(parseBoxaAmount('1234567890.123456789012345678',18),1234567890123456789012345678n);
 assert.equal(parseBoxaAmount('1.123456',6),1123456n);
 for(const x of ['0','-1','NaN','1e2','1.0000001'])assert.throws(()=>parseBoxaAmount(x,6));
});
test('Boxa quotes simulate the actual fee adapter with minOut 1 and apply exact slippage',async()=>{
 const seen:Record<string,unknown>[]=[];
 const client={getBlock:async()=>({timestamp:1000n}),simulateContract:async(args:Record<string,unknown>)=>{seen.push(args);return {result:100001n}}} as unknown as PublicClient;
 const q=await quoteBoxa(client,pool,account,true,10000n,100);
 assert.equal(q.minimum,99000n);assert.equal(q.deadline,1120n);assert.equal(q.output,100001n);
 assert.equal(seen[0].address,expectedAdapter);assert.equal(seen[0].functionName,'buy');assert.equal(seen[0].value,10000n);assert.deepEqual(seen[0].args,[token,1n,1120n]);
 await quoteBoxa(client,pool,account,false,100n,100);assert.equal(seen[1].value,0n);assert.deepEqual(seen[1].args,[token,100n,1n,1120n]);
 for(const disabled of [{enabled:false},{authorized:false},{ready:false}])await assert.rejects(quoteBoxa(client,{...pool,...disabled},account,true,100n,100));
 assert.equal(seen.length,2,'unsupported pools never simulate or send');
});
const q:BoxaQuote={token,account,poolId,buy:true,input:10000n,output:1000n,minimum:900n,deadline:2000n};
const log=(fee=100n,emitter=expectedAdapter)=>({address:emitter,topics:encodeEventTopics({abi:abis.boxaAdapter,eventName:'ExternalTrade',args:{trader:account,token,poolId}}),data:encodeAbiParameters([{type:'bool'},{type:'uint256'},{type:'uint256'},{type:'uint256'},{type:'uint256'}],[true,1000n,10000n,10000n-fee,fee])});
test('Boxa receipts require adapter event identity, exact input and real 1% collection',()=>{
 assert.equal(boxaTradeResult({logs:[log()]},q).serviceFee,100n);
 assert.throws(()=>boxaTradeResult({logs:[log(200n)]},q),/mismatch/);
 assert.throws(()=>boxaTradeResult({logs:[log(100n,token)]},q),/missing/);
 if (stands.boxaHypeAdapter) assert.throws(()=>boxaTradeResult({logs:[log(100n,stands.addresses.boxaAdapter)]},q),/missing/);
 assert.throws(()=>boxaTradeResult({logs:[log()]},{...q,input:9999n}),/mismatch/);
 assert.throws(()=>boxaTradeResult({logs:[log()]},{...q,minimum:1001n}),/mismatch/);
});
test('account changes stop Boxa writes before accessing a pool',async()=>{
 let written=false;const wallet={account:{address:token},chain:{id:99901},writeContract:async()=>{written=true;}} as unknown as WalletClient;
 await assert.rejects(submitBoxa({} as PublicClient,wallet,q),/accountChanged/);assert.equal(written,false);
});
