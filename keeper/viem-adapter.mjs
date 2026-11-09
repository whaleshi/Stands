import {createRpcPoolTransport,splitRpcUrls,ELYSIUM_RPC_URLS} from '../shared/rpc-pool.mjs';
import { createPublicClient, createWalletClient, defineChain, http, encodeFunctionData, decodeEventLog, getAddress, keccak256, zeroAddress, multicall3Abi } from 'viem';
import { foundry } from 'viem/chains';
import { parseAbi } from 'viem';
import { factoryAbi, revenueAbi, buybackAbi, accessAbi, tokenAbi, customFactoryAbi, customHookAbi } from './abi.mjs';
import { networkPolicy, assertRpcUrl } from './network.mjs';

const equal=(a,b)=>a?.toLowerCase()===b?.toLowerCase();
const blockArg=n=>n==='latest'||n==null?{}:{blockNumber:BigInt(n)};
const MULTICALL3='0xcA11bde05977b3631167028862bE2a173976CA11';
const customTargetAbi=parseAbi([
  'function platformToken() view returns (address)',
  'function platformCreatedAt() view returns (uint64)',
]);
/** Only fee realization, fixed-payee flush, expiry and automatic buy-and-burn can be signed. */
export class ViemKeeperAdapter {
  constructor({rpcUrl,addresses,customLaunch=null,additionalCustomLaunches=[],account=null,network='local',chainId,rpcUrls,broadcastRpcUrls,minIntervalMs=250,cooldownMs=30000}) {
    this.policy=networkPolicy({network,chainId});
    const urls=splitRpcUrls(rpcUrls?.length?rpcUrls:network==='elysium'?[rpcUrl,...ELYSIUM_RPC_URLS]:[rpcUrl]);
    for(const url of urls)assertRpcUrl(url,network);this.addresses=addresses;this.account=account;this.customLaunch=customLaunch;
    this.customReleases=[customLaunch,...additionalCustomLaunches].filter(Boolean);
    const customAddresses=this.customReleases.flatMap(release=>Object.values(release.addresses).map(address=>address.toLowerCase()));
    if(new Set(customAddresses).size!==customAddresses.length)throw new Error('Custom launch releases reuse a contract address');
    this.chain=network==='local'?foundry:defineChain({id:this.policy.chainId,name:'Elysium',nativeCurrency:{name:'HYPE',symbol:'HYPE',decimals:18},rpcUrls:{default:{http:[rpcUrl]}}});
    const transport=createRpcPoolTransport(urls,{chainId:this.policy.chainId,genesisHash:this.policy.genesisHash,minIntervalMs,cooldownMs,
      onSwitch:event=>console.warn(JSON.stringify({service:'keeper',rpc:event}))});
    this.public=createPublicClient({chain:this.chain,transport});
    const writeUrls=splitRpcUrls(broadcastRpcUrls);
    for(const url of writeUrls)assertRpcUrl(url,network);
    this.broadcastClient=writeUrls.length?createPublicClient({chain:this.chain,transport:createRpcPoolTransport(writeUrls,{chainId:this.policy.chainId,genesisHash:this.policy.genesisHash,minIntervalMs,cooldownMs})}):null;
    this.wallet=account?createWalletClient({chain:this.chain,account,transport}):null;
  }
  async getChainId(){return this.public.getChainId();}
  async assertNetwork(client=this.public){
    if(await client.getChainId()!==this.policy.chainId)throw new Error('RPC chain does not match the configured network');
    if(this.policy.genesisHash){const genesis=await client.getBlock({blockNumber:0n});if(genesis.hash!==this.policy.genesisHash)throw new Error('Elysium genesis does not match the pinned network');}
  }
  customRelease(factory) {
    if(factory===undefined)return this.customLaunch;
    const release=this.customReleases.find(item=>equal(item.addresses.factory,factory));
    if(!release)throw new Error('Unknown custom launch factory');
    return release;
  }
  async assertCustomDeployment() {
    for(const release of this.customReleases)await this.assertCustomRelease(release);
  }
  async assertCustomRelease(custom) {
    for(const role of ['factory','hook','buyback']) {
      const bytecode=await this.public.getBytecode({address:custom.addresses[role]});
      if(!bytecode||!equal(keccak256(bytecode),custom.codeHashes[role]))throw new Error('Custom launch runtime differs from manifest: '+role);
    }
    for(const [functionName,address] of Object.entries({hook:custom.addresses.hook,buyback:custom.addresses.buyback,access:this.addresses.access})) {
      const actual=await this.public.readContract({address:custom.addresses.factory,abi:customFactoryAbi,functionName});
      if(!equal(actual,address))throw new Error('Custom launch factory wiring differs: '+functionName);
    }
    const token=await this.public.readContract({address:custom.addresses.buyback,abi:customTargetAbi,functionName:'platformToken'});
    const configured=await this.public.readContract({address:this.addresses.buyback,abi:buybackAbi,functionName:'platformInfo'});
    if(!equal(token,configured[0])||!equal(token,custom.platformToken))throw new Error('Custom launch buyback targets a different platform token');
  }
  async deploymentFingerprint() {
    const genesis=await this.public.getBlock({blockNumber:0n}),codes={};
    for(const name of ['factory','revenue','buyback','access']) {
      const address=this.addresses[name],code=await this.public.getBytecode({address});
      if(!code||code==='0x')throw new Error(`Deployment contract has no bytecode: ${name}`);
      codes[name]={address:address.toLowerCase(),hash:keccak256(code)};
    }
    return JSON.stringify({chainId:await this.getChainId(),genesis:genesis.hash,codes});
  }
  async getHead(){return this.#block(await this.public.getBlock());}
  async getBlock(number){try{return this.#block(await this.public.getBlock({blockNumber:BigInt(number)}));}catch(e){if(e.name==='BlockNotFoundError')return null;throw e;}}
  #block(b){return {number:Number(b.number),hash:b.hash,parentHash:b.parentHash,timestamp:Number(b.timestamp)};}
  async getLaunchEvents(from,to) {
    const events=factoryAbi.filter(x=>x.type==='event'&&x.name==='LaunchCreated');
    const logs=await this.public.getLogs({address:this.addresses.factory,events,fromBlock:BigInt(from),toBlock:BigInt(to),strict:true});
    return logs.map(l=>({id:String(l.args.launchId),...l.args,blockNumber:Number(l.blockNumber),blockHash:l.blockHash,transactionHash:l.transactionHash,logIndex:l.logIndex}));
  }
  async getIncomeEvents(from,to) {
    const events=revenueAbi.filter(item=>item.type==='event'&&['FeeCredited','ExternalFeeCredited','PlatformAccrued','PlatformPaid','PlatformFlushCompleted'].includes(item.name));
    const logs=await this.public.getLogs({address:this.addresses.revenue,events,fromBlock:BigInt(from),toBlock:BigInt(to),strict:true});
    return logs.map(log=>({id:`${log.transactionHash}:${log.logIndex}`,eventName:log.eventName,args:log.args,blockNumber:Number(log.blockNumber),blockHash:log.blockHash,transactionHash:log.transactionHash,logIndex:log.logIndex}));
  }
  async getLaunch(id,number) {
    const r=await this.public.readContract({address:this.addresses.revenue,abi:revenueAbi,functionName:'launchState',args:[BigInt(id)],...blockArg(number)});
    return {dev:r[0],targetXId:r[1],recipientWallet:r[2],createdAt:Number(r[3]),endorsed:Number(r[4])>0,pendingReward:r[5],expiredSettled:r[6]};
  }
  async getAutoState(number) {
    const read=(name)=>this.public.readContract({address:this.addresses.buyback,abi:buybackAbi,functionName:name,...blockArg(number)});
    const revenueRead=functionName=>this.public.readContract({address:this.addresses.revenue,abi:revenueAbi,functionName,...blockArg(number)});
    const [tuple,reportedAvailable,lastAutoAt,platform,configuredAt,availableBudget,receivable,budget]=await Promise.all([read('getAutoConfig'),read('budget'),read('lastAutoAt'),read('platformInfo'),read('platformConfiguredAt'),revenueRead('availableBuybackBudget'),revenueRead('buybackReceivable'),revenueRead('buybackBudget')]);
    if(reportedAvailable!==availableBudget)throw new Error('Buyback spendable budget differs from Revenue available budget');
    this.platformToken=platform[0];
    return {config:{...tuple[0],revision:tuple[1]},budget,availableBudget,receivable,lastAutoAt:Number(lastAutoAt),platformConfiguredAt:Number(configuredAt),platformReady:configuredAt>0n&&!equal(platform[0],zeroAddress)&&platform[1]>0n,platformCreatedAt:Number(platform[2]),platformToken:platform[0],platformLaunchId:platform[1],poolId:platform[3]};
  }
  async getCustomAutoState(number,customFactory) {
    const release=this.customRelease(customFactory);
    const {buyback,hook}=release.addresses;
    const read=(functionName,abi=buybackAbi)=>this.public.readContract({address:buyback,abi,functionName,...blockArg(number)});
    const [tuple,budget,lastAutoAt,platformCreatedAt,solvent]=await Promise.all([
      read('getAutoConfig'),read('budget'),read('lastAutoAt'),read('platformCreatedAt',customTargetAbi),
      this.public.readContract({address:hook,abi:customHookAbi,functionName:'solvent',...blockArg(number)}),
    ]);
    if(!solvent)throw new Error('Custom launch fees are not backed by PoolManager claims');
    return {config:{...tuple[0],revision:tuple[1]},budget,availableBudget:budget,lastAutoAt,platformCreatedAt,
      platformReady:platformCreatedAt>0n,platformToken:release.platformToken};
  }
  getCustomLaunchCount(number,customFactory) {
    return this.public.readContract({address:this.customRelease(customFactory).addresses.factory,abi:customFactoryAbi,functionName:'launchCount',...blockArg(number)});
  }
  async getCustomProject(id,number,customFactory) {
    const {factory,hook}=this.customRelease(customFactory).addresses;
    const args=[id], at=blockArg(number);
    const amount=await this.public.readContract({address:hook,abi:customHookAbi,functionName:'projectDue',args,...at});
    if(amount===0n)return {amount};
    const {treasury}=await this.public.readContract({address:factory,abi:customFactoryAbi,functionName:'getLaunch',args,...at});
    if(equal(treasury,zeroAddress))throw new Error('Custom launch has fees without a treasury');
    return {amount,treasury};
  }
  async getPlatformAccount(wallet,number) {
    const read=functionName=>this.public.readContract({address:this.addresses.revenue,abi:revenueAbi,functionName,args:[wallet],...blockArg(number)});
    const [due,accrued,paid]=await Promise.all([read('platformDue'),read('platformAccrued'),read('platformPaid')]);return {wallet,due,accrued,paid};
  }
  async getPlatformWallets(number,hints=[]) {
    const count=await this.public.readContract({address:this.addresses.revenue,abi:revenueAbi,functionName:'platformPayeeCount',...blockArg(number)});
    if(count>100000n)throw new Error('Platform payee enumeration exceeds the local service bound');
    const wallets=new Map(hints.map(wallet=>[wallet.toLowerCase(),wallet]));
    // Bounded RPC concurrency; canonical accrual hints also retain former receiving wallets.
    for(let start=0;start<Number(count);start+=32) {
      const batch=await Promise.all(Array.from({length:Math.min(32,Number(count)-start)},(_,offset)=>this.public.readContract({address:this.addresses.revenue,abi:revenueAbi,functionName:'platformPayeeAt',args:[BigInt(start+offset)],...blockArg(number)})));
      for(const wallet of batch)wallets.set(wallet.toLowerCase(),wallet);
    }
    return [...wallets.values()];
  }
  async getPlatformAccounts(number,hints=[]) {
    const accounts=[];for(const wallet of await this.getPlatformWallets(number,hints))accounts.push(await this.getPlatformAccount(wallet,number));return accounts;
  }
  async previewPlatformFlush(wallet,number) {
    try{return {amount:await this.public.readContract({address:this.addresses.revenue,abi:revenueAbi,functionName:'flushPlatform',args:[wallet],...blockArg(number)})};}
    catch(error){if(error.name==='ContractFunctionRevertedError'||error.walk?.(cause=>cause.name==='ContractFunctionRevertedError'))return {amount:0n,error:error.shortMessage??'Platform flush rejected'};throw error;}
  }
  async previewRealizeFees(number) {
    const read=functionName=>this.public.readContract({address:this.addresses.revenue,abi:revenueAbi,functionName,...blockArg(number)});
    const amount=await read('unrealizedFees');if(amount===0n)return {amount};
    try{await read('realize');return {amount};}
    catch(error){if(error.name==='ContractFunctionRevertedError'||error.walk?.(cause=>cause.name==='ContractFunctionRevertedError'))return {amount:0n,error:error.shortMessage??'Fee realization unavailable'};throw error;}
  }
  async getAccountingStatus(number) {
    const read=(name,args)=>this.public.readContract({address:this.addresses.revenue,abi:revenueAbi,functionName:name,...(args?{args}:{}),...blockArg(number)});
    const [manager,count,wallets]=await Promise.all([read('manager'),this.#buybackSourceCount(read),this.getPlatformWallets(number)]);
    const fields=['accountedLiabilities','pendingPlatform','solvent','buybackBudget','totalBuybackReleased','userLiability','pendingRewardLiability','totalPlatformPaid','unrealizedFees','totalPlatformAccrued','availableBuybackBudget','buybackReceivable'];
    const call=(functionName,args=[])=>({address:this.addresses.revenue,abi:revenueAbi,functionName,args});
    // One EVM invocation: never compare an older global total with a newer
    // wallet mapping or balance, even if an RPC mishandles historical tags.
    const values=await this.public.multicall({multicallAddress:MULTICALL3,allowFailure:false,batchSize:0,...blockArg(number),contracts:[
      ...fields.map(name=>call(name)),
      {address:MULTICALL3,abi:multicall3Abi,functionName:'getEthBalance',args:[this.addresses.revenue]},
      {address:manager,abi:[{type:'function',name:'balanceOf',stateMutability:'view',inputs:[{type:'address'},{type:'uint256'}],outputs:[{type:'uint256'}]}],functionName:'balanceOf',args:[this.addresses.revenue,0n]},
      call('manager'),call('platformPayeeCount'),
      ...Array.from({length:count},(_,index)=>call('buybackSources',[BigInt(index)])),
      ...wallets.flatMap(wallet=>['platformDue','platformAccrued','platformPaid'].map(name=>call(name,[wallet]))),
    ]});
    const [liabilities,pendingPlatform,solvent,budget,released,userLiability,pendingRewardLiability,totalPlatformPaid,unrealizedFees,totalPlatformAccrued,availableBudget,receivable,native,actualClaims,actualManager,actualCount]=values;
    if(!equal(actualManager,manager)||actualCount!==BigInt(wallets.length))throw Error('Revenue payee registry changed during accounting snapshot; retry');
    const sources=values.slice(16,16+count);
    const payees=wallets.map((wallet,index)=>({wallet,due:values[16+count+index*3],accrued:values[17+count+index*3],paid:values[18+count+index*3]}));
    const sourceTotal=sources.reduce((sum,amount)=>sum+amount,0n);
    const reserved=userLiability+pendingRewardLiability+pendingPlatform,freeNative=native>reserved?native-reserved:0n,expectedAvailable=freeNative<budget?freeNative:budget;
    const totals=payees.reduce((sum,payee)=>({due:sum.due+payee.due,accrued:sum.accrued+payee.accrued,paid:sum.paid+payee.paid}),{due:0n,accrued:0n,paid:0n});
    return {assets:native+unrealizedFees,nativeAssets:native,trackedClaims:unrealizedFees,actualClaims,liabilities,pendingPlatform,solvent,budget,availableBudget,receivable,released,sources,sourceTotal,userLiability,pendingRewardLiability,totalPlatformPaid,totalPlatformAccrued,unrealizedFees,payees,
      claimsBacked:actualClaims>=unrealizedFees,expectedAvailable,availableMatches:availableBudget===expectedAvailable&&availableBudget<=budget&&availableBudget+receivable===budget,
      platformMatches:totalPlatformAccrued>=totalPlatformPaid&&totalPlatformAccrued-totalPlatformPaid===pendingPlatform&&totals.due===pendingPlatform&&totals.accrued===totalPlatformAccrued&&totals.paid===totalPlatformPaid&&payees.every(payee=>payee.accrued>=payee.paid&&payee.accrued-payee.paid===payee.due),
      budgetMatches:sourceTotal>=released&&sourceTotal-released===budget,liabilitiesMatch:userLiability+pendingRewardLiability+budget+pendingPlatform===liabilities};
  }
  async #buybackSourceCount(read) {
    let count;
    try {
      count = await read('BUYBACK_SOURCE_COUNT');
    } catch (error) {
      // V1/V2 Revenue has no count selector. Transport failures still fail the cycle.
      const missingSelector = cause => cause.name === 'ContractFunctionZeroDataError'
        || (cause.name === 'ContractFunctionRevertedError' && cause.raw === '0x');
      if (!missingSelector(error) && !missingSelector(error.walk?.(missingSelector) ?? {})) throw error;
      count = 4n;
    }
    if (count !== 4n && count !== 5n) throw new Error('Unsupported Revenue buyback source count');
    return Number(count);
  }
  quoteCustomAuto(amount,number,customFactory) {
    return this.quoteAuto(amount,number,this.customRelease(customFactory).addresses.buyback);
  }
  async quoteAuto(amount,number,address=this.addresses.buyback) {
    try {
      const q=await this.public.readContract({address,abi:buybackAbi,functionName:'quote',args:[amount],...blockArg(number)});
      return {amountOut:q[0],spotOut:q[1],impactBps:q[2]};
    } catch(error) {
      // A candidate crossing the fixed LP boundary is unusable, but a smaller amount may fit.
      // Transport and RPC failures still abort the cycle instead of being mistaken for a quote.
      if(error.name==='ContractFunctionRevertedError'||error.walk?.(cause=>cause.name==='ContractFunctionRevertedError'))return null;
      throw error;
    }
  }
  async buildCall(plan) {
    if(plan.kind==='settle')return {to:this.addresses.revenue,data:encodeFunctionData({abi:revenueAbi,functionName:'settleExpired',args:[BigInt(plan.launchId)]}),value:0n,kind:plan.kind};
    if(plan.kind==='flushPlatform')return {to:this.addresses.revenue,data:encodeFunctionData({abi:revenueAbi,functionName:'flushPlatform',args:[getAddress(plan.wallet)]}),value:0n,kind:plan.kind};
    if(plan.kind==='realizeFees')return {to:this.addresses.revenue,data:encodeFunctionData({abi:revenueAbi,functionName:'realize'}),value:0n,kind:plan.kind};
    if(plan.kind==='customProjectFlush') {
      const hook=this.customRelease(plan.customFactory)?.addresses.hook;
      if(hook)return {to:hook,data:encodeFunctionData({abi:customHookAbi,functionName:'collectProjectFees',args:[BigInt(plan.launchId)]}),value:0n,kind:plan.kind,customFactory:plan.customFactory};
    }
    const autoTarget=this.autoTarget(plan.kind,plan.customFactory);
    if(autoTarget)return {to:autoTarget,data:encodeFunctionData({abi:buybackAbi,functionName:'executeAuto',args:[plan.id,plan.amount,plan.quotedOut,BigInt(plan.revision),BigInt(plan.deadline)]}),value:0n,kind:plan.kind,customFactory:plan.customFactory};
    throw new Error('Unsupported keeper operation');
  }
  autoTarget(kind,customFactory) {
    if(kind==='autoBuyAndBurn')return this.addresses.buyback;
    if(kind==='customBuyAndBurn')return this.customRelease(customFactory)?.addresses.buyback;
  }
  async #validateCall(call) {
    if(!this.account||!this.wallet)throw new Error('Keeper keystore is required for execution');
    await this.assertNetwork();
    const autoTarget=this.autoTarget(call.kind,call.customFactory), customProject=call.kind==='customProjectFlush';
    const target=['settle','flushPlatform','realizeFees'].includes(call.kind)?this.addresses.revenue:customProject?this.customRelease(call.customFactory)?.addresses.hook:autoTarget;
    if(!target||!equal(call.to,target)||call.value!==0n)throw new Error('Keeper cannot execute this target or value');
    const functionName=call.kind==='settle'?'settleExpired':call.kind==='flushPlatform'?'flushPlatform':call.kind==='realizeFees'?'realize':customProject?'collectProjectFees':'executeAuto';
    const abi=autoTarget?buybackAbi:customProject?customHookAbi:revenueAbi;
    const selector=encodeFunctionData({abi,functionName,args:call.kind==='settle'||customProject?[0n]:call.kind==='flushPlatform'?[zeroAddress]:call.kind==='realizeFees'?[]:[`0x${'00'.repeat(32)}`,0n,0n,0n,0n]}).slice(0,10);
    if(call.data.slice(0,10)!==selector)throw new Error('Keeper cannot sign an arbitrary method');
    const keeper=await this.public.readContract({address:this.addresses.access,abi:accessAbi,functionName:'keeper'});
    if(!equal(keeper,this.account.address))throw new Error('Signer is not the current on-chain keeper');
  }
  async simulate(call){await this.#validateCall(call);return this.public.call({account:this.account,to:call.to,data:call.data,value:0n});}
  async estimateCost(call){await this.#validateCall(call);const [gas,fees]=await Promise.all([this.public.estimateGas({account:this.account,to:call.to,data:call.data,value:0n}),this.public.estimateFeesPerGas()]);const price=fees.maxFeePerGas??fees.gasPrice;return gas*price*12n/10n;}
  async getBalance(){if(!this.account)throw new Error('No keeper account');return this.public.getBalance({address:this.account.address});}
  async getLatestNonce(){return this.public.getTransactionCount({address:this.account.address,blockTag:'latest'});}
  async getPendingNonce(){
    const request={address:this.account.address,blockTag:'pending'};
    const values=await Promise.all([this.public,...(this.broadcastClient?[this.broadcastClient]:[])].map(client=>client.getTransactionCount(request)));
    return Math.max(...values);
  }
  async sign(call,nonce) {
    await this.#validateCall(call);
    if(this.broadcastClient)await this.assertNetwork(this.broadcastClient);
    const request=await this.wallet.prepareTransactionRequest({account:this.account,chain:this.chain,to:getAddress(call.to),data:call.data,value:0n,nonce});
    const raw=await this.wallet.signTransaction(request);
    return {nonce,raw,hash:keccak256(raw)};
  }
  async broadcast(raw){const client=this.broadcastClient??this.public;await this.assertNetwork(client);return client.sendRawTransaction({serializedTransaction:raw});}
  async getReceipt(hash){try{return await this.public.getTransactionReceipt({hash});}catch(e){if(e.name==='TransactionReceiptNotFoundError')return null;throw e;}}
  async getTransaction(hash){
    for(const client of [this.public,...(this.broadcastClient?[this.broadcastClient]:[])]){
      try{return await client.getTransaction({hash});}catch(e){if(e.name!=='TransactionNotFoundError')throw e;}
    }
    return null;
  }
  async verifyReceipt(plan,receipt) {
    if(plan.kind==='customProjectFlush') {
      const hook=this.customRelease(plan.customFactory)?.addresses.hook;
      const events=receipt.logs.flatMap(log=>{
        if(!equal(log.address,hook))return [];
        try{return [decodeEventLog({abi:customHookAbi,data:log.data,topics:log.topics,strict:true})];}catch{return [];}
      });
      return events.filter(e=>e.eventName==='ProjectPaid'&&e.args.launchId===BigInt(plan.launchId)&&equal(e.args.treasury,plan.treasury)).length===1;
    }
    if(plan.kind==='realizeFees') {
      const events=receipt.logs.flatMap(log=>{if(!equal(log.address,this.addresses.revenue))return [];try{return [decodeEventLog({abi:revenueAbi,data:log.data,topics:log.topics,strict:true})];}catch{return [];}});
      const complete=events.filter(event=>event.eventName==='FeesRealizationCompleted');
      const actual=events.filter(event=>event.eventName==='FeesRealized').reduce((sum,event)=>sum+event.args.amount,0n);
      return complete.length===1&&complete[0].args.amount===actual;
    }
    if(plan.kind==='flushPlatform') {
      const events=receipt.logs.flatMap(log=>{if(!equal(log.address,this.addresses.revenue))return [];try{return [decodeEventLog({abi:revenueAbi,data:log.data,topics:log.topics,strict:true})];}catch{return [];}});
      const complete=events.filter(event=>event.eventName==='PlatformFlushCompleted'&&equal(event.args.wallet,plan.wallet));
      if(complete.length!==1||complete[0].args.cumulativePaid<complete[0].args.amount)return false;
      const actualPaid=events.filter(event=>event.eventName==='PlatformPaid'&&equal(event.args.wallet,plan.wallet)).reduce((sum,event)=>sum+event.args.amount,0n);
      return actualPaid===complete[0].args.amount;
    }
    if(plan.kind==='settle') {
      const emitted=receipt.logs.some(log=>{
        if(!equal(log.address,this.addresses.revenue))return false;
        try{const d=decodeEventLog({abi:revenueAbi,data:log.data,topics:log.topics,strict:true});return d.eventName==='ExpiredSettled'&&d.args.launchId===BigInt(plan.launchId);}catch{return false;}
      });
      if(emitted)return true;
      // Another permissionless settler or the recipient may finish first. The receipt's
      // canonical block state must prove that this exact launch no longer needs expiry.
      if(receipt.blockNumber==null)return false;
      const state=await this.getLaunch(plan.launchId,Number(receipt.blockNumber));
      return Boolean(state&&(state.expiredSettled||state.endorsed));
    }
    const target=this.autoTarget(plan.kind,plan.customFactory);
    if(!target)return false;
    const token=plan.kind==='customBuyAndBurn'?this.customRelease(plan.customFactory).platformToken:(await this.getAutoState(Number(receipt.blockNumber))).platformToken;
    const events=receipt.logs.flatMap(log=>{
      if(!equal(log.address,target))return [];
      try{const d=decodeEventLog({abi:buybackAbi,data:log.data,topics:log.topics,strict:true});return d.eventName==='BuybackBurned'?[d.args]:[];}catch{return [];}
    });
    const event=events.find(e=>e.task===plan.id&&e.automatic&&e.hypeSpent===plan.amount&&e.configRevision===BigInt(plan.revision)&&e.tokensBurned>0n);
    if(!event)return false;
    const burned=receipt.logs.reduce((total,log)=>{
      if(!equal(log.address,token))return total;
      try{const d=decodeEventLog({abi:tokenAbi,data:log.data,topics:log.topics,strict:true});return d.eventName==='Transfer'&&equal(d.args.from,target)&&equal(d.args.to,zeroAddress)?total+d.args.value:total;}catch{return total;}
    },0n);
    return burned===event.tokensBurned;
  }
}
