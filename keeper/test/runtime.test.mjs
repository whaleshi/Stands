import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keccak256, stringToHex } from 'viem';
import { KeeperStore } from '../store.mjs';
import { KeeperRuntime } from '../runtime.mjs';
import { ViemKeeperAdapter } from '../viem-adapter.mjs';
import { ELYSIUM_GENESIS } from '../network.mjs';

const E=10n**18n;
const hash=x=>keccak256(stringToHex(String(x)));
const wallet=n=>`0x${String(n).padStart(40,'0')}`;
const payee=(n,due=E/10n)=>({wallet:wallet(n),due,accrued:due,paid:0n});
const config=()=>({enabled:true,minAmount:E/20n,maxAmount:2n*E,maxImpactBps:200,slippageBps:200,minInterval:180,maxInterval:600,revision:1n});
class Chain {
  constructor() {
    this.chainId=31337;this.blocks=[];this.logs=[];this.receipts=new Map();this.known=new Map();this.broadcasts=[];this.signs=[];this.latestNonce=0;this.pendingNonce=0;this.balance=10n*E;
    this.auto={platformCreatedAt:100,lastAutoAt:0,budget:E,config:config()};this.launchStates=new Map();this.payees=[];this.trackedClaims=0n;
    for(let i=0;i<4;i++)this.blocks.push({number:i,hash:hash(`a:${i}`),parentHash:i?hash(`a:${i-1}`):hash('root'),timestamp:200+i});
  }
  async getChainId(){return this.chainId;}
  async deploymentFingerprint(){return 'local-deployment-A';}
  async getHead(){return this.blocks.at(-1);}
  async getBlock(n){return this.blocks[Number(n)]??null;}
  async getLaunchEvents(a,b){return this.logs.filter(e=>e.blockNumber>=a&&e.blockNumber<=b);}
  async getLaunch(id){return this.launchStates.get(String(id));}
  async getAutoState(){return structuredClone({...this.auto,availableBudget:this.auto.availableBudget??this.auto.budget});}
  async getPlatformAccounts(){return structuredClone(this.payees);}
  async getPlatformAccount(wallet){return structuredClone(this.payees.find(payee=>payee.wallet===wallet));}
  async previewPlatformFlush(wallet){const payee=this.payees.find(payee=>payee.wallet===wallet);return payee.reject?{amount:0n,error:'recipient rejected'}:{amount:payee.previewZero?0n:payee.due};}
  async previewRealizeFees(){return {amount:this.trackedClaims};}
  async quoteAuto(amount){return {amountOut:amount*10n,impactBps:20n};}
  async buildCall(plan){return {to:plan.kind==='autoBuyAndBurn'?'buyback':'revenue',data:plan};}
  async simulate(){return true;}
  async estimateCost(){return 1000n;}
  async getBalance(){return this.balance;}
  async getLatestNonce(){return this.latestNonce;}
  async getPendingNonce(){return this.pendingNonce;}
  async sign(call,nonce){const raw=stringToHex(`${call.data.id}:${nonce}`);const signed={raw,hash:keccak256(raw),nonce};this.signs.push(signed);return signed;}
  async broadcast(raw){this.broadcasts.push(raw);const h=keccak256(raw);if(this.broadcastError)throw Error(this.broadcastError);this.known.set(h,{hash:h});this.pendingNonce=this.latestNonce+1;return h;}
  async getReceipt(h){return this.receipts.get(h)??null;}
  async getTransaction(h){return this.known.get(h)??null;}
  async verifyReceipt(plan,receipt){return receipt.evidence===plan.id;}
  addBlock(timestamp) {const prev=this.blocks.at(-1),n=prev.number+1;const b={number:n,hash:hash(`block:${n}:${timestamp}`),parentHash:prev.hash,timestamp};this.blocks.push(b);return b;}
  confirm(job,status='success',evidence=job.id){const b=this.addBlock(this.blocks.at(-1).timestamp+1);this.receipts.set(job.tx_hash,{transactionHash:job.tx_hash,blockNumber:b.number,blockHash:b.hash,status,evidence});this.latestNonce=job.nonce+1;this.pendingNonce=this.latestNonce;this.addBlock(b.timestamp+1);this.addBlock(b.timestamp+2);if(status==='success') {
   if(job.kind==='autoBuyAndBurn'){this.auto.lastAutoAt=b.timestamp;this.auto.budget-=job.plan.amount;if(this.auto.availableBudget!=null)this.auto.availableBudget-=job.plan.amount;}
   if(job.kind==='settle')this.launchStates.get(job.plan.launchId).expiredSettled=true;
   if(job.kind==='flushPlatform'){const payee=this.payees.find(payee=>payee.wallet===job.plan.wallet);payee.paid+=payee.due;payee.due=0n;}
   if(job.kind==='realizeFees'){this.trackedClaims=0n;this.auto.availableBudget=this.auto.budget;}
  }}
  addLaunch(id,createdAt=1){const launch={id:String(id),blockNumber:1,blockHash:this.blocks[1].hash,targetXId:45n};this.logs.push(launch);this.launchStates.set(String(id),{createdAt,endorsed:false,expiredSettled:false});}
}
function fixture(options={}) {
 const directory=mkdtempSync(join(tmpdir(),'stands-keeper-test-')),path=join(directory,'state.sqlite');
 const store=new KeeperStore(path),adapter=new Chain();let now=1000000;
 const runtime=new KeeperRuntime({store,adapter,executeLocal:true,random:()=>300,now:()=>now,...options});
 return {directory,path,store,adapter,runtime,setNow:n=>now=n,close(){this.store.close();rmSync(directory,{recursive:true,force:true});}};
}
async function run(t,fn,options){const f=fixture(options);t.after(()=>f.close());return fn(f);}

test('dry run discovers canonical launches without signing or sending',t=>run(t,async f=>{
 f.adapter.addLaunch(7,100);const result=await f.runtime.runOnce();assert.equal(result.state,'dry-run');assert.equal(f.store.launches()[0].id,'7');assert.equal(f.adapter.signs.length,0);assert.equal(f.adapter.broadcasts.length,0);
},{executeLocal:false}));
test('startup catch-up never plans against partially indexed predeployment blocks',t=>run(t,async f=>{
 let reads=0;const read=f.adapter.getAutoState.bind(f.adapter);
 f.adapter.getAutoState=async block=>{reads++;assert.ok(block>=1,'buyback has no code before block 1');return read();};
 f.adapter.previewRealizeFees=async block=>{assert.ok(block>=1);return {amount:0n};};
 assert.deepEqual(await f.runtime.runOnce(),{state:'indexing',cursor:0,confirmedHead:1,remaining:1});
 assert.equal(reads,0);assert.equal(f.store.jobs().length,0);assert.equal(f.store.get('service').lastError,null);
 assert.equal((await f.runtime.runOnce()).state,'dry-run');assert.equal(reads,1);assert.equal(f.adapter.signs.length,0);
},{maxScan:1,executeLocal:false}));
test('planning waits for the complete deployment to reach confirmed indexing height',t=>run(t,async f=>{
 let accountingReads=0;f.adapter.getAccountingStatus=async block=>{assert.ok(block>=4);accountingReads++;return {assets:0n,liabilities:0n,solvent:true};};
 const read=f.adapter.getAutoState.bind(f.adapter);f.adapter.getAutoState=async block=>{assert.ok(block>=4);return read();};
 assert.equal((await f.runtime.runOnce()).state,'awaiting-deployment-confirmations');assert.equal(accountingReads,0);
 f.adapter.addBlock(204);assert.equal((await f.runtime.runOnce()).state,'awaiting-deployment-confirmations');
 f.adapter.addBlock(205);assert.equal((await f.runtime.runOnce()).state,'awaiting-deployment-confirmations');
 f.adapter.addBlock(206);assert.equal((await f.runtime.runOnce()).state,'dry-run');assert.equal(f.store.get('cursor'),4);
},{activationBlock:4,executeLocal:false}));
test('custom buyback and project payments share the legacy nonce journal after activation',t=>run(t,async f=>{
 const a=f.adapter;
 a.customLaunch={activationBlock:2};
 a.auto.config.enabled=false;
 a.getCustomAutoState=async block=>{
   assert.ok(block>=2);
   return {platformCreatedAt:100,lastAutoAt:0,availableBudget:E,config:config()};
 };
 a.quoteCustomAuto=async amount=>({amountOut:amount*20n,impactBps:25n});
 a.getCustomLaunchCount=async()=>1n;
 a.getCustomProject=async()=>({amount:E/10n,treasury:wallet(3)});
 assert.equal((await f.runtime.runOnce()).state,'waiting');
 assert.equal(a.signs.length,0);
 a.addBlock(204);
 await f.runtime.runOnce();
 const buyback=f.store.activeJob();
 assert.equal(buyback.kind,'customBuyAndBurn');
 assert.equal(buyback.nonce,0);
 assert.equal(buyback.plan.amount,E);
 assert.equal(f.store.get('customSchedule').target,160);
 a.confirm(buyback);
 assert.equal((await f.runtime.runOnce()).state,'confirmed');
 await f.runtime.runOnce();
 const payment=f.store.activeJob();
 assert.equal(payment.kind,'customProjectFlush');
 assert.equal(payment.nonce,1);
 assert.equal(payment.plan.treasury,wallet(3));
 assert.equal(a.signs.length,2);
}));
test('an unavailable custom budget does not stop a legacy buyback',t=>run(t,async f=>{
 f.adapter.customLaunch={activationBlock:1};
 f.adapter.getCustomAutoState=async()=>{throw new Error('Custom accounting mismatch');};
 f.adapter.getCustomLaunchCount=async()=>0n;
 f.store.set('lastTaskKind','settle');
 await f.runtime.runOnce();
 assert.equal(f.store.activeJob().kind,'autoBuyAndBurn');
 assert.equal(f.store.cooling('plan:customBuyAndBurn',1000000),true);
}));
test('each custom vault gets its own plans and cooldowns under one Keeper nonce',t=>run(t,async f=>{
 const {adapter:a,store,runtime}=f;
 const next=wallet(22);
 a.customLaunch={activationBlock:1,addresses:{factory:wallet(11)}};
 a.customReleases=[a.customLaunch,{activationBlock:2,addresses:{factory:next}}];
 a.auto.config.enabled=false;
 a.getCustomAutoState=async(block,factory)=>{
   if(factory)assert.ok(block>=2);
   return {platformCreatedAt:100,lastAutoAt:0,availableBudget:E,config:config()};
 };
 a.quoteCustomAuto=async(amount,_,factory)=>({amountOut:amount*(factory?30n:20n),impactBps:25n});
 a.getCustomLaunchCount=async()=>1n;
 a.getCustomProject=async(_,__,factory)=>({amount:E/10n,treasury:factory?wallet(5):wallet(3)});
 a.addBlock(204);
 const block=a.blocks[2];
 assert.notEqual((await runtime.chooseAuto(block,'customBuyAndBurn')).id,(await runtime.chooseAuto(block,'customBuyAndBurn',next)).id);
 assert.notEqual((await runtime.chooseCustomProject(block)).id,(await runtime.chooseCustomProject(block,next)).id);
 store.deferTask('custom-flush:1','old treasury refused payout',1000000);
 const kinds=[];
 for(let nonce=0;nonce<3;nonce++) {
   await runtime.runOnce();
   const job=store.activeJob();
   assert.equal(job.nonce,nonce);
   kinds.push([job.kind,job.plan.customFactory]);
   if(nonce===1)assert.equal(job.plan.quotedOut,30n*E);
   if(nonce===2)assert.equal(job.plan.treasury,wallet(5));
   a.confirm(job);
   assert.equal((await runtime.runOnce()).state,'confirmed');
 }
 assert.deepEqual(kinds,[['customBuyAndBurn',undefined],['customBuyAndBurn',next],['customProjectFlush',next]]);
 assert.equal(store.get('expectedNonce'),3);
 assert.equal(store.cooling('custom-flush:1',1000000),true);
}));
test('an active transaction is reconciled even while indexing is catching up',t=>run(t,async f=>{
 await f.runtime.runOnce();const job=f.store.activeJob();f.adapter.confirm(job);f.runtime.maxScan=1;
 assert.equal((await f.runtime.runOnce()).state,'confirmed');assert.equal(f.store.get('cursor'),2);
 assert.equal(f.adapter.signs.length,1);assert.equal(f.store.activeJob(),null);
}));
test('catch-up reads sparse checkpoints instead of every empty block',t=>run(t,async f=>{
 for(let i=0;i<20;i++)f.adapter.addBlock(204+i);
 let active=0,peak=0;const read=f.adapter.getBlock.bind(f.adapter);
 f.adapter.getBlock=async n=>{active++;peak=Math.max(peak,active);try{await new Promise(resolve=>setImmediate(resolve));return await read(n);}finally{active--;}};
 assert.equal((await f.runtime.runOnce()).state,'dry-run');assert.ok(peak<=8);assert.equal(active,0);
 for(const n of [0,20,21])assert.equal(f.store.block(n).hash,f.adapter.blocks[n].hash);
 assert.equal(f.store.block(10),null);
},{executeLocal:false}));
test('an empty log range changing forks before the header pass is never committed',t=>run(t,async f=>{
 f.adapter.getLaunchEvents=async()=>{for(const block of f.adapter.blocks){block.hash=hash(`replacement:${block.number}`);if(block.number)block.parentHash=f.adapter.blocks[block.number-1].hash;}return [];};
 await assert.rejects(f.runtime.runOnce(),/Chain changed before index commit/);
 assert.equal(f.store.get('cursor'),null);assert.equal(f.store.block(0),null);assert.equal(f.adapter.signs.length,0);
}));
test('parallel header reads still reject a broken parent link before committing',t=>run(t,async f=>{
 const read=f.adapter.getBlock.bind(f.adapter);f.adapter.getBlock=async n=>{const block=await read(n);return Number(n)===1?{...block,parentHash:hash('wrong-parent')}:block;};
 await assert.rejects(f.runtime.runOnce(),/Chain changed during indexing/);assert.equal(f.store.get('cursor'),null);assert.equal(f.adapter.signs.length,0);
}));
test('public chain is refused before any signing',t=>run(t,async f=>{
 f.adapter.chainId=99901;assert.equal((await f.runtime.runOnce()).state,'halted');assert.equal(f.adapter.signs.length,0);
}));
test('explicit Elysium runtime accepts the pinned network while dry run never signs',t=>run(t,async f=>{
 f.adapter.chainId=99901;f.adapter.blocks[0].hash=ELYSIUM_GENESIS;f.adapter.blocks[1].parentHash=ELYSIUM_GENESIS;
 assert.equal((await f.runtime.runOnce()).state,'dry-run');assert.equal(f.adapter.signs.length,0);assert.equal(f.adapter.broadcasts.length,0);
},{network:'elysium',chainId:99901,executeLocal:false}));
test('Elysium runtime rejects same chain ID with a different genesis',t=>run(t,async f=>{
 f.adapter.chainId=99901;assert.equal((await f.runtime.runOnce()).state,'halted');assert.equal(f.adapter.signs.length,0);
},{network:'elysium',chainId:99901}));
test('signed bytes are stored before broadcast and confirmed event prevents duplicate spend',t=>run(t,async f=>{
 const send=f.adapter.broadcast.bind(f.adapter);f.adapter.broadcast=async raw=>{assert.equal(f.store.activeJob().raw,raw);return send(raw);};
 const sent=await f.runtime.runOnce();assert.equal(sent.state,'broadcast');const job=f.store.activeJob();f.adapter.confirm(job);assert.equal((await f.runtime.runOnce()).state,'confirmed');assert.equal(f.store.activeJob(),null);assert.equal(f.store.jobs()[0].status,'confirmed');
 assert.equal((await f.runtime.runOnce()).state,'waiting');assert.equal(f.adapter.signs.length,1);assert.equal(f.adapter.broadcasts.length,1);
}));
test('random target is durable across service restart and refreshes only for changed chain config',t=>run(t,async f=>{
 let draws=0;f.runtime.random=()=>{draws++;return 250;};f.adapter.auto.lastAutoAt=150;
 assert.equal((await f.runtime.runOnce()).state,'waiting');const saved=f.store.get('schedule');assert.equal(saved.target,400);f.store.close();
 f.store=new KeeperStore(f.path);f.runtime=new KeeperRuntime({store:f.store,adapter:f.adapter,executeLocal:true,random:()=>{draws++;return 400;}});
 assert.equal((await f.runtime.runOnce()).state,'waiting');assert.deepEqual(f.store.get('schedule'),saved);assert.equal(draws,1);
 f.adapter.auto.config.revision=2n;await f.runtime.runOnce();assert.equal(f.store.get('schedule').target,550);assert.equal(draws,2);
}));
test('auto min amount, platform sixty seconds and pause retain budget',t=>run(t,async f=>{
 f.adapter.auto.budget=E/25n;assert.equal((await f.runtime.runOnce()).state,'waiting');assert.equal(f.adapter.signs.length,0);
 f.adapter.auto.budget=E;f.adapter.auto.platformCreatedAt=180;assert.equal((await f.runtime.runOnce()).state,'waiting');
 f.adapter.auto.platformCreatedAt=100;f.adapter.auto.config.enabled=false;assert.equal((await f.runtime.runOnce()).state,'waiting');assert.equal(f.adapter.signs.length,0);
}));
test('created platform stays ineligible until the one-time target configuration',t=>run(t,async f=>{
 f.adapter.auto.platformReady=false;
 f.adapter.quoteAuto=async()=>{throw Error('must not quote an unconfigured target');};
 assert.equal((await f.runtime.runOnce()).state,'waiting');assert.equal(f.adapter.signs.length,0);
}));
test('accounting monitor records matched assets and stops before signing on a deficit',t=>run(t,async f=>{
 f.adapter.getAccountingStatus=async()=>({assets:2n*E,liabilities:E,pendingPlatform:0n,solvent:true});
 f.runtime.executeLocal=false;assert.equal((await f.runtime.runOnce()).state,'dry-run');assert.equal(f.store.get('lastAccounting').assets,2n*E);
 f.runtime.executeLocal=true;f.adapter.getAccountingStatus=async()=>({assets:E-1n,liabilities:E,pendingPlatform:0n,solvent:false});
 assert.equal((await f.runtime.runOnce()).state,'halted');assert.equal(f.adapter.signs.length,0);assert.match(f.store.get('halt').reason,/accounting/);
}));
test('legitimate platform accrual and tracked claims do not halt or become spendable budget',t=>run(t,async f=>{
 f.adapter.auto.availableBudget=0n;f.adapter.getAccountingStatus=async()=>({assets:E,nativeAssets:0n,trackedClaims:E,actualClaims:E,liabilities:E,pendingPlatform:E/3n,unrealizedFees:E,solvent:true,claimsBacked:true,platformMatches:true});
 assert.equal((await f.runtime.runOnce()).state,'waiting');assert.equal(f.adapter.broadcasts.length,0);assert.equal(f.store.get('halt'),null);
}));
test('a transient inconsistent accounting read retries without persisting a halt or signing',t=>run(t,async f=>{
 let reads=0;f.adapter.getAccountingStatus=async()=>({assets:E,liabilities:E,solvent:true,platformMatches:++reads>1});
 await assert.rejects(f.runtime.runOnce(),/reads disagreed/);
 assert.equal(f.store.get('halt'),null);assert.equal(f.adapter.signs.length,0);
 assert.equal((await f.runtime.runOnce()).state,'broadcast');
}));
test('an accounting halt recovers only after two passing confirmed snapshots and retains nonce and jobs',t=>run(t,async f=>{
 f.store.set('halt',{reason:'Revenue accounting invariant failed',at:10});
 f.store.set('expectedNonce',0);
 const reads=[];f.adapter.getAccountingStatus=async block=>{reads.push(block);return {assets:E,liabilities:E,solvent:true,platformMatches:true};};
 const result=await f.runtime.runOnce();
 assert.equal(result.state,'accounting-recovered');assert.deepEqual(reads,[0,1]);
 assert.equal(f.store.get('halt'),null);assert.equal(f.store.get('expectedNonce'),0);assert.equal(f.store.get('cursor'),null);
 assert.equal(f.adapter.signs.length,0);assert.equal(f.store.jobs().length,0);
 assert.equal((await f.runtime.runOnce()).state,'broadcast');
}));
test('one good checkpoint cannot release an accounting halt while another still has a mismatch',t=>run(t,async f=>{
 f.store.set('halt',{reason:'Revenue accounting invariant failed',at:10});
 f.adapter.getAccountingStatus=async block=>({assets:E,liabilities:E,solvent:true,platformMatches:block===0});
 assert.equal((await f.runtime.runOnce()).state,'halted');assert.ok(f.store.get('halt'));assert.equal(f.adapter.signs.length,0);
}));
test('RPC failure during accounting recovery preserves the halt and transaction journal',t=>run(t,async f=>{
 await f.runtime.runOnce();const job=f.store.activeJob();
 f.store.set('halt',{reason:'Revenue accounting invariant failed',at:10});
 f.adapter.getAccountingStatus=async()=>{throw Error('RPC unavailable');};
 await assert.rejects(f.runtime.runOnce(),/RPC unavailable/);
 assert.ok(f.store.get('halt'));assert.equal(f.store.activeJob().tx_hash,job.tx_hash);assert.equal(f.adapter.signs.length,1);
}));
test('successful accounting recovery reconciles the original signed job before any new spending',t=>run(t,async f=>{
 await f.runtime.runOnce();const job=f.store.activeJob();
 f.store.set('halt',{reason:'Revenue accounting invariant failed',at:10});
 f.adapter.getAccountingStatus=async()=>({assets:E,liabilities:E,solvent:true});
 assert.equal((await f.runtime.runOnce()).state,'accounting-recovered');
 assert.equal(f.store.activeJob().tx_hash,job.tx_hash);assert.equal(f.adapter.signs.length,1);
 assert.equal((await f.runtime.runOnce()).state,'pending');assert.equal(f.adapter.signs.length,1);
}));
test('a reorg during recovery cannot erase the accounting halt',t=>run(t,async f=>{
 f.store.set('halt',{reason:'Revenue accounting invariant failed',at:10});
 f.adapter.getAccountingStatus=async block=>{f.adapter.blocks[block].hash=hash('replacement');return {assets:E,liabilities:E,solvent:true};};
 await assert.rejects(f.runtime.runOnce(),/snapshot changed during reading/);
 assert.ok(f.store.get('halt'));assert.equal(f.adapter.signs.length,0);
}));
test('non-accounting safety halts stay sticky even if accounting now passes',t=>run(t,async f=>{
 f.store.set('halt',{reason:'Unknown pending nonce; refusing a second transaction',at:10});
 f.adapter.getAccountingStatus=async()=>{throw Error('Must not try accounting recovery');};
 assert.equal((await f.runtime.runOnce()).state,'halted');assert.ok(f.store.get('halt'));assert.equal(f.adapter.signs.length,0);
}));
test('canonical actual platform payment evidence remains indexed independently of accrual',t=>run(t,async f=>{
 const base={blockNumber:1,blockHash:f.adapter.blocks[1].hash,transactionHash:hash('fee-tx')};
 f.adapter.getIncomeEvents=async()=>[
  {...base,id:'fee:0',eventName:'FeeCredited',args:{platform:4n}},
  {...base,id:'fee:1',eventName:'ExternalFeeCredited',args:{platform:6n}},
  {...base,id:'fee:2',eventName:'PlatformPaid',args:{amount:11n}},
 ];
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.store.incomeEvents().length,3);assert.equal(f.store.status().platformPayments.length,1);
}));
test('claim-only transaction accrues platform ownership without same-transaction payment',t=>run(t,async f=>{
 f.adapter.auto.availableBudget=0n;f.adapter.getIncomeEvents=async()=>[{id:'claim-only',blockNumber:1,blockHash:f.adapter.blocks[1].hash,transactionHash:hash('fee-tx'),eventName:'PlatformAccrued',args:{wallet:`0x${'01'.repeat(20)}`,amount:10n,cumulativeAccrued:10n}}];
 assert.equal((await f.runtime.runOnce()).state,'waiting');assert.equal(f.store.get('cursor'),1);assert.equal(f.store.incomeEvents().length,1);assert.equal(f.adapter.signs.length,0);
}));
test('four-source budget mismatch stops execution even with enough native assets',t=>run(t,async f=>{
 f.adapter.getAccountingStatus=async()=>({assets:E,liabilities:E,pendingPlatform:0n,solvent:true,budgetMatches:false});
 assert.equal((await f.runtime.runOnce()).state,'halted');assert.equal(f.adapter.signs.length,0);
}));
test('amount is quote-sized by binary search and never below configured minimum',t=>run(t,async f=>{
 f.adapter.quoteAuto=async amount=>({amountOut:amount*10n,impactBps:amount/(10n**15n)});
 const result=await f.runtime.runOnce();assert.equal(result.state,'broadcast');const p=f.store.activeJob().plan;assert.ok(p.amount<=201n*10n**15n);assert.ok(p.amount>=E/20n);assert.ok(p.impactBps<=200n);assert.equal(p.minOut,p.quotedOut*9800n/10000n);
}));
test('minimum amount failing impact protection causes no transaction',t=>run(t,async f=>{
 f.adapter.quoteAuto=async amount=>({amountOut:amount*10n,impactBps:500n});assert.equal((await f.runtime.runOnce()).state,'waiting');assert.equal(f.adapter.signs.length,0);
}));
test('low gas pauses execution without touching budget or creating a signed task',t=>run(t,async f=>{
 f.adapter.balance=0n;assert.equal((await f.runtime.runOnce()).state,'gas-low');assert.equal(f.store.jobs().length,0);assert.equal(f.adapter.auto.budget,E);
}));
test('an automatic swap signs a fresh quote and keeps its configured price protection',t=>run(t,async f=>{
 f.adapter.quoteAuto=async(amount,block)=>({amountOut:amount*(block==='latest'?11n:10n),impactBps:20n});
 assert.equal((await f.runtime.runOnce()).state,'broadcast');
 const plan=f.store.activeJob().plan;
 assert.equal(plan.quotedOut,plan.amount*11n);
 assert.equal(plan.minOut,plan.quotedOut*9800n/10000n);
}));

test('expired auto bytes unseen by both transaction and nonce checks are retired without consuming the nonce',t=>run(t,async f=>{
 f.adapter.broadcastError='timeout';assert.equal((await f.runtime.runOnce()).state,'broadcast-unknown');
 const old=f.store.activeJob();
 f.adapter.addBlock(old.plan.deadline-1);f.adapter.addBlock(old.plan.deadline);f.adapter.addBlock(old.plan.deadline+1);
 assert.equal((await f.runtime.runOnce()).state,'broadcast-unknown'); // confirmed anchor still predates deadline
 f.adapter.addBlock(old.plan.deadline+2);f.adapter.addBlock(old.plan.deadline+3);
 const sends=f.adapter.broadcasts.length;
 assert.equal((await f.runtime.runOnce()).state,'expired-unsent');
 assert.equal(f.adapter.broadcasts.length,sends);
 assert.equal(f.store.job(old.id).status,'cancelled');assert.equal(f.store.get('expectedNonce'),old.nonce);
 f.adapter.broadcastError=null;
 assert.equal((await f.runtime.runOnce()).state,'broadcast');
 assert.equal(f.store.activeJob().nonce,old.nonce);assert.notEqual(f.store.activeJob().tx_hash,old.tx_hash);
}));

test('an expired automatic swap that is still visible in the mempool is not replaced',t=>run(t,async f=>{
 await f.runtime.runOnce();const job=f.store.activeJob();
 for(let offset=1;offset<=3;offset++)f.adapter.addBlock(job.plan.deadline+offset);
 assert.equal((await f.runtime.runOnce()).state,'pending');
 assert.equal(f.store.activeJob().tx_hash,job.tx_hash);assert.equal(f.adapter.signs.length,1);
}));

test('broadcast timeout and restart replay exact bytes and nonce instead of signing another transaction',t=>run(t,async f=>{
 f.adapter.broadcastError='timeout';assert.equal((await f.runtime.runOnce()).state,'broadcast-unknown');const original=f.store.activeJob();assert.equal(original.broadcast_attempts,1);f.store.close();
 f.store=new KeeperStore(f.path);f.runtime=new KeeperRuntime({store:f.store,adapter:f.adapter,executeLocal:true});f.adapter.broadcastError=null;
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.adapter.signs.length,1);assert.equal(f.adapter.broadcasts[0],f.adapter.broadcasts[1]);assert.equal(f.store.activeJob().nonce,original.nonce);
}));
test('receipt success without execution event halts instead of fabricating a burn',t=>run(t,async f=>{
 await f.runtime.runOnce();f.adapter.confirm(f.store.activeJob(),'success','wrong-task');assert.equal((await f.runtime.runOnce()).state,'halted');assert.notEqual(f.store.jobs()[0].status,'confirmed');
}));
test('receipt waits required descendants and verifies canonical block hash',t=>run(t,async f=>{
 await f.runtime.runOnce();const j=f.store.activeJob(),b=f.adapter.addBlock(204);f.adapter.receipts.set(j.tx_hash,{blockNumber:b.number,blockHash:b.hash,status:'success',evidence:j.id});
 assert.equal((await f.runtime.runOnce()).state,'confirming');f.adapter.addBlock(205);f.adapter.addBlock(206);assert.equal((await f.runtime.runOnce()).state,'confirmed');
}));
test('receipt and nonce confirmation are committed atomically through a database failure',t=>run(t,async f=>{
 await f.runtime.runOnce();const j=f.store.activeJob();f.adapter.confirm(j);const set=f.store.set.bind(f.store);
 f.store.set=(key,value)=>{if(key==='expectedNonce'&&value===1)throw Error('interrupted commit');return set(key,value);};
 await assert.rejects(f.runtime.runOnce(),/interrupted commit/);assert.equal(f.store.activeJob().status,'broadcast');assert.equal(f.store.get('expectedNonce'),0);
 f.store.set=set;assert.equal((await f.runtime.runOnce()).state,'confirmed');assert.equal(f.store.get('expectedNonce'),1);assert.equal(f.adapter.signs.length,1);
}));
test('unknown nonce queue stops sending',t=>run(t,async f=>{
 f.adapter.pendingNonce=1;assert.equal((await f.runtime.runOnce()).state,'halted');assert.equal(f.adapter.signs.length,0);
}));
test('nonce changed outside recorded history stops a new transaction',t=>run(t,async f=>{
 f.store.set('expectedNonce',0);f.adapter.pendingNonce=1;f.adapter.latestNonce=1;assert.equal((await f.runtime.runOnce()).state,'halted');assert.equal(f.adapter.signs.length,0);
}));
test('missing receipt with consumed nonce halts rather than re-paying',t=>run(t,async f=>{
 await f.runtime.runOnce();f.adapter.latestNonce=1;f.adapter.pendingNonce=1;assert.equal((await f.runtime.runOnce()).state,'halted');assert.equal(f.adapter.signs.length,1);assert.equal(f.adapter.broadcasts.length,1);
}));
test('nonce rewinding behind the in-flight transaction halts instead of creating a nonce gap',t=>run(t,async f=>{
 f.adapter.latestNonce=2;f.adapter.pendingNonce=2;await f.runtime.runOnce();f.adapter.latestNonce=1;f.adapter.pendingNonce=1;f.adapter.known.clear();
 assert.equal((await f.runtime.runOnce()).state,'halted');assert.equal(f.adapter.signs.length,1);assert.equal(f.adapter.broadcasts.length,1);
}));
test('database lease excludes a second process and expiry permits recovery',t=>run(t,async f=>{
 assert.equal(f.store.acquireLease('other',1000000,30000),true);assert.equal((await f.runtime.runOnce()).state,'leased');f.setNow(1030001);assert.equal((await f.runtime.runOnce()).state,'broadcast');
}));
test('lease takeover while signing prevents the previous owner from persisting or broadcasting',t=>run(t,async f=>{
 const sign=f.adapter.sign.bind(f.adapter);f.adapter.sign=async(...args)=>{const result=await sign(...args);f.setNow(1030001);assert.equal(f.store.acquireLease('new-owner',1030001,30000),true);return result;};
 await assert.rejects(f.runtime.runOnce(),/lease was lost/);assert.equal(f.store.jobs().length,0);assert.equal(f.adapter.broadcasts.length,0);
}));
test('one failed expiry task does not block another eligible launch',t=>run(t,async f=>{
 for(const b of f.adapter.blocks)b.timestamp+=700000;f.adapter.addLaunch(1);f.adapter.addLaunch(2);f.adapter.auto.budget=0n;
 await f.runtime.runOnce();const first=f.store.activeJob();assert.equal(first.plan.launchId,'1');f.adapter.confirm(first,'reverted');assert.equal((await f.runtime.runOnce()).state,'reverted');
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.store.activeJob().plan.launchId,'2');
}));
test('config changed after signing but before first broadcast invalidates unsent task',t=>run(t,async f=>{
 const sign=f.adapter.sign.bind(f.adapter);f.adapter.sign=async(...args)=>{const signed=await sign(...args);f.adapter.auto.config.revision=2n;return signed;};
 assert.equal((await f.runtime.runOnce()).state,'configuration-changed');assert.equal(f.adapter.broadcasts.length,0);assert.equal(f.store.jobs()[0].status,'cancelled');
}));
test('canonical reorg removes index records and reconciles original signed bytes',t=>run(t,async f=>{
 await f.runtime.runOnce();const j=f.store.activeJob();f.adapter.confirm(j);assert.equal((await f.runtime.runOnce()).state,'confirmed');
 f.adapter.blocks=f.adapter.blocks.slice(0,4);f.adapter.addBlock(300);f.adapter.addBlock(301);f.adapter.addBlock(302);f.adapter.receipts.clear();f.adapter.known.clear();f.adapter.latestNonce=0;f.adapter.pendingNonce=0;f.adapter.auto.lastAutoAt=0;
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.adapter.signs.length,1);assert.equal(f.adapter.broadcasts[0],f.adapter.broadcasts[1]);assert.equal(f.store.activeJob().id,j.id);
}));
test('reorg of a reverted receipt also reconciles its original nonce and bytes',t=>run(t,async f=>{
 await f.runtime.runOnce();const j=f.store.activeJob();f.adapter.confirm(j,'reverted');assert.equal((await f.runtime.runOnce()).state,'reverted');
 f.adapter.blocks=f.adapter.blocks.slice(0,4);f.adapter.addBlock(300);f.adapter.addBlock(301);f.adapter.addBlock(302);f.adapter.receipts.clear();f.adapter.known.clear();f.adapter.latestNonce=0;f.adapter.pendingNonce=0;
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.adapter.signs.length,1);assert.equal(f.adapter.broadcasts[0],f.adapter.broadcasts[1]);
}));
test('automatic buyback sizes only actual available budget rather than its receivable',t=>run(t,async f=>{
 f.adapter.auto.budget=10n*E;f.adapter.auto.availableBudget=E/10n;f.adapter.auto.receivable=99n*E/10n;
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.store.activeJob().plan.amount,E/10n);
}));
test('unbacked tracked claims and inconsistent platform accrual stop sending',t=>run(t,async f=>{
 f.adapter.getAccountingStatus=async()=>({assets:E,liabilities:E,pendingPlatform:0n,solvent:true,claimsBacked:false});
 assert.equal((await f.runtime.runOnce()).state,'halted');assert.equal(f.adapter.signs.length,0);
}));
test('old and new operator payees are flushed to their own wallets before the initial buyback',t=>run(t,async f=>{
 f.adapter.payees=[payee(1),payee(2)];
 for(const expected of [wallet(1),wallet(2)]) {
  assert.equal((await f.runtime.runOnce()).state,'broadcast');const job=f.store.activeJob();assert.equal(job.kind,'flushPlatform');assert.equal(job.plan.wallet,expected);
  f.adapter.confirm(job);assert.equal((await f.runtime.runOnce()).state,'confirmed');
 }
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.store.activeJob().kind,'autoBuyAndBurn');assert.equal(f.adapter.payees[0].paid,E/10n);assert.equal(f.adapter.payees[1].paid,E/10n);
}));
test('rejecting operator cools independently while another payee, expiry and buyback proceed',t=>run(t,async f=>{
 f.adapter.payees=[{...payee(1),reject:true},payee(2)];for(const block of f.adapter.blocks)block.timestamp+=700000;f.adapter.addLaunch(9);
 for(const expected of ['flushPlatform','settle','autoBuyAndBurn']) {
  assert.equal((await f.runtime.runOnce()).state,'broadcast');const job=f.store.activeJob();assert.equal(job.kind,expected);if(expected==='flushPlatform')assert.equal(job.plan.wallet,wallet(2));
  f.adapter.confirm(job);assert.equal((await f.runtime.runOnce()).state,'confirmed');
 }
 assert.equal(f.adapter.payees[0].due,E/10n);assert.equal(f.store.cooling(`flush:${wallet(1)}`,1000000),true);
}));
test('continuous platform backlog cannot starve expired invitations or an eligible buyback',t=>run(t,async f=>{
 f.adapter.payees=Array.from({length:8},(_,n)=>payee(n+1));for(const block of f.adapter.blocks)block.timestamp+=700000;f.adapter.addLaunch(9);
 const kinds=[];for(let i=0;i<4;i++) {
  assert.equal((await f.runtime.runOnce()).state,'broadcast');const job=f.store.activeJob();kinds.push(job.kind);f.adapter.confirm(job);assert.equal((await f.runtime.runOnce()).state,'confirmed');
 }
 assert.deepEqual(kinds,['flushPlatform','flushPlatform','settle','autoBuyAndBurn']);
 assert.ok(f.adapter.payees.some(p=>p.due>0n));
}));
test('a batch of poisoned payees is bounded and does not monopolize the execution cycle',t=>run(t,async f=>{
 f.adapter.payees=[...Array.from({length:17},(_,n)=>({...payee(n+1),reject:true})),payee(18)];let previews=0;
 const preview=f.adapter.previewPlatformFlush.bind(f.adapter);f.adapter.previewPlatformFlush=async(...args)=>{previews++;return preview(...args);};
 await f.runtime.runOnce();const buy=f.store.activeJob();assert.equal(buy.kind,'autoBuyAndBurn');assert.equal(previews,16);f.adapter.confirm(buy);assert.equal((await f.runtime.runOnce()).state,'confirmed');
 await f.runtime.runOnce();assert.equal(f.store.activeJob().kind,'flushPlatform');assert.equal(f.store.activeJob().plan.wallet,wallet(18));
}));
test('flush preflight failure defers only that wallet and persists its retry state over restart',t=>run(t,async f=>{
 f.adapter.payees=[payee(1)];f.adapter.simulate=async call=>{if(call.data.kind==='flushPlatform')throw Error('recipient changed to rejecting');};
 assert.equal((await f.runtime.runOnce()).state,'task-deferred');assert.equal(f.store.jobs().length,0);f.store.close();f.store=new KeeperStore(f.path);f.runtime=new KeeperRuntime({store:f.store,adapter:f.adapter,executeLocal:true,now:()=>1000000});
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.store.activeJob().kind,'autoBuyAndBurn');assert.equal(f.store.status().cooldowns[0].task_key,`flush:${wallet(1)}`);
}));
test('ambiguous flush broadcast restarts with the same wallet, nonce and original raw bytes',t=>run(t,async f=>{
 f.adapter.payees=[payee(1)];f.adapter.broadcastError='timeout';assert.equal((await f.runtime.runOnce()).state,'broadcast-unknown');const original=f.store.activeJob();assert.equal(original.kind,'flushPlatform');f.store.close();
 f.store=new KeeperStore(f.path);f.runtime=new KeeperRuntime({store:f.store,adapter:f.adapter,executeLocal:true});f.adapter.broadcastError=null;
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.adapter.signs.length,1);assert.equal(f.adapter.broadcasts[0],f.adapter.broadcasts[1]);assert.equal(f.store.activeJob().nonce,original.nonce);
}));
test('flush confirmation does not redraw the durable automatic random target',t=>run(t,async f=>{
 f.adapter.auto.lastAutoAt=150;f.runtime.executeLocal=false;await f.runtime.runOnce();const schedule=f.store.get('schedule');f.adapter.payees=[payee(1)];f.runtime.executeLocal=true;
 await f.runtime.runOnce();f.adapter.confirm(f.store.activeJob());assert.equal((await f.runtime.runOnce()).state,'confirmed');assert.deepEqual(f.store.get('schedule'),schedule);
}));
test('reorg of a flush restores the original transaction without redirecting the payee',t=>run(t,async f=>{
 f.adapter.payees=[payee(1)];await f.runtime.runOnce();const job=f.store.activeJob();f.adapter.confirm(job);assert.equal((await f.runtime.runOnce()).state,'confirmed');
 f.adapter.blocks=f.adapter.blocks.slice(0,4);f.adapter.addBlock(300);f.adapter.addBlock(301);f.adapter.addBlock(302);f.adapter.receipts.clear();f.adapter.known.clear();f.adapter.latestNonce=0;f.adapter.pendingNonce=0;f.adapter.payees=[payee(1)];
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.store.activeJob().plan.wallet,wallet(1));assert.equal(f.adapter.broadcasts[0],f.adapter.broadcasts[1]);assert.equal(f.adapter.signs.length,1);
}));
test('standalone realization unlocks buyback without paying or depending on a rejecting wallet',t=>run(t,async f=>{
 f.adapter.trackedClaims=E;f.adapter.auto.availableBudget=0n;f.adapter.payees=[{...payee(1),reject:true}];
 await f.runtime.runOnce();const realization=f.store.activeJob();assert.equal(realization.kind,'realizeFees');f.adapter.confirm(realization);assert.equal((await f.runtime.runOnce()).state,'confirmed');
 assert.equal(f.adapter.payees[0].due,E/10n);assert.equal(f.adapter.payees[0].paid,0n);assert.equal(f.adapter.trackedClaims,0n);
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.store.activeJob().kind,'autoBuyAndBurn');
}));
test('continuous new claims and payee backlog cannot starve flush, expiry or automatic buyback',t=>run(t,async f=>{
 f.adapter.trackedClaims=E;f.adapter.payees=Array.from({length:8},(_,n)=>payee(n+1));for(const block of f.adapter.blocks)block.timestamp+=700000;f.adapter.addLaunch(9);
 const kinds=[];for(let i=0;i<5;i++) {
  assert.equal((await f.runtime.runOnce()).state,'broadcast');const job=f.store.activeJob();kinds.push(job.kind);f.adapter.confirm(job);assert.equal((await f.runtime.runOnce()).state,'confirmed');f.adapter.trackedClaims=E;
 }
 assert.deepEqual(kinds,['realizeFees','autoBuyAndBurn','flushPlatform','flushPlatform','settle']);
}));
test('a due buyback can use newly realized fees before pending payouts run again',t=>run(t,async f=>{
 f.adapter.trackedClaims=E;
 f.adapter.auto.availableBudget=0n;
 f.adapter.payees=[payee(1),payee(2)];
 assert.equal((await f.runtime.runOnce()).state,'broadcast');
 const realization=f.store.activeJob();
 assert.equal(realization.kind,'realizeFees');
 f.adapter.confirm(realization);
 assert.equal((await f.runtime.runOnce()).state,'confirmed');
 assert.equal((await f.runtime.runOnce()).state,'broadcast');
 const buyback=f.store.activeJob();
 assert.equal(buyback.kind,'autoBuyAndBurn');
 f.adapter.confirm(buyback);
 assert.equal((await f.runtime.runOnce()).state,'confirmed');
 assert.equal((await f.runtime.runOnce()).state,'broadcast');
 assert.equal(f.store.activeJob().kind,'flushPlatform');
}));
test('realization survives ambiguous broadcast restart and receipt reorg using the same signed bytes',t=>run(t,async f=>{
 f.adapter.trackedClaims=E;f.adapter.broadcastError='timeout';assert.equal((await f.runtime.runOnce()).state,'broadcast-unknown');const original=f.store.activeJob();assert.equal(original.kind,'realizeFees');f.store.close();
 f.store=new KeeperStore(f.path);f.runtime=new KeeperRuntime({store:f.store,adapter:f.adapter,executeLocal:true});f.adapter.broadcastError=null;
 assert.equal((await f.runtime.runOnce()).state,'broadcast');f.adapter.confirm(f.store.activeJob());assert.equal((await f.runtime.runOnce()).state,'confirmed');
 f.adapter.blocks=f.adapter.blocks.slice(0,4);f.adapter.addBlock(300);f.adapter.addBlock(301);f.adapter.addBlock(302);f.adapter.receipts.clear();f.adapter.known.clear();f.adapter.latestNonce=0;f.adapter.pendingNonce=0;f.adapter.trackedClaims=E;
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.adapter.signs.length,1);assert.equal(f.adapter.broadcasts[0],f.adapter.broadcasts[2]);
}));
test('a reorg preserves and restores contiguous known own nonces without tripping the new-send index',t=>run(t,async f=>{
 await f.runtime.runOnce();const first=f.store.activeJob();f.adapter.confirm(first);assert.equal((await f.runtime.runOnce()).state,'confirmed');
 f.adapter.payees=[payee(1)];await f.runtime.runOnce();const second=f.store.activeJob();assert.equal(second.nonce,1);assert.equal(second.status,'broadcast');
 f.adapter.blocks=f.adapter.blocks.slice(0,4);f.adapter.addBlock(300);f.adapter.addBlock(301);f.adapter.addBlock(302);f.adapter.receipts.clear();f.adapter.latestNonce=0;f.adapter.pendingNonce=2;f.adapter.auto.lastAutoAt=0;f.adapter.auto.budget=E;
 assert.equal((await f.runtime.runOnce()).state,'pending');assert.equal(f.store.activeJob().nonce,0);assert.equal(f.store.get('halt'),null);
 f.adapter.known.delete(first.tx_hash);f.adapter.pendingNonce=0;
 assert.equal((await f.runtime.runOnce()).state,'broadcast');assert.equal(f.store.job(first.id).status,'orphaned');assert.equal(f.store.job(second.id).status,'broadcast');assert.equal(f.adapter.broadcasts[0],f.adapter.broadcasts[2]);
 f.adapter.confirm(f.store.activeJob());f.adapter.pendingNonce=2;assert.equal((await f.runtime.runOnce()).state,'confirmed');assert.equal((await f.runtime.runOnce()).state,'pending');
 f.adapter.confirm(f.store.activeJob());assert.equal((await f.runtime.runOnce()).state,'confirmed');assert.equal(f.store.get('expectedNonce'),2);assert.equal(f.adapter.signs.length,2);
}));
test('a missing or replaced hash inside a persisted pending nonce range still halts',t=>run(t,async f=>{
 await f.runtime.runOnce();const first=f.store.activeJob();f.adapter.confirm(first);await f.runtime.runOnce();f.adapter.payees=[payee(1)];await f.runtime.runOnce();const second=f.store.activeJob();
 f.adapter.blocks=f.adapter.blocks.slice(0,4);f.adapter.addBlock(300);f.adapter.addBlock(301);f.adapter.addBlock(302);f.adapter.receipts.clear();f.adapter.latestNonce=0;f.adapter.pendingNonce=2;f.adapter.known.delete(second.tx_hash);
 assert.equal((await f.runtime.runOnce()).state,'halted');assert.match(f.store.get('halt').reason,/Unknown transaction/);assert.equal(f.adapter.signs.length,2);
}));
test('accounting snapshot reorg retries without persisting a false insolvency halt',t=>run(t,async f=>{
 f.runtime.executeLocal=false;f.adapter.getAccountingStatus=async()=>{
  f.adapter.blocks.at(-1).hash=hash('new-head-during-accounting');
  return {assets:0n,liabilities:E,pendingPlatform:0n,solvent:true,claimsBacked:false};
 };
 await assert.rejects(f.runtime.runOnce(),/snapshot changed during reading/);assert.equal(f.store.get('halt'),null);assert.equal(f.adapter.signs.length,0);
 f.adapter.getAccountingStatus=async()=>({assets:E,liabilities:E,pendingPlatform:0n,solvent:true,claimsBacked:true});
 assert.equal((await f.runtime.runOnce()).state,'dry-run');assert.equal(f.store.get('halt'),null);
}));
test('mining between receipt and nonce reads rechecks its own receipt without an unknown-nonce halt',t=>run(t,async f=>{
 await f.runtime.runOnce();const job=f.store.activeJob(),read=f.adapter.getReceipt.bind(f.adapter);let reads=0;
 f.adapter.getReceipt=async hash=>{reads++;if(reads===1){f.adapter.confirm(job);return null;}return read(hash);};
 assert.equal((await f.runtime.runOnce()).state,'confirmed');assert.equal(reads,2);assert.equal(f.store.get('halt'),null);assert.equal(f.adapter.signs.length,1);
}));
test('a canonical own mined transaction with temporarily missing receipt waits rather than halting',t=>run(t,async f=>{
 await f.runtime.runOnce();const job=f.store.activeJob(),read=f.adapter.getReceipt.bind(f.adapter);let first=true;
 f.adapter.getReceipt=async()=>{if(first){first=false;f.adapter.confirm(job);const receipt=f.adapter.receipts.get(job.tx_hash);f.adapter.known.set(job.tx_hash,{hash:job.tx_hash,blockNumber:receipt.blockNumber,blockHash:receipt.blockHash});}return null;};
 assert.equal((await f.runtime.runOnce()).state,'receipt-awaiting');assert.equal(f.store.get('halt'),null);assert.equal(f.adapter.signs.length,1);
 f.adapter.getReceipt=read;assert.equal((await f.runtime.runOnce()).state,'confirmed');
}));
test('nonce rewind during a changed head retries before declaring a stable history mismatch',t=>run(t,async f=>{
 f.adapter.latestNonce=2;f.adapter.pendingNonce=2;await f.runtime.runOnce();let first=true;
 f.adapter.getReceipt=async()=>{if(first){first=false;f.adapter.addBlock(500);f.adapter.latestNonce=1;f.adapter.pendingNonce=1;}return null;};
 assert.equal((await f.runtime.runOnce()).state,'chain-changed');assert.equal(f.store.get('halt'),null);assert.equal(f.adapter.signs.length,1);
 assert.equal((await f.runtime.runOnce()).state,'halted','stable unexplained rewind remains blocked');
}));
test('receipt evidence read across a reorg retries instead of storing a false missing-event halt',t=>run(t,async f=>{
 await f.runtime.runOnce();const job=f.store.activeJob();f.adapter.confirm(job);
 f.adapter.verifyReceipt=async()=>{const r=f.adapter.receipts.get(job.tx_hash);f.adapter.blocks[r.blockNumber].hash=hash('receipt-block-reorg');return false;};
 await assert.rejects(f.runtime.runOnce(),/snapshot changed during reading/);assert.equal(f.store.get('halt'),null);assert.equal(f.store.activeJob().status,'broadcast');
}));
for(const finishedBy of ['another settler','recipient endorsement'])test(`eventless expiry after ${finishedBy} confirms idempotently without stopping the service`,t=>run(t,async f=>{
 for(const block of f.adapter.blocks)block.timestamp+=700000;f.adapter.addLaunch(9);f.adapter.auto.availableBudget=0n;
 await f.runtime.runOnce();const job=f.store.activeJob();assert.equal(job.kind,'settle');f.adapter.confirm(job);
 const state=f.adapter.launchStates.get('9');state.expiredSettled=finishedBy==='another settler';state.endorsed=finishedBy==='recipient endorsement';
 const receipt=f.adapter.receipts.get(job.tx_hash);receipt.logs=[];
 const proof={addresses:{revenue:wallet(90)},getLaunch:async(id,block)=>{assert.equal(id,'9');assert.equal(block,Number(receipt.blockNumber));return state;}};
 f.adapter.verifyReceipt=(plan,observed)=>ViemKeeperAdapter.prototype.verifyReceipt.call(proof,plan,observed);
 assert.equal((await f.runtime.runOnce()).state,'confirmed');assert.equal(f.store.get('halt'),null);assert.equal(f.store.get('expectedNonce'),1);
 assert.equal((await f.runtime.runOnce()).state,'waiting');assert.equal(f.adapter.signs.length,1);
}));
test('eventless expiry without a proven completed state still halts instead of fabricating success',t=>run(t,async f=>{
 for(const block of f.adapter.blocks)block.timestamp+=700000;f.adapter.addLaunch(9);f.adapter.auto.availableBudget=0n;
 await f.runtime.runOnce();const job=f.store.activeJob();f.adapter.confirm(job);f.adapter.launchStates.get('9').expiredSettled=false;f.adapter.receipts.get(job.tx_hash).logs=[];
 const proof={addresses:{revenue:wallet(90)},getLaunch:async()=>f.adapter.launchStates.get('9')};
 f.adapter.verifyReceipt=(plan,observed)=>ViemKeeperAdapter.prototype.verifyReceipt.call(proof,plan,observed);
 assert.equal((await f.runtime.runOnce()).state,'halted');assert.equal(f.store.activeJob().status,'broadcast');assert.equal(f.adapter.signs.length,1);
}));


test('a thousand empty Keeper blocks use sparse reads and never sign during catch-up',t=>run(t,async f=>{
 for(let i=0;i<1000;i++)f.adapter.addBlock(204+i);
 let reads=0;const read=f.adapter.getBlock.bind(f.adapter);
 f.adapter.getBlock=async n=>{reads++;return read(n);};
 const result=await f.runtime.runOnce();
 assert.equal(result.state,'indexing');assert.equal(result.cursor,999);
 assert.ok(reads<=6);assert.equal(f.adapter.signs.length,0);
 assert.equal(f.store.block(0).hash,f.adapter.blocks[0].hash);assert.equal(f.store.block(999).hash,f.adapter.blocks[999].hash);
 assert.equal(f.store.block(500),null);
},{maxScan:1000,executeLocal:false}));
