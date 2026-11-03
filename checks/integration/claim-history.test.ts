import assert from 'node:assert/strict';
import {test} from 'node:test';
import {claimHistory} from '../../server/claim-history';
import type {MarketEvent} from '../../server/pool-market';
test('claim history isolates wallet and revenue contract, keeps both roles, and has stable event IDs',async()=>{
 const claim=(overrides:Partial<MarketEvent>={}):MarketEvent=>({address:'0xRevenue',event_name:'FeesClaimed',block_number:'1',block_hash:'0xa',transaction_hash:'0xabc',log_index:2,args:{launchId:'2',wallet:'0xWallet',creatorAmount:'10000000000000000',endorserAmount:'150000000000000000'},...overrides});
 const events=[claim({address:'0xOther'}),claim({args:{launchId:'3',wallet:'0xOther',creatorAmount:'1',endorserAmount:'0'}}),claim(),claim({block_number:'2',transaction_hash:'0xdef',args:{launchId:'2',wallet:'0xWallet',creatorAmount:'0',endorserAmount:'200000000000000000'}})];
 const rows=await claimHistory(events,'0xrevenue','0xwallet',async e=>Number(e.block_number)*1000);
 assert.equal(rows.length,3);assert.equal(rows[0].amount,.2);assert.equal(rows[0].at,2000);
 assert.equal(rows[1].role,'creator');assert.equal(rows[1].amount,.01);
 assert.equal(rows[2].role,'recipient');assert.equal(rows[2].amount,.15);
 assert.equal(new Set(rows.map(r=>r.id)).size,3);
 assert.equal(rows[0].tokenId,'2');
 assert.deepEqual(await claimHistory(events,'0xrevenue','0xNobody',async()=>1000),[]);
});
