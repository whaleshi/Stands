import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import pg from 'pg';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { schema } from '../../server/db';
import { loadAuthConfig } from '../../server/auth';
import { createApi } from '../../server/api';
const hasPg = spawnSync('initdb', ['--version']).status === 0;
test('Wallet login and X OAuth integration with real SQL and signatures', { skip: !hasPg }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'stands-auth-'));
  const probe = createServer().listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = (probe.address() as { port: number }).port; await new Promise<void>(resolve => probe.close(() => resolve()));
  const run = (cmd: string, args: string[]) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr || r.stdout); };
  run('initdb', ['-D', dir, '-A', 'trust', '-U', 'stands_test', '--no-locale', '-E', 'UTF8']);
  run('pg_ctl', ['-D', dir, '-l', join(dir, 'postgres.log'), '-o', `-h 127.0.0.1 -p ${port} -k ${dir}`, '-w', 'start']);
  const pool = new pg.Pool({ connectionString: `postgresql://stands_test@127.0.0.1:${port}/postgres` });
  t.after(async () => { await pool.end(); spawnSync('pg_ctl', ['-D', dir, '-m', 'immediate', '-w', 'stop']); await rm(dir, { recursive: true, force: true }); });
  await pool.query(schema);
  const origin = 'http://127.0.0.1:5173'; let xId = '123456789'; let xCalls = 0;
  let tokenGate: Promise<void> | undefined, tokenStarted: (() => void) | undefined;
  const server = createApi(pool, undefined, undefined, { origin, chainId: 99901, rpcUrl: 'http://127.0.0.1:1', xClientId: 'test-client', xClientSecret: 'test-secret',
    fetcher: async (input, init) => {
      xCalls++;
      if (String(input).endsWith('/token')) {
        if (tokenGate) { tokenStarted?.(); await tokenGate; }
        assert.equal(init?.method, 'POST');
        const body = new URLSearchParams(String(init?.body)); assert.equal(body.get('grant_type'), 'authorization_code'); assert.ok(body.get('code_verifier'));
        assert.equal(body.get('redirect_uri'), origin + '/api/auth/x/callback');
        return new Response(JSON.stringify({ access_token: 'test-only-access-token' }));
      }
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-only-access-token');
      return new Response(JSON.stringify({ data: { id: xId, username: 'real_x_user', name: 'Real X User', profile_image_url: 'https://pbs.twimg.com/profile_images/123/avatar_normal.jpg' } }));
    },
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const post = (path: string, data: unknown, cookie = '', csrf = '', requestOrigin = origin) => fetch(base + path, { method: 'POST', headers: { Origin: requestOrigin, 'Content-Type': 'application/json', Cookie: cookie, ...(csrf ? { 'X-CSRF-Token': csrf } : {}) }, body: JSON.stringify(data), redirect: 'manual' });
  const get = (path: string, cookie = '') => fetch(base + path, { headers: { Cookie: cookie }, redirect: 'manual' });
  const account = privateKeyToAccount(generatePrivateKey());
  async function signIn(who = account) {
    const nonce = await post('/api/auth/nonce', { address: who.address }); assert.equal(nonce.status, 200);
    const { data: { message } } = await nonce.json();
    const signature = await who.signMessage({ message });
    const response = await post('/api/auth/verify', { message, signature }); assert.equal(response.status, 200);
    const setCookie = response.headers.get('set-cookie')!;
    assert.match(setCookie, /HttpOnly/); assert.match(setCookie, /SameSite=Lax/);
    const cookie = setCookie.split(';')[0], data = (await response.json()).data;
    return { cookie, data, message, signature };
  }
  const user = await signIn();
  await t.test('signature session, replay protection, origin and CSRF', async () => {
    assert.equal((await post('/api/auth/verify', { message: user.message, signature: user.signature })).status, 401);
    assert.equal((await post('/api/auth/nonce', { address: account.address }, '', '', 'https://attacker.example')).status, 403);
    assert.equal((await post('/api/auth/logout', {}, user.cookie)).status, 403);
    assert.equal((await post('/api/auth/x/start', {})).status, 401);
    assert.equal((await post('/api/auth/endorsement', {launchId:'1',xId:'123'})).status,401);
    assert.equal((await post('/api/auth/endorsement', {launchId:'1'},user.cookie)).status,403);
    const unbound=await post('/api/auth/endorsement',{launchId:'1',xId:'123'},user.cookie,user.data.csrfToken);
    assert.equal(unbound.status,403);assert.equal((await unbound.json()).error.code,'xBindingRequired');
    const me = (await (await get('/api/auth/session', user.cookie)).json()).data;
    assert.equal(me.address, account.address.toLowerCase()); assert.equal(me.authenticated, true); assert.equal(me.identity, undefined);
    const stored = (await pool.query('SELECT token_hash FROM stands_auth_sessions')).rows[0].token_hash;
    assert.notEqual(stored, user.cookie.split('=')[1]);
  });
  async function start(who = user) {
    const response = await post('/api/auth/x/start', {}, who.cookie, who.data.csrfToken); assert.equal(response.status, 200);
    const authUrl = new URL((await response.json()).data.url);
    assert.equal(authUrl.origin, 'https://x.com'); assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(authUrl.searchParams.get('scope'), 'tweet.read users.read');
    return authUrl.searchParams.get('state')!;
  }
  const callback = (state: string, who = user) => get('/api/auth/x/callback?code=test-code&state=' + state, who.cookie);
  await t.test('OAuth state is session-bound; verified X ID is bound to the signed-in wallet', async () => {
    const state = await start();
    const outsider = await callback(state, { ...user, cookie: '' });
    assert.match(outsider.headers.get('location')!, /loginRequired/); assert.equal(xCalls, 0);
    const success = await callback(state); assert.equal(success.status, 303); assert.match(success.headers.get('location')!, /xResult=linked/);
    const me = (await (await get('/api/auth/session', user.cookie)).json()).data;
    const savedKey=process.env.STANDS_IDENTITY_SIGNER_KEY;process.env.STANDS_IDENTITY_SIGNER_KEY='';
    try { const credential=await post('/api/auth/endorsement',{launchId:'1',xId:'attacker-supplied'},user.cookie,user.data.csrfToken);assert.equal(credential.status,503);assert.equal((await credential.json()).error.code,'endorsementSignerNotConfigured'); }
    finally { if(savedKey===undefined)delete process.env.STANDS_IDENTITY_SIGNER_KEY;else process.env.STANDS_IDENTITY_SIGNER_KEY=savedKey; }
    assert.equal(me.identity.avatarUrl, 'https://pbs.twimg.com/profile_images/123/avatar_400x400.jpg'); assert.equal(me.identity.id, xId); assert.equal(me.identity.handle, 'real_x_user');
    const replay = await callback(state); assert.match(replay.headers.get('location')!, /invalidOAuthState/); assert.equal(xCalls, 2);
    assert.equal((await pool.query('SELECT count(*) FROM stands_x_binding_events')).rows[0].count, '1');
  });
  await t.test('X cannot be silently rebound to another wallet or replaced', async () => {
    const other = await signIn(privateKeyToAccount(generatePrivateKey()));
    const conflict = await callback(await start(other), other); assert.match(conflict.headers.get('location')!, /xAlreadyBound/);
    assert.equal((await pool.query('SELECT wallet_address FROM stands_x_bindings')).rows[0].wallet_address, account.address.toLowerCase());
    xId = '987654321';
    const replacement = await callback(await start()); assert.match(replacement.headers.get('location')!, /walletAlreadyBound/);
    xId = '123456789';
  });
  await t.test('unlink is CSRF-protected, cancels pending callbacks and preserves audit history', async () => {
    const state = await start();
    assert.equal((await post('/api/auth/x/unlink', {}, user.cookie)).status, 403);
    let resumeToken!: () => void;
    tokenGate = new Promise<void>(resolve => { resumeToken = resolve; });
    const started = new Promise<void>(resolve => { tokenStarted = resolve; });
    const pendingCallback = callback(state);
    await started;
    const response = await post('/api/auth/x/unlink', {}, user.cookie, user.data.csrfToken); assert.equal(response.status, 200);
    resumeToken();
    assert.match((await pendingCallback).headers.get('location')!, /loginRequired/);
    tokenGate = undefined;
    assert.equal((await response.json()).data.identity, undefined);
    assert.match((await callback(state)).headers.get('location')!, /invalidOAuthState/);
    assert.equal((await pool.query('SELECT count(*) FROM stands_x_binding_events')).rows[0].count, '2');
    const logout = await post('/api/auth/logout', {}, user.cookie, user.data.csrfToken); assert.equal(logout.status, 200);
    assert.equal((await (await get('/api/auth/session', user.cookie)).json()).data.authenticated, false);
  });
  await t.test('popup callback returns a CSP-protected completion page with state and no tokens', async () => {
    const who = await signIn(privateKeyToAccount(generatePrivateKey()));
    xId = '777777777';
    const response = await post('/api/auth/x/start', { popup: true }, who.cookie, who.data.csrfToken);
    const authUrl = new URL((await response.json()).data.url), state = authUrl.searchParams.get('state')!;
    const result = await callback(state, who);
    assert.equal(result.status, 200); assert.match(result.headers.get('content-type')!, /text\/html/);
    assert.match(result.headers.get('content-security-policy')!, /script-src 'nonce-/);
    const html = await result.text();
    assert.ok(html.includes(state)); assert.ok(html.includes('"result":"linked"'));
    assert.ok(html.includes('BroadcastChannel')); assert.ok(html.includes('window.close()'));
    assert.ok(!html.includes('test-secret')); assert.ok(!html.includes('access_token'));
    const me = (await (await get('/api/auth/session', who.cookie)).json()).data;
    assert.equal(me.identity.id, xId);
    xId = '123456789';
  });
  await t.test('expired challenges and sessions are rejected', async () => {
    const nonce = (await (await post('/api/auth/nonce', { address: account.address })).json()).data.message;
    await pool.query("UPDATE stands_auth_nonces SET expires_at=now()-interval '1 second'");
    assert.equal((await post('/api/auth/verify', { message: nonce, signature: await account.signMessage({ message: nonce }) })).status, 401);
    const fresh = await signIn();
    await pool.query("UPDATE stands_auth_sessions SET expires_at=now()-interval '1 second'");
    assert.equal((await post('/api/auth/x/start', {}, fresh.cookie, fresh.data.csrfToken)).status, 401);
  });
});

test('HTTP IP authentication origin requires explicit opt-in', () => {
  const original = { ...process.env };
  try {
    process.env.AUTH_APP_ORIGIN = 'http://160.153.172.43:18088';
    delete process.env.AUTH_ALLOW_HTTP_IP;
    assert.throws(() => loadAuthConfig(), /HTTPS origin/);
    process.env.AUTH_ALLOW_HTTP_IP = 'true';
    assert.equal(loadAuthConfig()?.origin, process.env.AUTH_APP_ORIGIN);
    process.env.AUTH_APP_ORIGIN = 'http://example.com';
    assert.throws(() => loadAuthConfig(), /HTTPS origin/);
    process.env.AUTH_APP_ORIGIN = 'https://example.com';
    assert.equal(loadAuthConfig()?.origin, 'https://example.com');
  } finally { process.env = original; }
});
