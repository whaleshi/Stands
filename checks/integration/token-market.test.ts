import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hypePerToken,poolVolumeHype,poolChange,type PoolMarket} from '../../src/lib/token-market';
import {poolMarket} from '../../server/pool-market';
const Q96=(1n<<96n).toString();
const at=100_000_000;
const data:PoolMarket={initialSqrtPriceX96:Q96,sqrtPriceX96:Q96,asOf:at,swaps:[
 {amount0:'-1000000000000000000',sqrtPriceX96:(2n<<96n).toString(),at:at-86400000},
 {amount0:'2000000000000000000',sqrtPriceX96:Q96,at:at-3600001},
 {amount0:'-3000000000000000000',sqrtPriceX96:Q96,at:at-1000},
]};
test('frontend prices use reciprocal sqrtPriceX96 and exact decimal HYPE amounts',()=>{
 assert.equal(hypePerToken(Q96).toFixed(),'1');
 assert.equal(hypePerToken((2n<<96n).toString()).toFixed(),'0.25');
 assert.equal(poolVolumeHype(data).toFixed(),'5');
 assert.equal(poolVolumeHype(data,1).toFixed(),'3');
 assert.equal(poolChange(data),300);
 assert.equal(poolChange({...data,swaps:[]}),0);
 assert.ok(poolVolumeHype(undefined).isNaN());
 assert.ok(Number.isNaN(poolChange(undefined)));
});
test('pool history includes only the matching official pool, timestamps swaps and avoids creation-buy double counting',async()=>{
 const events=[
 {address:'0xManager',event_name:'Initialize',args:{id:'0xPool',sqrtPriceX96:Q96},block_number:'10',block_hash:'0xa'},
 {address:'0xManager',event_name:'Swap',args:{id:'0xPool',amount0:'-1000000000000000000',sqrtPriceX96:Q96},block_number:'10',block_hash:'0xa'},
 {address:'0xManager',event_name:'Swap',args:{id:'0xPool',amount0:'1000000000000000000',sqrtPriceX96:Q96},block_number:'11',block_hash:'0xb'},
 {address:'0xOther',event_name:'Swap',args:{id:'0xPool',amount0:'999999',sqrtPriceX96:Q96},block_number:'11',block_hash:'0xb'},
 {address:'0xManager',event_name:'Swap',args:{id:'0xOther',amount0:'999999',sqrtPriceX96:Q96},block_number:'11',block_hash:'0xb'},
 {address:'0xFactory',event_name:'CreationBuy',args:{launchId:'1',hypeSpent:'1000000000000000000'},block_number:'10',block_hash:'0xa'},
 ];
 const market=await poolMarket(events,'0xManager','0xPool',at,at-2000,async()=>at-1000);
 assert.equal(market?.swaps.length,2);assert.equal(market?.swaps[0].at,at-2000);
 assert.equal(poolVolumeHype(market).toFixed(),'2');
 assert.equal(await poolMarket(events,'0xManager','0xMissing',at,at,async()=>at),undefined);
});

test('locked LP values, exact trade identities, real OHLC and zero-volume gaps',async()=>{
 const {lockedPoolAmounts,poolChart}=await import('../../src/lib/token-market');
 const at=1200000;
 const market:PoolMarket={initialSqrtPriceX96:(2n<<96n).toString(),sqrtPriceX96:Q96,asOf:at,position:{liquidity:'1000000000000000000',lowerTick:-120},swaps:[
  {at:at-300000,amount0:'-1000000000000000000',sqrtPriceX96:Q96},
  {at:at-299000,amount0:'2000000000000000000',sqrtPriceX96:(2n<<96n).toString()},
  {at:at-298000,amount0:'-3000000000000000000',sqrtPriceX96:Q96},
 ]};
 const amounts=lockedPoolAmounts(market);assert.equal(amounts.hype.toFixed(),'0.5');assert.ok(amounts.tokens.gt(0));
 assert.equal(lockedPoolAmounts({...market,sqrtPriceX96:market.initialSqrtPriceX96}).hype.toFixed(),'0');
 const chart=poolChart(market,at-600000,'2');
 assert.equal(chart.points.at(-1)?.value,2);
 const bar=chart.candles.find(bar=>bar.time===Math.floor((at-300000)/120000)*120)!;
 assert.equal(bar.high,2);assert.equal(bar.low,0.5);assert.equal(bar.close,2);
 assert.equal(chart.volumes.reduce((sum,row)=>sum+row.value,0),12);
 assert.ok(chart.volumes.some(row=>row.value===0));
 assert.equal(chart.candles.at(-1)?.close,2);
 const tx='0x'+'f'.repeat(64);
 const result=await poolMarket([
  {address:'0xManager',event_name:'Initialize',args:{id:'0xPool',sqrtPriceX96:Q96},block_number:'1',block_hash:'0xa',transaction_hash:tx,log_index:0},
  {address:'0xHook',event_name:'FeeCharged',args:{launchId:'1',buy:true,amount:'100'},block_number:'1',block_hash:'0xa',transaction_hash:tx,log_index:1},
  {address:'0xManager',event_name:'Swap',args:{id:'0xPool',amount0:'-1000',amount1:'500',sqrtPriceX96:Q96},block_number:'1',block_hash:'0xa',transaction_hash:tx,log_index:2},
  {address:'0xToken',event_name:'Transfer',args:{from:'0xManager',to:'0xActualRecipient',value:'500'},block_number:'1',block_hash:'0xa',transaction_hash:tx,log_index:3},
 ],'0xManager','0xPool',at,at,async()=>at,{token:'0xToken',hook:'0xHook',launchId:'1'});
 assert.equal(result?.swaps[0].account,'0xActualRecipient');assert.equal(result?.swaps[0].fee,'100');
 assert.equal(result?.swaps[0].txHash,tx);assert.equal(result?.swaps[0].amount1,'500');
});


test('chart keeps the initial price and all same-second swaps in execution order',async()=>{
 const {poolChart}=await import('../../src/lib/token-market');
 const market:PoolMarket={initialSqrtPriceX96:(2n<<96n).toString(),sqrtPriceX96:Q96,asOf:1200000,swaps:[
  {at:600000,amount0:'-100',sqrtPriceX96:Q96},
  {at:600000,amount0:'100',sqrtPriceX96:(3n<<96n).toString()},
  {at:600000,amount0:'-100',sqrtPriceX96:Q96},
 ]};
 const chart=poolChart(market,600000,'2');
 assert.equal(chart.points.length,5);
 assert.equal(chart.points[0].value,0.5);
 assert.equal(chart.points[1].value,2);
 assert.equal(chart.points[3].value,2);
 assert.equal(chart.points.at(-1)?.value,2);
 assert(chart.points.every((point,i)=>i===0||point.time>chart.points[i-1].time));
 const candle=chart.candles.find(c=>c.time===600)!;
 assert.equal(candle.open,0.5);assert.equal(candle.high,2);assert.equal(candle.close,2);
 const latest=poolChart({...market,asOf:600000},600000,'2');
 assert(latest.points.every((point,i)=>i===0||point.time>latest.points[i-1].time));
});
