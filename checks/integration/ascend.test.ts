import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ascendCandidate} from '../../server/ascend-directory';
import routes from '../../contracts/ascend-routes.json';

const launch={
  token:'0x8df4f39d592de2aaee15838b265c2392d19a4128',
  pool_id:'0xc0be17156606216257c638d839c1dd6d43955a565e0b3d6c568d79ebe82cf84c',
  quote:routes.whype,quote_decimals:18,pool_manager:routes.manager,tick_spacing:200,
  creator:'0x9fa68ade161be3e3a6bc319fcb87e02b78045ee2',launched_at:1793810957,
  name:'e/acc',symbol:'e/acc',last_price:0.00003,total_supply:'1000000000000000000000000000',
  mcap:30000,volume_24h:8000,change_24h:20,holders:100,
};
test('Ascend rows require the actual WHYPE contract and exact canonical pool, not a matching symbol',()=>{
  const row=ascendCandidate(launch);
  assert.ok(row);
  assert.equal(row.id,launch.pool_id);
  assert.equal(row.row.marketCapHype,30000);
  assert.equal(row.row.windows?.volumeHype?.['24h'],8000);
  assert.equal(row.row.windows?.volumeHype?.['1h'],undefined);
  assert.equal(ascendCandidate({...launch,quote:'0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65',quote_symbol:'HYPE'}),null);
  assert.equal(ascendCandidate({...launch,pool_id:'0x'+'ff'.repeat(32)}),null);
  assert.equal(ascendCandidate({...launch,pool_manager:launch.creator}),null);
  assert.equal(ascendCandidate({...launch,tick_spacing:60}),null);
});
test('Ascend metadata keeps available project links and omits absent or invalid values',()=>{
  const row=ascendCandidate({...launch,website:'https://example.org',twitter:'example',telegram:'example',
    image:'ipfs://bafkreida2qfz5v7gijvy6kvfm7e6xwxn4wpuobik2vafs4xazs4fxkkrqu'});
  assert.ok(row);
  assert.equal(row.row.websiteUrl,'https://example.org/');
  assert.equal(row.row.xUrl,'https://x.com/example');
  assert.equal(row.row.telegramUrl,'https://t.me/example');
  assert.ok(row.row.marketImage?.startsWith('https://app.ascendlaunch.xyz/token-art/'));
  assert.equal(ascendCandidate({...launch,website:'javascript:alert(1)'})?.row.websiteUrl,undefined);
});
