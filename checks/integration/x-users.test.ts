import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import pg from 'pg';
import { createXLookup, xUsersSchema, xAvatarUrl } from '../../server/x-users';
const hasPg = spawnSync('initdb', ['--version']).status === 0;
test('X lookup stores real API-shaped results and reads PostgreSQL first', { skip: !hasPg }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'stands-x-'));
  const probe = createServer().listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = (probe.address() as { port: number }).port; await new Promise<void>(resolve => probe.close(() => resolve()));
  const run = (cmd: string, args: string[]) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr || r.stdout); };
  run('initdb', ['-D', dir, '-A', 'trust', '-U', 'stands_test', '--no-locale', '-E', 'UTF8']);
  run('pg_ctl', ['-D', dir, '-l', join(dir, 'postgres.log'), '-o', `-h 127.0.0.1 -p ${port} -k ${dir}`, '-w', 'start']);
  const pool = new pg.Pool({ connectionString: `postgresql://stands_test@127.0.0.1:${port}/postgres` });
  t.after(async () => { await pool.end(); spawnSync('pg_ctl', ['-D', dir, '-m', 'immediate', '-w', 'stop']); await rm(dir, { recursive: true, force: true }); });
  await pool.query(xUsersSchema);
  let calls = 0;
  const lookup = createXLookup(pool, 'server-only-test-token', async (url, options) => {
    calls++;
    assert.match(String(url), /\/users\/by\/username\/boz\?user.fields=profile_image_url$/);
    assert.equal((options?.headers as Record<string, string>).Authorization, 'Bearer server-only-test-token');
    return Response.json({ data: { id: '123456789', username: 'Boz', name: 'Real Boz', profile_image_url: 'https://pbs.twimg.com/profile_images/123/test_normal.jpg' } });
  });
  const [a, b] = await Promise.all([lookup('@BoZ'), lookup('boz')]);
  assert.deepEqual(a, b); assert.equal(calls, 1); assert.equal(a.id, '123456789'); assert.equal(a.avatarUrl, 'https://pbs.twimg.com/profile_images/123/test_400x400.jpg'); assert.match(a.avatarUrl!, /^https:\/\/pbs.twimg.com/);
  const cached = createXLookup(pool, '', async () => { throw new Error('must not query X'); });
  assert.deepEqual(await cached('BOZ'), a);
  assert.equal((await pool.query('SELECT count(*) FROM stands_x_users')).rows[0].count, '1');
  await assert.rejects(async () => cached('../bad'), { code: 'invalidXUsername' });
  await assert.rejects(cached('missing'), { code: 'xLookupNotConfigured' });
  const missing = createXLookup(pool, 'test', async () => Response.json({ errors: [{ type: 'https://api.x.com/2/problems/resource-not-found' }] }));
  await assert.rejects(missing('unknown'), { code: 'xUserNotFound' });
  const limited = createXLookup(pool, 'test', async () => new Response('', { status: 429 }));
  await assert.rejects(limited('limited'), { code: 'xLookupRateLimited' });
  for (const [status, code] of [[401, 'xLookupCredentials'], [403, 'xLookupForbidden'], [402, 'xLookupCredits']] as const) {
    const rejected = createXLookup(pool, 'test', async () => new Response('', { status }));
    await assert.rejects(rejected('rejected'), { code });
  }
  const offline = createXLookup(pool, 'test', async () => { throw new Error('network down'); });
  await assert.rejects(offline('offline'), { code: 'xLookupNetworkError' });
  assert.equal((await pool.query('SELECT count(*) FROM stands_x_users')).rows[0].count, '1');
});

test('X avatar sizes: upgrade thumbnail while preserving other URLs and host validation', () => {
  assert.equal(xAvatarUrl('https://pbs.twimg.com/profile_images/123/pic_normal.png'), 'https://pbs.twimg.com/profile_images/123/pic_400x400.png');
  assert.equal(xAvatarUrl('https://pbs.twimg.com/profile_images/123/pic_400x400.jpg'), 'https://pbs.twimg.com/profile_images/123/pic_400x400.jpg');
  assert.equal(xAvatarUrl('https://pbs.twimg.com/profile_images/123/pic.jpg'), 'https://pbs.twimg.com/profile_images/123/pic.jpg');
  assert.equal(xAvatarUrl('https://example.com/pic_normal.jpg'), undefined);
});
