import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fundingFromEvents} from '../../indexer/funding';
import {stands} from '../../src/lib/contracts';
import type {TimedEvent} from '../../indexer/processor';
const event=(event_name:string,args:Record<string,string|boolean>,address=stands.addresses.revenue):TimedEvent=>({address,event_name,args,block_number:'1',block_timestamp:'1000',block_hash:'0xabc',transaction_hash:'0xabc',log_index:0});
test('funding counts only budget routes and actual buyback/burn executions, with exact integer amounts',()=>{
 const amount=9007199254740993000n;
 const rows=[
  event('BuybackRouted',{amount:'999',source:'0',toBudget:false}),
  event('BuybackRouted',{amount:String(amount),source:'0',toBudget:true}),
  event('BuybackRouted',{amount:'4000',source:'3',toBudget:true}),
  event('ExternalFeeCredited',{fee:'20000',platform:'16000',buyback:'4000'}),
  event('FeeCredited',{fee:'12345'}),
  event('BuybackReleased',{amount:'3000'}),
  event('BuybackBurned',{hypeSpent:'3000',tokensBurned:'5000'},stands.addresses.buyback),
  event('BuybackBurned',{hypeSpent:'9999',tokensBurned:'9999'}),
 ];
 const result=fundingFromEvents(rows,1000000);
 assert.equal(result.collectedWei,String(amount+4000n));assert.equal(result.pendingWei,String(amount+1000n));
 assert.equal(result.spentWei,'3000');assert.equal(result.burnedWei,'5000');assert.equal(result.collections.length,2);
 assert.equal(result.collections[1].source,'external');assert.equal(result.externalFeeWei,'20000');assert.equal(result.externalPlatformWei,'16000');
 assert.equal(result.protocolFees[0].amountWei,'12345');assert.equal(result.buybacks.length,1);
 const rollback=fundingFromEvents(rows.slice(0,5),1000000);assert.equal(rollback.spentWei,'0');assert.equal(rollback.pendingWei,String(amount+4000n));
});
test('indexed empty funding is a confirmed zero; incomplete releases are rejected',()=>{
 assert.equal(fundingFromEvents([],1).pendingWei,'0');assert.equal(fundingFromEvents([],1).burnedWei,'0');
 assert.throws(()=>fundingFromEvents([event('BuybackReleased',{amount:'1'})],1),/Incomplete/);
 assert.throws(()=>fundingFromEvents([event('BuybackRouted',{amount:'5',source:'0',toBudget:true}),event('BuybackReleased',{amount:'1'})],1),/Incomplete/);
});

test('platform-token fees use source 4 without counting redirected revenue as buyback',()=>{
 const result=fundingFromEvents([
  event('BuybackRouted',{amount:'20',source:'4',toBudget:false}),
  event('BuybackRouted',{amount:'40',source:'4',toBudget:true}),
 ],1);
 assert.equal(result.collectedWei,'40');assert.equal(result.pendingWei,'40');
 assert.equal(result.collections.length,1);assert.equal(result.collections[0].source,'platform');
});
