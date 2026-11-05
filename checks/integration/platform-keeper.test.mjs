import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ViemKeeperAdapter} from '../../keeper/viem-adapter.mjs';
const address='0x1111111111111111111111111111111111111111';
const adapter=()=>new ViemKeeperAdapter({rpcUrl:'http://127.0.0.1:8545',addresses:{revenue:address,buyback:address,access:address,factory:address}});
test('Keeper reconciles all five sources including platform-token trading fees',async()=>{
 const a=adapter();a.getPlatformWallets=async()=>[];
 const values={manager:address,BUYBACK_SOURCE_COUNT:5n,accountedLiabilities:60n,buybackBudget:60n,availableBuybackBudget:60n,solvent:true};
 const read=async({functionName,args})=>functionName==='buybackSources'?(args[0]===0n?50n:args[0]===4n?10n:0n):functionName==='getEthBalance'?60n:values[functionName]??0n;
 a.public={readContract:read,multicall:async({contracts,allowFailure,batchSize,blockNumber})=>{assert.equal(allowFailure,false);assert.equal(batchSize,0);assert.equal(blockNumber,1n);return Promise.all(contracts.map(read));}};
 const state=await a.getAccountingStatus(1);
 assert.deepEqual(state.sources,[50n,0n,0n,0n,10n]);assert.equal(state.sourceTotal,60n);assert.equal(state.budgetMatches,true);assert.equal(state.liabilitiesMatch,true);
 a.public.readContract=async({functionName})=>{if(functionName==='BUYBACK_SOURCE_COUNT')throw Error('RPC offline');return 0n;};
 await assert.rejects(a.getAccountingStatus(1),/RPC offline/);
});
