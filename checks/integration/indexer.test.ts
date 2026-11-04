import { abis, stands } from '../../src/lib/contracts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import pg from 'pg';
import { encodeEventTopics, encodeAbiParameters, zeroAddress, parseAbi, type Hash } from 'viem';
import { indexOnce } from '../../indexer/engine';
import { schema } from '../../server/db';
import { createApi } from '../../server/api';
import type { Deployment } from '../../server/config';
const hasPg = spawnSync('initdb', ['--version']).status === 0;
test('PostgreSQL indexing: atomic batches, idempotence, reorg rollback, locking, API pagination', { skip: !hasPg ? 'initdb unavailable; install PostgreSQL to run database checks' : false }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'stands-pg-'));
  const probe = createServer().listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = (probe.address() as { port: number }).port; await new Promise<void>(resolve => probe.close(() => resolve()));
  const run = (cmd: string, args: string[]) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr || r.stdout); };
  run('initdb', ['-D', dir, '-A', 'trust', '-U', 'stands_test', '--no-locale', '-E', 'UTF8']);
  run('pg_ctl', ['-D', dir, '-l', join(dir, 'postgres.log'), '-o', `-h 127.0.0.1 -p ${port} -k ${dir}`, '-w', 'start']);
  const pool = new pg.Pool({ connectionString: `postgresql://stands_test@127.0.0.1:${port}/postgres` });
  t.after(async () => { await pool.end(); spawnSync('pg_ctl', ['-D', dir, '-m', 'immediate', '-w', 'stop']); await rm(dir, { recursive: true, force: true }); });
  await pool.query(schema);
  const hash = (n: number) => ('0x' + n.toString(16).padStart(64, '0')) as Hash;
  const d: Deployment = { deploymentId: 'stands-test', chainId: 123, startBlock: '10', rpcUrls: ['http://unused.invalid'], addresses: ['0x0000000000000000000000000000000000000001'], abi: parseAbi(['event Created(uint256 indexed id)']) };
  let fork = false, fail = false;
  const blockHash = (n: number) => hash(n + (fork && n >= 11 ? 100 : 0));
  const rpc = {
    getChainId: async () => 123,
    getBlockNumber: async () => 13n,
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => ({ number: blockNumber, hash: blockHash(Number(blockNumber)), parentHash: blockHash(Number(blockNumber) - 1) }),
    getLogs: async ({ blockHash: currentHash }: { blockHash: Hash }) => {
      if (fail && currentHash === hash(11)) throw new Error('simulated RPC failure');
      return [{ transactionHash: hash(Number(BigInt(currentHash)) + 1000), logIndex: 0, address: d.addresses[0], data: '0x', topics: encodeEventTopics({ abi: d.abi, eventName: 'Created', args: { id: 1n } }) }];
    },
  } as unknown as Parameters<typeof indexOnce>[4];
  fail = true;
  await assert.rejects(indexOnce(pool, d, 1, 100, rpc), /simulated RPC/);
  assert.equal((await pool.query('SELECT count(*) FROM stands_events')).rows[0].count, '0');
  assert.equal((await pool.query('SELECT count(*) FROM stands_cursors')).rows[0].count, '0');
  fail = false;
  assert.deepEqual(await indexOnce(pool, d, 1, 100, rpc), { caughtUp: true, indexedBlock: '12' });
  await indexOnce(pool, d, 1, 100, rpc);
  assert.equal((await pool.query('SELECT count(*) FROM stands_events')).rows[0].count, '3');
  assert.equal((await pool.query('SELECT event_name FROM stands_events LIMIT 1')).rows[0].event_name, 'Created');
  fork = true;
  await indexOnce(pool, d, 1, 100, rpc);
  const rows = (await pool.query('SELECT block_hash FROM stands_events ORDER BY block_number')).rows;
  assert.deepEqual(rows.map(row => row.block_hash), [hash(10), hash(111), hash(112)]);
  await assert.rejects(indexOnce(pool, { ...d, startBlock: '11' }, 1, 100, rpc), /configuration changed/);
  const lock = await pool.connect();
  await lock.query('SELECT pg_advisory_lock(hashtext($1))', ['stands:' + d.deploymentId]);
  try { await assert.rejects(indexOnce(pool, d, 1, 100, rpc), /Another indexer/); }
  finally { await lock.query('SELECT pg_advisory_unlock(hashtext($1))', ['stands:' + d.deploymentId]); lock.release(); }
  await t.test('range indexing discovers tokens and indexes mint logs emitted before LaunchCreated', async()=>{
    const token='0x1111111111111111111111111111111111111111',vault='0x2222222222222222222222222222222222222222';
    const dynamic:Deployment={...d,deploymentId:'dynamic-test',factoryAddress:stands.addresses.factory,addresses:[stands.addresses.factory],abi:[...abis.factory,...abis.token]};
    const coreLog={address:stands.addresses.factory,blockNumber:10n,blockHash:hash(10),transactionHash:hash(123),logIndex:1,
      topics:encodeEventTopics({abi:abis.factory,eventName:'LaunchCreated',args:{launchId:1n,token,dev:token}}),
      data:encodeAbiParameters([{type:'address'},{type:'bytes32'},{type:'uint256'},{type:'uint8'},{type:'uint16'},{type:'uint16'},{type:'uint64'},{type:'string'}],[vault,hash(5),1234567890123456789n,1,100,100,1n,'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3ucene3bdvoyqgfc6q7kp27di'])};
    const mint={address:token,blockNumber:10n,blockHash:hash(10),transactionHash:hash(123),logIndex:0,
      topics:encodeEventTopics({abi:abis.token,eventName:'Transfer',args:{from:zeroAddress,to:vault}}),data:encodeAbiParameters([{type:'uint256'}],[10n**27n])};
    let mismatch=false;
    const rangeRpc={getChainId:async()=>123,getBlockNumber:async()=>11n,
      getBlock:async({blockNumber}:{blockNumber:bigint})=>({number:blockNumber,hash:hash(Number(blockNumber)),parentHash:hash(Number(blockNumber)-1)}),
      getLogs:async({address}:{address:string[]})=>address.includes(stands.addresses.factory)?[{...coreLog,blockHash:mismatch?hash(999):hash(10)}]:[mint],
    } as unknown as Parameters<typeof indexOnce>[4];
    mismatch=true;await assert.rejects(indexOnce(pool,dynamic,1,100,rangeRpc),/pinned block chain/);
    assert.equal((await pool.query('SELECT count(*) FROM stands_events WHERE deployment_id=$1',[dynamic.deploymentId])).rows[0].count,'0');
    mismatch=false;await indexOnce(pool,dynamic,1,100,rangeRpc);
    const logs=await pool.query('SELECT event_name,args FROM stands_events WHERE deployment_id=$1 ORDER BY log_index',[dynamic.deploymentId]);
    assert.deepEqual(logs.rows.map(v=>v.event_name),['Transfer','LaunchCreated']);assert.equal(logs.rows[1].args.targetXId,'1234567890123456789');
  });
  const server = createApi(pool, d); server.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const first = await fetch(base + '/api/events?limit=2').then(r => r.json());
  assert.equal(first.data.items.length, 2); assert.equal(first.data.nextCursor, '11:0');
  const second = await fetch(base + '/api/events?limit=2&before=' + first.data.nextCursor).then(r => r.json());
  assert.equal(second.data.items.length, 1); assert.equal(second.data.nextCursor, null);
  const health = await fetch(base + '/api/health').then(r => r.json());
  assert.equal(health.data.indexedBlock, '12');
});
