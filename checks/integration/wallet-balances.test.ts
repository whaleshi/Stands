import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {PublicClient} from 'viem';
import {readWalletBalances} from '../../src/lib/wallet-balances';
const address='0x1111111111111111111111111111111111111111';
const token={id:'1',address:'0x2222222222222222222222222222222222222222'};
const success=(result:bigint)=>({status:'success',result});
const failure={status:'failure',error:new Error('Temporary RPC error')};
const client=(rows:unknown[])=>({multicall:async()=>rows}) as unknown as PublicClient;
test('wallet refresh preserves known balances on partial failures and accepts a real zero',async()=>{
 const previous={native:'100',tokens:{[token.address]:{balance:'200',claimable:'300'}}};
 const next=await readWalletBalances(client([failure,failure,success(0n)]),address,[token],previous);
 assert.equal(next.native,'100');assert.equal(next.tokens[token.address].balance,'200');assert.equal(next.tokens[token.address].claimable,'0');
 assert.equal(previous.tokens[token.address].claimable,'300');
 const updated=await readWalletBalances(client([success(0n),success(400n),failure]),address,[token],next);
 assert.equal(updated.native,'0');assert.deepEqual(updated.tokens[token.address],{balance:'400',claimable:'0'});
});
test('a new page batch retains native balance and maps values by address',async()=>{
 const previous={native:'100',tokens:{[token.address]:{balance:'200'}}};
 const other={id:'2',address:'0x3333333333333333333333333333333333333333'};
 const next=await readWalletBalances(client([failure,success(500n),success(20n)]),address,[other],previous);
 assert.equal(next.native,'100');assert.equal(next.tokens[token.address].balance,'200');assert.equal(next.tokens[other.address].balance,'500');
 const unknown=await readWalletBalances(client([failure,failure,failure]),address,[other]);
 assert.equal(unknown.native,undefined);assert.equal(unknown.tokens[other.address].balance,undefined);
});
