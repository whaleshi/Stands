import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { readConfig } from '../../src/integrations/config';
import { buildApiUrl, request, ApiError } from '../../src/integrations/api';
import { validLiveSnapshot } from '../../src/integrations/snapshot';
import { createApi } from '../../server/api';
import type { Deployment } from '../../server/config';
const deployment: Deployment = { deploymentId: 'test', chainId: 123, startBlock: '10', rpcUrls: ['http://localhost:9999'], addresses: ['0x0000000000000000000000000000000000000001'], abi: [] };
test('API URL normalization preserves same-origin paths without duplicate /api', () => {
  assert.equal(buildApiUrl('/api/health', '/api/'), '/api/health');
  assert.equal(buildApiUrl('api/events', 'https://example.com/api'), 'https://example.com/api/events');
  assert.equal(buildApiUrl('/api/health', ''), '/api/health');
});
test('live configuration cannot silently choose a chain or RPC', () => {
  assert.throws(() => readConfig({ VITE_DATA_MODE: 'live' }), /requires/);
  assert.throws(() => readConfig({ VITE_DATA_MODE: 'other' }), /must be/);
  assert.throws(() => readConfig({ VITE_DATA_MODE: 'live', VITE_CHAIN_ID: '123', VITE_RPC_URLS: 'javascript:alert(1)' }), /RPC/);
  assert.equal(readConfig({ VITE_DATA_MODE: 'live', VITE_CHAIN_ID: '123', VITE_RPC_URLS: 'https://rpc.example' }).chainId, 123);
});
test('live snapshot validation accepts empty real state and rejects partial financial fields', () => {
  const empty = { version: 2, revision: 0, balance: 0, holdings: {}, withdrawals: [], events: [], tokens: [] };
  assert.equal(validLiveSnapshot(empty), true);
  assert.equal(validLiveSnapshot({ ...empty, holdings: { x: -1 } }), false);
  assert.equal(validLiveSnapshot({ ...empty, tokens: [{ id: 'partial', name: 'missing ledger' }] }), false);
  assert.equal(validLiveSnapshot({ ...empty, withdrawals: [{ amount: 1 }] }), false);
});
test('request helper preserves headers, rejects error envelopes and malformed success', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (_input, init) => {
      assert.equal(new Headers(init?.headers).get('Accept'), 'application/json');
      assert.equal(new Headers(init?.headers).get('Authorization'), 'test');
      return new Response(JSON.stringify({ success: true, data: { ok: true } }));
    };
    assert.deepEqual(await request('/api/test', { headers: { Authorization: 'test' } }), { ok: true });
    globalThis.fetch = async () => new Response(JSON.stringify({ success: false, error: { code: 'protocolNotConfigured' } }), { status: 503 });
    await assert.rejects(request('/api/test'), error => error instanceof ApiError && error.status === 503 && error.code === 'protocolNotConfigured');
    globalThis.fetch = async () => new Response('<html>proxy error</html>');
    await assert.rejects(request('/api/test'), /invalidResponse/);
  } finally { globalThis.fetch = original; }
});
test('API exposes readiness, validates routes and fails closed without protocol projection', async t => {
  const pool = { query: async () => ({ rows: [{ block_number: '42', updated_at: '2026-11-03' }] }) } as unknown as Pool;
  const server = createApi(pool, deployment);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const get = (path: string, method = 'GET') => fetch(base + path, { method });
  const health = await get('/api/health');
  assert.equal((await health.json()).data.projectionReady, false);
  for (const path of ['/api/snapshot', '/api/launches/123', '/api/wallets/123/0x0000000000000000000000000000000000000001/fees']) {
    const response = await get(path); assert.equal(response.status, 503); assert.equal((await response.json()).error.code, 'protocolNotConfigured');
  }
  assert.equal((await get('/api/launches/124')).status, 404);
  assert.equal((await get('/api/events?limit=NaN')).status, 400);
  assert.equal((await get('/api/events?limit=101')).status, 400);
  assert.equal((await get('/api/events?before=bad')).status, 400);
  assert.equal((await get('/api/events?address=not-an-address')).status, 400);
  assert.equal((await get('/api/health', 'POST')).status, 405);
  assert.equal((await get('/unknown')).status, 404);
});
test('API error bodies never leak SQL or secrets', async t => {
  const pool = { query: async () => { throw new Error('postgresql://secret@host SQL failure'); } } as unknown as Pool;
  const server = createApi(pool, deployment);
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => server.close());
  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/health`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { success: false, error: { code: 'serviceUnavailable' } });
});
