import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clampChartEnd,panChartEnd} from '../../src/lib/chart-viewport';
import {groupChartBuybacks,type ChartBuyback} from '../../src/lib/chart-buybacks';

test('horizontal drag uses plot width and clamps to actual loaded history and the latest observation',()=>{
  assert.equal(panChartEnd(20_000,100,500,0,20_000,1800),19_640);
  assert.equal(panChartEnd(20_000,1e6,500,0,20_000,1800),1773);
  assert.equal(panChartEnd(19_000,-1e6,500,0,20_000,1800),20_000);
  assert.equal(clampChartEnd(10_000,19_000,20_000,1800),20_000);
  assert.equal(clampChartEnd(19_000,0,21_000,1800),19_000,'A feed update must not move a historical viewport');
});

test('buyback markers move with a panned source-time viewport and leave when outside it',()=>{
  const record={id:'confirmed',at:19_500_000,spentWei:'100000000000000000',burnedWei:'1000000000000000000'} as ChartBuyback;
  const latest=groupChartBuybacks([record],20_000,20_000,1800,120,500);
  const end=panChartEnd(20_000,100,500,0,20_000,1800);
  const panned=groupChartBuybacks([record],end,20_000,1800,120,500);
  assert.equal(latest.length,1);assert.equal(panned.length,1);
  assert.ok(Math.abs(panned[0].position-latest[0].position-0.2)<1e-10);
  assert.deepEqual(groupChartBuybacks([record],19_000,20_000,1800,120,500),[]);
});
