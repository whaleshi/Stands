import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,writeFileSync,chmodSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCipheriv,pbkdf2Sync } from 'node:crypto';
import { keccak256,encodeEventTopics,encodeAbiParameters,parseAbiParameters,zeroAddress,createPublicClient,custom,encodeFunctionResult,decodeFunctionData,encodeFunctionData } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { loadKeeperAccount } from '../keystore.mjs';
import { assertLocalRpc,loadConfig } from '../config.mjs';
import { ViemKeeperAdapter } from '../viem-adapter.mjs';
import { buybackAbi,factoryAbi,revenueAbi,tokenAbi } from '../abi.mjs';

const addr=n=>`0x${String(n).padStart(40,'0')}`;
const addresses={factory:addr(1),revenue:addr(2),buyback:addr(3),access:addr(4)};
const task=`0x${'11'.repeat(32)}`;
test('RPC guard accepts only loopback endpoints',()=>{
 for(const u of ['http://127.0.0.1:8545','http://localhost:8545','http://[::1]:8545'])assert.doesNotThrow(()=>assertLocalRpc(u));
 for(const u of ['https://rpc.thekleos.xyz/rpc','https://127.0.0.1.evil.test','http://user:secret@localhost:8545','file:///tmp/socket'])assert.throws(()=>assertLocalRpc(u));
});
test('V3 keystore loads locally and rejects wrong password, wrong address and broad permissions',t=>{
 const dir=mkdtempSync(join(tmpdir(),'stands-keystore-test-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const key=Buffer.from('01'.padStart(64,'0'),'hex'),salt=Buffer.alloc(32,2),iv=Buffer.alloc(16,3),password='local-test-only';
 const derived=pbkdf2Sync(password,salt,1000,32,'sha256'),cipher=createCipheriv('aes-128-ctr',derived.subarray(0,16),iv),ciphertext=Buffer.concat([cipher.update(key),cipher.final()]);
 const account=privateKeyToAccount(`0x${key.toString('hex')}`);
 const data={version:3,address:account.address.slice(2),crypto:{cipher:'aes-128-ctr',ciphertext:ciphertext.toString('hex'),cipherparams:{iv:iv.toString('hex')},kdf:'pbkdf2',kdfparams:{dklen:32,salt:salt.toString('hex'),c:1000,prf:'hmac-sha256'},mac:keccak256(Buffer.concat([derived.subarray(16),ciphertext])).slice(2)}};
 const k=join(dir,'key.json'),p=join(dir,'password');writeFileSync(k,JSON.stringify(data),{mode:0o600});writeFileSync(p,password+'\n',{mode:0o600});
 assert.equal(loadKeeperAccount(k,p).address,account.address);writeFileSync(p,'incorrect',{mode:0o600});assert.throws(()=>loadKeeperAccount(k,p),/authentication/);
 writeFileSync(p,password,{mode:0o600});data.address=addr(9);writeFileSync(k,JSON.stringify(data));assert.throws(()=>loadKeeperAccount(k,p),/address/);
 chmodSync(p,0o644);assert.throws(()=>loadKeeperAccount(k,p),/0600/);
});
test('configuration cannot override execution to a public chain',t=>{
 const dir=mkdtempSync(join(tmpdir(),'stands-config-test-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const file=join(dir,'config.json');
 writeFileSync(file,JSON.stringify({chainId:99901,rpcUrl:'http://127.0.0.1:8545',addresses}));assert.throws(()=>loadConfig(file),/31337/);
 writeFileSync(file,JSON.stringify({chainId:31337,rpcUrl:'https://rpc.example.test',addresses}));assert.throws(()=>loadConfig(file),/loopback/);
 writeFileSync(file,JSON.stringify({chainId:31337,rpcUrl:'http://127.0.0.1:8545',addresses}));assert.equal(loadConfig(file).confirmations,2);
});
test('deployment activation defaults to core binding without skipping earlier index history',t=>{
 const dir=mkdtempSync(join(tmpdir(),'stands-activation-test-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'config.json'),manifest=join(dir,'deployment.json');
 writeFileSync(manifest,JSON.stringify({deploymentBlock:100,transactions:[{name:'buyback',blockNumber:300},{name:'bindCore',blockNumber:310}],addresses}));
 const base={rpcUrl:'http://127.0.0.1:8545',deploymentFile:'deployment.json'};
 writeFileSync(file,JSON.stringify(base));assert.equal(loadConfig(file).startBlock,100);assert.equal(loadConfig(file).activationBlock,310);
 writeFileSync(file,JSON.stringify({...base,activationBlock:320}));assert.equal(loadConfig(file).activationBlock,320);
 writeFileSync(file,JSON.stringify({...base,startBlock:400}));assert.equal(loadConfig(file).activationBlock,400);
 writeFileSync(file,JSON.stringify({...base,activationBlock:-1}));assert.throws(()=>loadConfig(file),/timing/);
 writeFileSync(file,JSON.stringify({rpcUrl:base.rpcUrl,addresses,startBlock:2}));assert.equal(loadConfig(file).activationBlock,2);
});
function event(abi,eventName,address,args,data) {return {address,topics:encodeEventTopics({abi,eventName,args}),data};}
test('launch indexing decodes both deployed and metadata-bearing Factory events',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses});
 const events=factoryAbi.filter(item=>item.type==='event'&&item.name==='LaunchCreated');
 const metadataURI='ipfs://bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yei';
 const logs=events.map((abi,i)=>{
  const indexed={launchId:BigInt(i+1),token:addr(10+i),dev:addr(9)};
  const fields=abi.inputs.filter(field=>!field.indexed);
  const values=[addr(5),task,123n,1,100,200,1000n,...(i?[metadataURI]:[])];
  return {...event([abi],'LaunchCreated',addresses.factory,indexed,encodeAbiParameters(fields,values)),
   blockNumber:'0x1',blockHash:task,transactionHash:task,logIndex:i?'0x1':'0x0',removed:false};
 });
 adapter.public=createPublicClient({transport:custom({request:async({method,params})=>{
  assert.equal(method,'eth_getLogs');
  assert.deepEqual(params[0].topics[0],logs.map(log=>log.topics[0]));
  return logs;
 }})});
 const launches=await adapter.getLaunchEvents(1,1);
 assert.deepEqual(launches.map(launch=>[launch.id,launch.metadataURI]),[['1',undefined],['2',metadataURI]]);
});
test('buy-and-burn receipt requires exact executor event and actual platform burn transfer',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses});const platform=addr(8);
 adapter.getAutoState=async()=>({platformToken:platform});const plan={kind:'autoBuyAndBurn',id:task,amount:500n,revision:'2'};
 const exec=event(buybackAbi,'BuybackBurned',addresses.buyback,{task},encodeAbiParameters(parseAbiParameters('bool,uint256,uint256,uint64'),[true,500n,1000n,2n]));
 const burn=event(tokenAbi,'Transfer',platform,{from:addresses.buyback,to:zeroAddress},encodeAbiParameters(parseAbiParameters('uint256'),[1000n]));
 assert.equal(await adapter.verifyReceipt(plan,{blockNumber:4n,logs:[exec,burn]}),true);
 assert.equal(await adapter.verifyReceipt(plan,{blockNumber:4n,logs:[exec]}),false);
 assert.equal(await adapter.verifyReceipt(plan,{blockNumber:4n,logs:[{...exec,address:addr(9)},burn]}),false);
 const wrongBurn={...burn,data:encodeAbiParameters(parseAbiParameters('uint256'),[999n])};assert.equal(await adapter.verifyReceipt(plan,{blockNumber:4n,logs:[exec,wrongBurn]}),false);
});
test('expiry receipt requires the expected launch and revenue emitter',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses});const plan={kind:'settle',launchId:'9'};
 adapter.getLaunch=async()=>({expiredSettled:false,endorsed:false});
 const log=event(revenueAbi,'ExpiredSettled',addresses.revenue,{launchId:9n},encodeAbiParameters(parseAbiParameters('uint256'),[0n]));
 assert.equal(await adapter.verifyReceipt(plan,{blockNumber:4n,logs:[log]}),true);assert.equal(await adapter.verifyReceipt({...plan,launchId:'10'},{blockNumber:4n,logs:[log]}),false);
 assert.equal(await adapter.verifyReceipt(plan,{blockNumber:4n,logs:[{...log,address:addr(9)}]}),false);
});
test('eventless expiry receipt proves concurrent settlement or endorsement at its exact block',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses}),plan={kind:'settle',launchId:'9'},reads=[];
 for(const state of [{expiredSettled:true,endorsed:false},{expiredSettled:false,endorsed:true}]) {
  adapter.getLaunch=async(id,block)=>{reads.push([id,block]);return state;};
  assert.equal(await adapter.verifyReceipt(plan,{blockNumber:7n,logs:[]}),true);
 }
 assert.deepEqual(reads,[['9',7],['9',7]]);
});
test('eventless expiry cannot invent completion for an unsettled unendorsed launch',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses});adapter.getLaunch=async()=>({expiredSettled:false,endorsed:false});
 assert.equal(await adapter.verifyReceipt({kind:'settle',launchId:'9'},{blockNumber:7n,logs:[]}),false);
});
test('expiry fallback RPC failures retry instead of being treated as successful completion',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses});adapter.getLaunch=async()=>{throw Error('RPC offline');};
 await assert.rejects(adapter.verifyReceipt({kind:'settle',launchId:'9'},{blockNumber:7n,logs:[]}),/RPC offline/);
});
test('quote sizing treats a contract boundary revert as unusable and preserves RPC errors',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses});
 adapter.public={readContract:async()=>{const e=Error('range exhausted');e.name='ContractFunctionRevertedError';throw e;}};
 assert.equal(await adapter.quoteAuto(1n,4),null);
 adapter.public={readContract:async()=>{throw Error('RPC offline');}};
 await assert.rejects(adapter.quoteAuto(1n,4),/RPC offline/);
});
test('non-view quote is read through eth_call without signing or sending',async()=>{
 const calls=[],adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses});
 assert.equal(buybackAbi.find(item=>item.type==='function'&&item.name==='quote').stateMutability,'nonpayable');
 adapter.public=createPublicClient({transport:custom({request:async request=>{
  calls.push(request);assert.equal(request.method,'eth_call');
  return encodeFunctionResult({abi:buybackAbi,functionName:'quote',result:[1000n,1010n,100n]});
 }})});
 assert.deepEqual(await adapter.quoteAuto(500n,4),{amountOut:1000n,spotOut:1010n,impactBps:100n});
 assert.equal(calls.length,1);assert.equal(calls[0].params[0].to.toLowerCase(),addresses.buyback);assert.equal(calls[0].params[1],'0x4');
});
test('flush receipt requires its fixed wallet completion and actual payment, including concurrent zero',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses}),wallet=addr(8),plan={kind:'flushPlatform',wallet,expectedAmount:10n};
 const complete=(amount,recipient=wallet)=>event(revenueAbi,'PlatformFlushCompleted',addresses.revenue,{wallet:recipient},encodeAbiParameters(parseAbiParameters('uint256,uint256'),[amount,20n]));
 const paid=event(revenueAbi,'PlatformPaid',addresses.revenue,{wallet},encodeAbiParameters(parseAbiParameters('uint256'),[10n]));
 assert.equal(await adapter.verifyReceipt(plan,{logs:[complete(10n),paid]}),true);
 assert.equal(await adapter.verifyReceipt(plan,{logs:[complete(0n)]}),true);
 assert.equal(await adapter.verifyReceipt(plan,{logs:[complete(10n)]}),false);
 assert.equal(await adapter.verifyReceipt(plan,{logs:[complete(0n),paid]}),false);
 assert.equal(await adapter.verifyReceipt(plan,{logs:[complete(10n,addr(9)),paid]}),false);
 assert.equal(await adapter.verifyReceipt(plan,{logs:[{...complete(0n),address:addr(9)}]}),false);
});
test('flush call encodes only historical wallet and signer cannot substitute another method or value',async()=>{
 const account=privateKeyToAccount(`0x${'01'.padStart(64,'0')}`),adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses,account});
 adapter.public={getChainId:async()=>31337,readContract:async()=>account.address,call:async()=>({data:'0x'})};
 const call=await adapter.buildCall({kind:'flushPlatform',wallet:addr(8)});assert.equal(call.to,addresses.revenue);assert.deepEqual(decodeFunctionData({abi:revenueAbi,data:call.data}),{functionName:'flushPlatform',args:[addr(8)]});
 await adapter.simulate(call);
 await assert.rejects(adapter.simulate({...call,to:addr(9)}),/target/);
 await assert.rejects(adapter.simulate({...call,value:1n}),/value/);
 await assert.rejects(adapter.simulate({...call,data:encodeFunctionData({abi:revenueAbi,functionName:'settleExpired',args:[1n]})}),/arbitrary method/);
});
test('accounting counts tracked claims and deferred payees without treating claims as available budget',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses}),wallet=addr(8);
 let claims=100n;
 const values={manager:addr(9),accountedLiabilities:100n,pendingPlatform:30n,solvent:true,buybackBudget:60n,totalBuybackReleased:0n,userLiability:10n,pendingRewardLiability:0n,totalPlatformPaid:0n,unrealizedFees:100n,totalPlatformAccrued:30n,availableBuybackBudget:0n,buybackReceivable:60n,platformPayeeCount:1n,platformPayeeAt:wallet,platformDue:30n,platformAccrued:30n,platformPaid:0n};
 adapter.public={getBalance:async()=>0n,readContract:async query=>query.functionName==='balanceOf'?claims:query.functionName==='BUYBACK_SOURCE_COUNT'?5n:query.functionName==='buybackSources'?(query.args[0]===0n?50n:query.args[0]===4n?10n:0n):values[query.functionName]};
 adapter.public.multicall=async({contracts,batchSize,allowFailure,blockNumber})=>{
  assert.equal(batchSize,0);assert.equal(allowFailure,false);assert.equal(blockNumber,5n);
  return Promise.all(contracts.map(query=>query.functionName==='getEthBalance'?0n:adapter.public.readContract(query)));
 };
 const a=await adapter.getAccountingStatus(5);assert.equal(a.assets,100n);assert.equal(a.nativeAssets,0n);assert.equal(a.actualClaims,100n);assert.equal(a.availableBudget,0n);assert.equal(a.receivable,60n);assert.equal(a.platformMatches,true);assert.equal(a.claimsBacked,true);assert.equal(a.budgetMatches,true);
 assert.deepEqual(a.sources,[50n,0n,0n,0n,10n]);
 claims=99n;assert.equal((await adapter.getAccountingStatus(5)).claimsBacked,false);
 claims=100n;values.availableBuybackBudget=1n;values.buybackReceivable=59n;assert.equal((await adapter.getAccountingStatus(5)).availableMatches,false,'claims cannot be reported as available native even if available+receivable matches');
});
test('legacy Revenue falls back to four sources only when the source count selector is absent',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses}),indices=[];
 let error=Object.assign(new Error('execution reverted'),{name:'ContractFunctionRevertedError',raw:'0x'});
 adapter.getPlatformWallets=async()=>[];
 adapter.public={getBalance:async()=>0n,readContract:async ({functionName,args})=>{
   if(functionName==='BUYBACK_SOURCE_COUNT')throw error;
   if(functionName==='buybackSources')indices.push(args[0]);
   if(functionName==='manager')return addr(9);
   return 0n;
 }};
 adapter.public.multicall=async({contracts})=>Promise.all(contracts.map(query=>adapter.public.readContract(query)));
 assert.deepEqual((await adapter.getAccountingStatus(5)).sources,[0n,0n,0n,0n]);
 assert.deepEqual(indices,[0n,1n,2n,3n]);
 error=new Error('RPC unavailable');
 await assert.rejects(adapter.getAccountingStatus(5),/RPC unavailable/);
});
test('global liabilities, wallet accruals and both asset balances come from one EVM snapshot',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses}),wallet=addr(8);
 const metadata={manager:addr(9),BUYBACK_SOURCE_COUNT:5n,platformPayeeCount:1n,platformPayeeAt:wallet};
 const snapshot={accountedLiabilities:110n,pendingPlatform:40n,solvent:true,buybackBudget:60n,totalBuybackReleased:0n,userLiability:10n,pendingRewardLiability:0n,totalPlatformPaid:0n,unrealizedFees:110n,totalPlatformAccrued:40n,availableBuybackBudget:0n,buybackReceivable:60n,platformDue:40n,platformAccrued:40n,platformPaid:0n,getEthBalance:0n,balanceOf:110n,...metadata};
 let batches=0;
 adapter.public={readContract:async({functionName})=>{assert.ok(functionName in metadata,'Financial field must not be read outside atomic call: '+functionName);return metadata[functionName];},
  multicall:async({contracts,batchSize,allowFailure,blockNumber})=>{
   batches++;assert.equal(batchSize,0);assert.equal(allowFailure,false);assert.equal(blockNumber,20n);
   return contracts.map(query=>query.functionName==='buybackSources'?(query.args[0]===0n?60n:0n):snapshot[query.functionName]);
  }};
 const state=await adapter.getAccountingStatus(20);
 assert.equal(batches,1);assert.equal(state.assets,110n);assert.equal(state.platformMatches,true);assert.equal(state.claimsBacked,true);assert.equal(state.liabilitiesMatch,true);
 metadata.platformPayeeCount=2n;adapter.getPlatformWallets=async()=>[wallet];
 snapshot.platformPayeeCount=2n;
 await assert.rejects(adapter.getAccountingStatus(20),/registry changed/);
});
test('realization receipt accepts actual new-fee amount or concurrent zero, never substitutes old estimates',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses}),plan={kind:'realizeFees',expectedAmount:10n};
 const log=(name,amount,address=addresses.revenue)=>event(revenueAbi,name,address,{},encodeAbiParameters(parseAbiParameters('uint256'),[amount]));
 assert.equal(await adapter.verifyReceipt(plan,{logs:[log('FeesRealized',100n),log('FeesRealizationCompleted',100n)]}),true);
 assert.equal(await adapter.verifyReceipt(plan,{logs:[log('FeesRealizationCompleted',0n)]}),true);
 assert.equal(await adapter.verifyReceipt(plan,{logs:[log('FeesRealizationCompleted',100n)]}),false);
 assert.equal(await adapter.verifyReceipt(plan,{logs:[log('FeesRealizationCompleted',0n,addr(9))]}),false);
});
test('automatic snapshot keeps booked, available and receivable budgets distinct',async()=>{
 const adapter=new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses});
 const values={getAutoConfig:[{enabled:true},1n],budget:0n,lastAutoAt:0n,platformInfo:[addr(8),1n,100n,task],platformConfiguredAt:100n,availableBuybackBudget:0n,buybackReceivable:60n,buybackBudget:60n};
 adapter.public={readContract:async query=>values[query.functionName]};
 const state=await adapter.getAutoState(5);assert.equal(state.budget,60n);assert.equal(state.availableBudget,0n);assert.equal(state.receivable,60n);
 values.budget=1n;await assert.rejects(adapter.getAutoState(5),/differs/);
});
