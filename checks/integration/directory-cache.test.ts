import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DirectoryCache } from '../../server/directory-cache';

test('concurrent cold requests share verification; stale requests return without waiting for upstream', async () => {
  let now = 100, loads = 0;
  const cache = new DirectoryCache<string[]>(10, 100, () => now);
  let finish!: (rows: string[]) => void;
  const load = () => { loads++; return new Promise<string[]>(resolve => { finish = resolve; }); };
  const first = cache.get('24h', load), second = cache.get('24h', load);
  await Promise.resolve();
  assert.equal(loads, 1);
  finish(['verified']);
  assert.deepEqual(await first, ['verified']); assert.deepEqual(await second, ['verified']);
  now = 120;
  assert.deepEqual(await cache.get('24h', load), ['verified']);
  assert.equal(loads, 2);
  assert.deepEqual(await cache.get('24h', load), ['verified']);
  finish(['new verified']);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(await cache.get('24h', load), ['new verified']);
});

test('failed refresh retains verified results, backs off, and stops serving results beyond the age limit', async () => {
  let now = 100, failures = 0;
  const cache = new DirectoryCache<string[]>(10, 100, () => now);
  await cache.get('24h', async () => ['verified']);
  const fail = async () => { failures++; throw Error('upstream down'); };
  now = 120;
  assert.deepEqual(await cache.get('24h', fail), ['verified']);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(await cache.get('24h', fail), ['verified']);
  assert.equal(failures, 1);
  now = 250;
  await assert.rejects(cache.get('24h', fail), /waiting to retry/);
  now = 6000;
  await assert.rejects(cache.get('24h', fail), /upstream down/);
});
