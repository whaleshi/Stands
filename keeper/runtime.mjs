import {scanCanonicalRange} from '../shared/canonical-range.mjs';
import { randomInt, randomUUID } from 'node:crypto';
import { keccak256, stringToHex } from 'viem';
import { networkPolicy } from './network.mjs';

const min = (...values) => values.reduce((a,b) => a < b ? a : b);
const asNumber = n => { const x=Number(n); if (!Number.isSafeInteger(x)) throw new Error('Unsafe integer'); return x; };
const errText = error => String(error?.shortMessage ?? error?.message ?? error).slice(0, 1500);
export const rpcErrorDetail=error=>{
 const parts=[];
 for(let depth=0;error&&depth<5;depth++,error=error.cause){
  const value=String(error.details??error.shortMessage??error.message??'').split('\n')[0]
    .replace(/https?:\/\/[^\s"'<>]+/gi,'[RPC]').replace(/0x[0-9a-f]{64,}/gi,'[redacted]').slice(0,220);
  if(value&&!parts.includes(value))parts.push(value);
 }
 return parts.join(' | ');
};
export class SafetyHalt extends Error {}
const ACCOUNTING_HALT='Revenue accounting invariant failed';
const isAutoKind=kind=>kind==='autoBuyAndBurn'||kind==='customBuyAndBurn';
const vaultKey=(key,factory)=>factory?`${key}:${factory}`:key;
const scheduleKey=(kind,factory)=>kind==='customBuyAndBurn'?vaultKey('customSchedule',factory):'schedule';
export function accountingFailures(accounting) {
  return [...(!accounting.solvent?['solvent']:[]),...(BigInt(accounting.assets)<BigInt(accounting.liabilities)?['assets']:[]),
    ...['claimsBacked','platformMatches','availableMatches','budgetMatches','liabilitiesMatch'].filter(name=>accounting[name]===false)];
}

/** Adapter methods are injected; this engine never constructs an unrestricted contract call. */
export class KeeperRuntime {
  constructor({ store, adapter, confirmations = 2, startBlock = 0, activationBlock = startBlock, owner = randomUUID(), random = randomInt,
    now = Date.now, executeLocal = false, minGasBalance = 100000000000000n, leaseMs = 30000, maxScan = 200, network='local', chainId }) {
    if (!Number.isInteger(confirmations) || confirmations < 1) throw new Error('At least one confirmation is required');
    if (!Number.isSafeInteger(activationBlock) || activationBlock < startBlock || !Number.isSafeInteger(maxScan) || maxScan < 1) throw new Error('Invalid keeper indexing configuration');
    Object.assign(this, {store, adapter, confirmations, startBlock, activationBlock, owner, random, now, executeLocal, minGasBalance, leaseMs, maxScan});
    this.networkPolicy=networkPolicy({network,chainId});
  }
  halt(reason, data={}) { this.store.set('halt', {reason, ...data, at:this.now()}); this.store.audit('safety.halt',{reason,...data},this.now()); throw new SafetyHalt(reason); }
  assertLease() { if(!this.store.ownsLease(this.owner,this.now()))throw new Error('Execution lease was lost; retry under the current lease owner'); }
  async canonicalSnapshot(block,read) {
    const expectedHash=block.hash;
    const before=await this.adapter.getBlock(block.number);
    if(before?.hash!==expectedHash)throw new Error('Canonical snapshot changed before reading; retry');
    const value=await read();
    const after=await this.adapter.getBlock(block.number);
    if(after?.hash!==expectedHash)throw new Error('Canonical snapshot changed during reading; retry');
    return value;
  }
  async recoverAccounting(halt,head) {
    if(!this.adapter.getAccountingStatus||head.number-this.confirmations-1<this.activationBlock)return {state:'halted',...halt,recoverable:true};
    const first=await this.adapter.getBlock(head.number-this.confirmations-1),last=await this.adapter.getBlock(head.number-this.confirmations);
    if(!first||!last||last.parentHash!==first.hash)throw Error('Recovery checkpoints changed; retry');
    const snapshots=[];
    for(const block of [first,last]) {
      const accounting=await this.canonicalSnapshot(block,()=>this.adapter.getAccountingStatus(block.number));
      if(accountingFailures(accounting).length)return {state:'halted',...halt,recoverable:true};
      snapshots.push({...accounting,blockNumber:block.number,blockHash:block.hash});
    }
    this.assertLease();
    this.store.transaction(()=>{
      this.store.audit('safety.accounting-recovered',{priorAt:halt.at,priorChecks:halt.failedChecks??[],checkpoints:snapshots.map(({blockNumber,blockHash})=>({blockNumber,blockHash}))},this.now());
      this.store.remove('halt');this.store.set('lastAccounting',snapshots.at(-1));
    });
    return {state:'accounting-recovered',blockNumber:last.number};
  }
  async nonceSnapshotChanged(head,latest,pending) {
    const [again,nextLatest,nextPending]=await Promise.all([this.adapter.getHead(),this.adapter.getLatestNonce(),this.adapter.getPendingNonce()]);
    return again.hash!==head.hash||Number(again.number)!==Number(head.number)||nextLatest!==latest||nextPending!==pending;
  }
  taskKey(plan) {
    if(plan.kind==='customProjectFlush')return vaultKey(`custom-flush:${plan.launchId}`,plan.customFactory);
    if(plan.kind==='customBuyAndBurn')return vaultKey('custom-auto',plan.customFactory);
    return plan.kind==='flushPlatform'?`flush:${plan.wallet.toLowerCase()}`:plan.kind==='settle'?`settle:${plan.launchId}`:plan.kind==='realizeFees'?'realize':'auto';
  }
  async runOnce() {
    const started=this.now(),previous=this.store.get('service')??{};
    try {
      const result=await this.runCycle();
      if(result.state!=='leased')this.store.set('service',{...previous,lastCycleAt:this.now(),cycleMs:this.now()-started,lastState:result.state,lastError:result.state==='halted'?result.reason:null,
        consecutiveFailures:['broadcast-unknown','halted'].includes(result.state)?(previous.consecutiveFailures??0)+1:0,...(result.state==='confirmed'?{lastConfirmedAt:this.now(),lastConfirmedHash:result.hash}:{}),
        alert:result.state==='gas-low'?'Keeper Gas insufficient; replenish from operating funds':result.state==='halted'?result.reason:null});
      return result;
    } catch(error) {
      this.store.set('service',{...previous,lastCycleAt:this.now(),cycleMs:this.now()-started,lastState:'error',lastError:errText(error),consecutiveFailures:(previous.consecutiveFailures??0)+1});
      throw error;
    }
  }
  async runCycle() {
    if (!this.store.acquireLease(this.owner,this.now(),this.leaseMs)) return {state:'leased'};
    const heartbeat=setInterval(() => this.store.renewLease(this.owner,this.now(),this.leaseMs),Math.max(100,Math.floor(this.leaseMs/3))); heartbeat.unref();
    try {
      if (await this.adapter.getChainId() !== this.networkPolicy.chainId) this.halt(`RPC chain differs from configured chain ${this.networkPolicy.chainId}`);
      if(this.networkPolicy.genesisHash&&(await this.adapter.getBlock(0))?.hash!==this.networkPolicy.genesisHash)this.halt('Elysium genesis differs from the pinned network');
      const bound=this.store.get('deployment');
      const fingerprint=await this.adapter.deploymentFingerprint();
      if (bound && bound !== fingerprint) this.halt('Deployment changed; use a separate database');
      this.store.set('deployment',fingerprint);
      const halted=this.store.get('halt');
      if(halted&&halted.reason!==ACCOUNTING_HALT)return {state:'halted',...halted};
      const head=await this.adapter.getHead();
      this.store.set('chainHead',head);
      if(halted)return await this.recoverAccounting(halted,head);
      await this.syncCanonical(head);
      if(head.number >= this.activationBlock && this.adapter.getAccountingStatus) {
        const accounting=await this.canonicalSnapshot(head,()=>this.adapter.getAccountingStatus(head.number));
        if(accountingFailures(accounting).length) {
          const checked=await this.canonicalSnapshot(head,()=>this.adapter.getAccountingStatus(head.number));
          const failedChecks=accountingFailures(checked);
          if(!failedChecks.length)throw Error('Accounting reads disagreed; retry a fresh canonical snapshot');
          this.halt(ACCOUNTING_HALT,{...checked,failedChecks,blockNumber:head.number,blockHash:head.hash});
        }
        this.store.set('lastAccounting',{...accounting,blockNumber:head.number,blockHash:head.hash});
      }
      // More than one confirmed receipt can be orphaned by a deep reorg; reconcile in order.
      const active=this.store.activeJob();
      if (active) return await this.reconcile(active,head);
      const cursor=this.store.get('cursor');
      if (cursor == null || cursor < this.startBlock) return {state:'awaiting-confirmations'};
      const confirmedHead=asNumber(head.number)-this.confirmations;
      if(cursor < confirmedHead) return {state:'indexing',cursor,confirmedHead,remaining:confirmedHead-cursor};
      if(cursor < this.activationBlock) return {state:'awaiting-deployment-confirmations',cursor,activationBlock:this.activationBlock};
      const canonical=this.store.block(cursor);
      const plan=await this.choosePlan(canonical);
      if (!plan) return {state:'waiting',schedule:this.store.get('schedule')};
      if (!this.executeLocal) return {state:'dry-run',plan};
      return await this.prepareAndBroadcast(plan,head);
    } catch(error) {
      if (error instanceof SafetyHalt) return {state:'halted',reason:error.message,...(error.message===ACCOUNTING_HALT?{recoverable:true}:{})};
      this.store.audit('cycle.error',{error:errText(error)},this.now());
      throw error;
    } finally {clearInterval(heartbeat);this.store.releaseLease(this.owner);}
  }
  async syncCanonical(head) {
    let cursor=this.store.get('cursor');
    if (cursor != null && cursor >= this.startBlock) {
      const stored=this.store.block(cursor), live=await this.adapter.getBlock(cursor);
      if (!live || !stored || live.hash !== stored.hash) {
        let ancestor=this.startBlock-1;
        for(const b of this.store.blocksDescending()) {
          if (b.number > head.number) continue;
          const other=await this.adapter.getBlock(b.number);
          if(other?.hash === b.hash){ancestor=b.number;break;}
        }
        if(ancestor<this.startBlock-1) this.halt('Cannot locate canonical ancestor');
        this.store.rollback(ancestor);cursor=ancestor;
      }
    }
    const from=cursor==null?this.startBlock:cursor+1;
    const to=Math.min(asNumber(head.number)-this.confirmations,from+this.maxScan-1);
    if(to<from)return;
    let events,income;
    const previous=from>this.startBlock?this.store.block(from-1):null;
    const {blocks}=await scanCanonicalRange({
      from,to,previous,readBlock:number=>this.adapter.getBlock(Number(number)),
      readLogs:async()=>{
        [events,income]=await Promise.all([this.adapter.getLaunchEvents(from,to),this.adapter.getIncomeEvents?.(from,to)??[]]);
        return [...events,...income];
      },
      concurrency:8,
    });
    // Accrual and actual payment are separate canonical projections. A legitimate claim-only
    // swap may have no native cash or PlatformPaid in this transaction.
    this.store.transaction(() => {for(const b of blocks)this.store.putBlock(b);for(const e of events)this.store.putLaunch(e);for(const e of income)this.store.putIncome(e);this.store.set('cursor',to);});
  }
  schedule(state, block, kind='autoBuyAndBurn', customFactory) {
    const c=state.config, last=asNumber(state.lastAutoAt), revision=String(c.revision);
    const key=scheduleKey(kind,customFactory),old=this.store.get(key);
    if(old && old.revision===revision && old.lastAutoAt===last)return old;
    const low=asNumber(c.minInterval),high=asNumber(c.maxInterval);
    if(low<0||high<low||high>4294967295)throw new Error('Invalid chain interval');
    const wait=last===0?0:this.random(low,high+1);
    const target=last===0?asNumber(state.platformCreatedAt)+60:last+wait;
    const next={revision,lastAutoAt:last,wait,target,basisBlock:Number(block.number),basisHash:block.hash};
    this.store.set(key,next);this.store.audit('schedule.created',{...next,kind,customFactory},this.now());return next;
  }
  async choosePlan(block) {
    const last=this.store.get('lastTaskKind');
    const lastFactory=this.store.get('lastCustomFactory')??undefined;
    // Recheck buyback immediately after realization, while those proceeds are spendable.
    // Start with fee housekeeping when there is no prior task in the database.
    const kinds=last?['realizeFees','autoBuyAndBurn','flushPlatform','settle']:['realizeFees','flushPlatform','settle','autoBuyAndBurn'];
    const tasks=kinds.map(kind=>({kind}));
    for(const release of this.adapter.customReleases??[this.adapter.customLaunch].filter(Boolean)) {
      if(block.number<(release.activationBlock??0))continue;
      const customFactory=release===this.adapter.customLaunch?undefined:release.addresses.factory.toLowerCase();
      tasks.push({kind:'customBuyAndBurn',customFactory},{kind:'customProjectFlush',customFactory});
    }
    const offset=tasks.findIndex(task=>task.kind===last&&task.customFactory===lastFactory)+1;
    let flushTried=false;
    // Two flushes may run first to redeem pending assets and pay old/new operators.
    // Then expiry and automatic buyback get a turn even under continuous payee backlog.
    if(last==='flushPlatform'&&(this.store.get('flushStreak')??0)<2) {
      flushTried=true;
      const flush=await this.chooseFlush(block);if(flush)return flush;
    }
    for(let step=0;step<tasks.length;step++) {
      const {kind,customFactory}=tasks[(offset+step)%tasks.length];
      if(kind==='flushPlatform'&&flushTried)continue;
      const plan=kind.startsWith('custom')?await this.chooseCustomPlan(block,kind,customFactory):
        kind==='realizeFees'?await this.chooseRealize(block):kind==='flushPlatform'?await this.chooseFlush(block):
        kind==='settle'?await this.chooseExpiry(block):await this.chooseAuto(block);
      if(plan)return plan;
    }
    return null;
  }
  async chooseCustomPlan(block,kind,customFactory) {
    const key=vaultKey('plan:'+kind,customFactory);
    if(this.store.cooling(key,this.now()))return null;
    try {
      return kind==='customProjectFlush'?await this.chooseCustomProject(block,customFactory):await this.chooseAuto(block,kind,customFactory);
    } catch(error) {
      const message=rpcErrorDetail(error);
      this.store.deferTask(key,message,this.now());
      this.store.audit('custom.planning-failed',{kind,customFactory,message,blockNumber:block.number},this.now());
      return null;
    }
  }
  async chooseRealize(block) {
    if(!this.adapter.previewRealizeFees||this.store.cooling('realize',this.now()))return null;
    const preview=await this.adapter.previewRealizeFees(block.number);
    if(preview.error){this.store.deferTask('realize',preview.error,this.now());return null;}
    if(BigInt(preview.amount)<=0n)return null;
    return {id:keccak256(stringToHex(`realize:${preview.amount}:${block.hash}`)),kind:'realizeFees',expectedAmount:BigInt(preview.amount),basisBlock:block.number,basisHash:block.hash};
  }
  async chooseFlush(block) {
    if(!this.adapter.getPlatformAccounts)return null;
    const hints=this.store.incomeEvents().filter(event=>event.eventName==='PlatformAccrued').map(event=>event.args.wallet);
    const payees=await this.adapter.getPlatformAccounts(block.number,hints);this.store.set('platformPayees',payees);
    const previous=this.store.get('lastFlushWallet'),index=payees.findIndex(payee=>payee.wallet.toLowerCase()===previous),offset=index<0?0:index+1;
    let attempted=0;
    for(let step=0;step<payees.length&&attempted<16;step++) {
      const payee=payees[(offset+step)%payees.length],key=`flush:${payee.wallet.toLowerCase()}`;
      if(BigInt(payee.due)<=0n||this.store.cooling(key,this.now()))continue;
      attempted++;
      const preview=await this.adapter.previewPlatformFlush(payee.wallet,block.number);
      this.store.set('lastFlushWallet',payee.wallet.toLowerCase());
      if(preview.error||BigInt(preview.amount)<=0n){this.store.deferTask(key,preview.error??'No payable amount at preview',this.now());continue;}
      return {id:keccak256(stringToHex(`flush:${payee.wallet.toLowerCase()}:${payee.accrued}:${payee.paid}:${block.hash}`)),kind:'flushPlatform',wallet:payee.wallet,expectedAmount:BigInt(preview.amount),basisBlock:block.number,basisHash:block.hash};
    }
    return null;
  }
  async chooseExpiry(block) {
    for(const launch of this.store.launches()) {
      if(!launch.targetXId || String(launch.targetXId)==='0' || this.store.retryAfter(launch.id,this.now())||this.store.cooling(`settle:${launch.id}`,this.now()))continue;
      const state=await this.adapter.getLaunch(launch.id,block.number);
      if(state && !state.endorsed && !state.expiredSettled && Number(block.timestamp)>=Number(state.createdAt)+604800) {
        return {id:keccak256(stringToHex(`settle:${launch.id}:${block.hash}`)),kind:'settle',launchId:String(launch.id),basisBlock:block.number,basisHash:block.hash};
      }
    }
    return null;
  }
  async chooseCustomProject(block,customFactory) {
    const count=BigInt(await this.adapter.getCustomLaunchCount(block.number,customFactory));
    if(!count)return null;
    const cursorKey=vaultKey('customProjectCursor',customFactory);
    let cursor=BigInt(this.store.get(cursorKey)??0);
    for(let checked=0n;checked<min(12n,count);checked++) {
      cursor=cursor%count+1n;
      this.store.set(cursorKey,cursor);
      if(this.store.cooling(this.taskKey({kind:'customProjectFlush',launchId:cursor,customFactory}),this.now()))continue;
      const {amount,treasury}=await this.adapter.getCustomProject(cursor,block.number,customFactory);
      if(amount===0n)continue;
      return {id:keccak256(stringToHex(`${vaultKey('custom-project',customFactory)}:${cursor}:${block.hash}`)),kind:'customProjectFlush',customFactory,launchId:String(cursor),treasury,expectedAmount:amount,basisBlock:block.number,basisHash:block.hash};
    }
    return null;
  }
  readAuto(kind,number,customFactory) {
    return kind==='customBuyAndBurn'?this.adapter.getCustomAutoState(number,customFactory):this.adapter.getAutoState(number);
  }
  quoteFor(kind,amount,number,customFactory) {
    return kind==='customBuyAndBurn'?this.adapter.quoteCustomAuto(amount,number,customFactory):this.adapter.quoteAuto(amount,number);
  }
  async chooseAuto(block,kind='autoBuyAndBurn',customFactory) {
    const custom=kind==='customBuyAndBurn';
    const state=await this.readAuto(kind,block.number,customFactory);
    this.store.set(custom?vaultKey('customAutoSnapshot',customFactory):'autoSnapshot',state);
    if(!state || !state.platformCreatedAt || state.platformReady===false || !state.config.enabled)return null;
    if((!custom&&this.store.autoRetryAfter(this.now()))||this.store.cooling(this.taskKey({kind,customFactory}),this.now()))return null;
    const c=state.config;
    if(BigInt(c.minAmount)<=0n || BigInt(c.maxAmount)<BigInt(c.minAmount)||Number(c.slippageBps)<0||Number(c.slippageBps)>=10000)throw new Error('Invalid on-chain auto configuration');
    const schedule=this.schedule(state,block,kind,customFactory);
    if(Number(block.timestamp)<Math.max(Number(state.platformCreatedAt)+60,schedule.target))return null;
    const amount=min(BigInt(state.availableBudget),BigInt(c.maxAmount));
    const quote=await this.sizeQuote(amount,state,block,kind,customFactory);
    if(!quote)return null;
    const deadline=Number(block.timestamp)+120;
    const prefix=custom?vaultKey('custom-auto',customFactory):'auto';
    return {id:keccak256(stringToHex(`${prefix}:${c.revision}:${state.lastAutoAt}:${block.hash}`)),kind,customFactory,amount:quote.amount,
      quotedOut:BigInt(quote.amountOut),minOut:BigInt(quote.amountOut)*BigInt(10000-Number(c.slippageBps))/10000n,
      deadline,revision:String(c.revision),impactBps:quote.impactBps,basisBlock:block.number,basisHash:block.hash};
  }
  async sizeQuote(amount,state,block,kind='autoBuyAndBurn',customFactory) {
    const minimum=BigInt(state.config.minAmount), maximumImpact=BigInt(state.config.maxImpactBps);
    if(amount<minimum)return null;
    const valid=q=>q&&BigInt(q.amountOut)>0n&&BigInt(q.impactBps)<=maximumImpact;
    const top=await this.quoteFor(kind,amount,block.number,customFactory);
    if(valid(top))return {...top,amount};
    const bottom=await this.quoteFor(kind,minimum,block.number,customFactory);
    if(!valid(bottom))return null;
    let low=minimum,high=amount-1n,best={...bottom,amount:minimum};
    // The fixed single range has monotonic price impact; round down and re-quote every candidate.
    for(let i=0;i<20&&low<high;i++) {
      const mid=(low+high+1n)/2n,q=await this.quoteFor(kind,mid,block.number,customFactory);
      if(valid(q)){low=mid;best={...q,amount:mid};}else high=mid-1n;
    }
    return best;
  }
  async prepareAndBroadcast(plan,head) {
    head={...head};
    this.store.set('flushStreak',plan.kind==='flushPlatform'?(this.store.get('lastTaskKind')==='flushPlatform'?(this.store.get('flushStreak')??0)+1:1):0);
    this.store.set('lastTaskKind',plan.kind);
    this.store.set('lastCustomFactory',plan.customFactory??null);
    if(plan.kind==='settle') {
      const fresh=await this.adapter.getLaunch(plan.launchId,head.number);
      if(!fresh||fresh.endorsed||fresh.expiredSettled)return {state:'already-settled',launchId:plan.launchId};
    }
    if(isAutoKind(plan.kind)) {
      const fresh=await this.readAuto(plan.kind,head.number,plan.customFactory);
      if(fresh.platformReady===false||!fresh.config.enabled||String(fresh.config.revision)!==plan.revision){this.store.remove(scheduleKey(plan.kind,plan.customFactory));return {state:'configuration-changed'};}
      if(BigInt(fresh.availableBudget)<plan.amount)return {state:'available-budget-changed'};
      // The contract rejects quotes below its live slippage floor, even if the
      // price moved in our favor. Refresh the quote after confirmed scheduling.
      const quote=await this.quoteFor(plan.kind,plan.amount,'latest',plan.customFactory);
      const quotedOut=BigInt(quote?.amountOut??0), minimumOut=quotedOut*BigInt(10000-Number(fresh.config.slippageBps))/10000n;
      if(!quote||minimumOut<=0n||BigInt(quote.impactBps)>BigInt(fresh.config.maxImpactBps))return {state:'quote-changed'};
      plan={...plan,quotedOut,minOut:minimumOut,impactBps:quote.impactBps,deadline:asNumber((await this.adapter.getHead()).timestamp)+300};
    }
    const call=await this.adapter.buildCall(plan);
    try{await this.adapter.simulate(call);}catch(error){
      if(['flushPlatform','settle','realizeFees','customProjectFlush','customBuyAndBurn'].includes(plan.kind)) {
        const nextRetryAt=this.store.deferTask(this.taskKey(plan),errText(error),this.now());
        return {state:'task-deferred',kind:plan.kind,wallet:plan.wallet,launchId:plan.launchId,nextRetryAt,error:errText(error)};
      }
      throw error;
    }
    const cost=await this.adapter.estimateCost(call);
    if(BigInt(await this.adapter.getBalance())<BigInt(cost)+this.minGasBalance)return {state:'gas-low'};
    const [latest,pending]=await Promise.all([this.adapter.getLatestNonce(),this.adapter.getPendingNonce()]);
    if(latest!==pending){if(await this.nonceSnapshotChanged(head,latest,pending))return {state:'chain-changed'};this.halt('Unknown pending nonce; refusing a second transaction',{latest,pending});}
    const expected=this.store.get('expectedNonce');
    if(expected!=null&&latest!==expected){if(await this.nonceSnapshotChanged(head,latest,pending))return {state:'chain-changed'};this.halt('Keeper nonce changed outside the recorded transaction history',{expected,latest});}
    if(expected==null){this.store.set('initialNonce',latest);this.store.set('expectedNonce',latest);}
    this.assertLease();
    const signed=await this.adapter.sign(call,pending);
    this.assertLease();
    if(!signed.raw||!signed.hash||signed.nonce!==pending)throw new Error('Invalid signer response');
    this.store.createSignedJob(plan,signed,this.now());
    return await this.broadcast(this.store.job(plan.id));
  }
  async broadcast(job) {
    try {
      if(isAutoKind(job.kind) && job.broadcast_attempts===0) {
        const state=await this.readAuto(job.kind,'latest',job.plan.customFactory);
        if(state.platformReady===false||!state.config.enabled||String(state.config.revision)!==job.plan.revision) {
          // No broadcast attempt was durably started; these bytes have never left this process.
          this.store.updateJob(job.id,{status:'cancelled',error:'configuration changed before first broadcast'},this.now());
          this.store.remove(scheduleKey(job.kind,job.plan.customFactory));return {state:'configuration-changed'};
        }
      }
      this.assertLease();
      this.store.broadcastAttempt(job.id,this.now());
      const hash=await this.adapter.broadcast(job.raw);
      if(hash.toLowerCase()!==job.tx_hash.toLowerCase())this.halt('Broadcast hash mismatch',{expected:job.tx_hash,actual:hash});
      // A reorg may leave a later known nonce already broadcast. Keep the replayed lower
      // nonce orphaned until confirmed instead of competing with the single-new-send index.
      this.store.updateJob(job.id,{status:job.status==='orphaned'?'orphaned':'broadcast',error:null},this.now());
      return {state:'broadcast',id:job.id,hash};
    } catch(error) {
      if(error instanceof SafetyHalt)throw error;
      // A timeout is ambiguous: preserve signed bytes and nonce and reconcile next cycle.
      const reason=rpcErrorDetail(error);
      this.store.updateJob(job.id,{error:reason},this.now());
      return {state:'broadcast-unknown',id:job.id,hash:job.tx_hash,error:reason};
    }
  }
  async reconcile(job,head,observedReceipt) {
    head={...head};
    const receipt=observedReceipt??await this.adapter.getReceipt(job.tx_hash);
    if(receipt) {
      const canonical=await this.adapter.getBlock(receipt.blockNumber);
      if(!canonical || canonical.hash!==receipt.blockHash)return {state:'receipt-noncanonical',hash:job.tx_hash};
      if(Number(head.number)-Number(receipt.blockNumber)<this.confirmations)return {state:'confirming',hash:job.tx_hash};
      if(receipt.status==='success') {
        const verified=await this.canonicalSnapshot({number:receipt.blockNumber,hash:receipt.blockHash},()=>this.adapter.verifyReceipt(job.plan,receipt));
        if(!verified)this.halt('Receipt lacks matching successful execution evidence',{hash:job.tx_hash});
        this.store.transaction(()=>{
          this.store.updateJob(job.id,{status:'confirmed',receipt_block:Number(receipt.blockNumber),receipt_hash:receipt.blockHash,receipt,error:null},this.now());
          this.store.set('expectedNonce',job.nonce+1);
          if(isAutoKind(job.kind))this.store.remove(scheduleKey(job.kind,job.plan.customFactory));
          this.store.audit('tx.confirmed',{id:job.id,hash:job.tx_hash},this.now());
          this.store.clearCooldown(this.taskKey(job.plan));
        });
        return {state:'confirmed',id:job.id,hash:job.tx_hash};
      }
      this.store.transaction(()=>{
        this.store.updateJob(job.id,{status:'reverted',receipt_block:Number(receipt.blockNumber),receipt_hash:receipt.blockHash,receipt,error:'execution reverted',retry_at:this.now()+30000},this.now());
        this.store.set('expectedNonce',job.nonce+1);
        this.store.deferTask(this.taskKey(job.plan),'execution reverted',this.now());
      });
      return {state:'reverted',id:job.id,hash:job.tx_hash};
    }
    const [latest,pending,known]=await Promise.all([this.adapter.getLatestNonce(),this.adapter.getPendingNonce(),this.adapter.getTransaction(job.tx_hash)]);
    if(latest>job.nonce) {
      // Mining may happen between the first receipt lookup and the nonce queries.
      const raced=await this.adapter.getReceipt(job.tx_hash);
      if(raced)return this.reconcile(job,await this.adapter.getHead(),raced);
      if(known?.hash?.toLowerCase()===job.tx_hash.toLowerCase()&&known.blockNumber!=null) {
        const mined=await this.adapter.getBlock(known.blockNumber);
        if(mined?.hash===known.blockHash)return {state:'receipt-awaiting',hash:job.tx_hash};
      }
      if(await this.nonceSnapshotChanged(head,latest,pending))return {state:'chain-changed',hash:job.tx_hash};
      this.halt('Nonce consumed without the expected receipt; reconcile replacement before continuing',{hash:job.tx_hash,nonce:job.nonce,latest});
    }
    if(latest<job.nonce){if(await this.nonceSnapshotChanged(head,latest,pending))return {state:'chain-changed',hash:job.tx_hash};this.halt('Keeper nonce moved behind the recorded in-flight transaction',{hash:job.tx_hash,nonce:job.nonce,latest});}
    if(pending>job.nonce+1) {
      const queue=this.store.jobs().filter(candidate=>['signed','broadcast','orphaned'].includes(candidate.status)&&candidate.nonce>=latest&&candidate.nonce<pending&&candidate.raw&&candidate.tx_hash);
      if(queue.length!==pending-latest||new Set(queue.map(candidate=>candidate.nonce)).size!==queue.length){if(await this.nonceSnapshotChanged(head,latest,pending))return {state:'chain-changed',hash:job.tx_hash};this.halt('Unexpected nonce queue',{hash:job.tx_hash,nonce:job.nonce,pending});}
      const found=await Promise.all(queue.map(candidate=>candidate.id===job.id?known:this.adapter.getTransaction(candidate.tx_hash)));
      if(found.some((transaction,index)=>!transaction||transaction.hash?.toLowerCase()!==queue[index].tx_hash.toLowerCase())){if(await this.nonceSnapshotChanged(head,latest,pending))return {state:'chain-changed',hash:job.tx_hash};this.halt('Unknown transaction in persisted nonce queue',{hash:job.tx_hash,nonce:job.nonce,pending});}
    }
    if(known)return {state:'pending',hash:job.tx_hash};
    // After the deadline a dropped auto swap can only revert. Stop replaying it
    // once a confirmed block has passed the deadline and neither RPC sees it or
    // any pending use of this nonce. Keep the original bytes and audit trail.
    const deadline=job.plan.deadline;
    if(this.executeLocal&&isAutoKind(job.kind)&&Number.isSafeInteger(deadline)&&
       pending===job.nonce&&Number(head.timestamp)>deadline) {
      const number=asNumber(head.number)-this.confirmations;
      const anchor=number>=0?await this.adapter.getBlock(number):null;
      if(anchor&&Number(anchor.timestamp)>deadline) {
        const clear=await this.canonicalSnapshot(anchor,async()=>{
          const [l,p,tx,receipt]=await Promise.all([
            this.adapter.getLatestNonce(),this.adapter.getPendingNonce(),
            this.adapter.getTransaction(job.tx_hash),this.adapter.getReceipt(job.tx_hash),
          ]);
          return l===job.nonce&&p===job.nonce&&!tx&&!receipt;
        });
        if(!clear)return {state:'chain-changed',hash:job.tx_hash};
        this.assertLease();
        this.store.transaction(()=>{
          this.store.updateJob(job.id,{status:'cancelled',error:'expired without receipt or pending nonce'},this.now());
          this.store.audit('tx.expired-unseen',{id:job.id,hash:job.tx_hash,nonce:job.nonce,deadline,block:anchor.number},this.now());
        });
        return {state:'expired-unsent',id:job.id,hash:job.tx_hash,nonce:job.nonce};
      }
    }
    return this.broadcast(job);
  }
}
