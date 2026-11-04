import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupChartBuybacks, type ChartBuyback } from '../../src/lib/chart-buybacks';

const record = (id: string, seconds: number, burnedWei = '1'): ChartBuyback => ({
  id, at: seconds * 1000, txHash: '', spentWei: '1', burnedWei,
});

test('buyback markers use transaction time on the line and the candle midpoint on OHLC', () => {
  const event = record('confirmed', 500);
  const line = groupChartBuybacks([event], 1_000, 1_000, 1_000, 0, 600);
  const candles = groupChartBuybacks([event], 1_000, 1_000, 1_000, 120, 600);
  assert.deepEqual(line, [{position: 0.485, records: [event]}]);
  assert.deepEqual(candles, [{position: 0.525, records: [event]}]);
});

test('only confirmed burns in the viewport and chart snapshot appear, with nearby mobile markers grouped', () => {
  const first = record('first', 500), second = record('second', 530), later = record('later', 800);
  const events = [later, second, first, first, record('too-old', 14), record('after-chart', 995), record('no-burn', 850, '0')];
  const groups = groupChartBuybacks(events, 1_000, 990, 1_000, 0, 300);
  assert.deepEqual(groups.map(group => group.records), [[first, second], [later]]);
  assert.deepEqual(groupChartBuybacks(events, 1_000, 990, 150, 0, 300), []);
});
