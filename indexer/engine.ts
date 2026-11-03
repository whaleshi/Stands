import { createHash } from 'node:crypto';
import { createPublicClient, decodeEventLog, fallback, http } from 'viem';
import type { Pool, PoolClient } from 'pg';
import type { Deployment } from '../server/config';
export const json = (value: unknown) => JSON.stringify(value, (_, item) => typeof item === 'bigint' ? item.toString() : item);
export function deploymentFingerprint(d: Deployment) {
  return createHash('sha256').update(json({ chainId: d.chainId, startBlock: d.startBlock,
    addresses: d.addresses.map(a => a.toLowerCase()).sort(), abi: d.abi })).digest('hex');
}
export async function registerDeployment(db: PoolClient, d: Deployment) {
  const fingerprint = deploymentFingerprint(d);
  await db.query('INSERT INTO stands_deployments VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [d.deploymentId, d.chainId, fingerprint]);
  const { rows } = await db.query('SELECT fingerprint FROM stands_deployments WHERE deployment_id=$1', [d.deploymentId]);
  if (rows[0].fingerprint !== fingerprint) throw new Error('Deployment configuration changed; use a new deploymentId or rebuild its index explicitly');
}
export function createRpc(d: Deployment) {
  return createPublicClient({ transport: fallback(d.rpcUrls.map(url => http(url, { timeout: 10000, retryCount: 2 })), { rank: false }) });
}
export async function indexOnce(pool: Pool, d: Deployment, confirmations: number, chunk: number, rpc = createRpc(d)) {
  if (await rpc.getChainId() !== d.chainId) throw new Error('RPC chain ID does not match deployment');
  const db = await pool.connect();
  let locked = false;
  try {
    const lock = await db.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', ['stands:' + d.deploymentId]);
    locked = lock.rows[0].locked;
    if (!locked) throw new Error('Another indexer owns this deployment');
    await registerDeployment(db, d);
    const tip = await rpc.getBlockNumber({ cacheTime: 0 });
    const safe = tip - BigInt(confirmations);
    const { rows } = await db.query('SELECT * FROM stands_cursors WHERE deployment_id=$1', [d.deploymentId]);
    let previous: { block_number: string; block_hash: string } | undefined = rows[0];
    // Find the last canonical checkpoint. A rollback deletes all orphan events and cursor together.
    if (previous) {
      const head = await rpc.getBlock({ blockNumber: BigInt(previous.block_number) });
      if (head.hash !== previous.block_hash) {
        const checkpoints = await db.query('SELECT block_number,block_hash FROM stands_blocks WHERE deployment_id=$1 ORDER BY block_number DESC LIMIT 128', [d.deploymentId]);
        previous = undefined;
        for (const row of checkpoints.rows) {
          if ((await rpc.getBlock({ blockNumber: BigInt(row.block_number) })).hash === row.block_hash) { previous = row; break; }
        }
        if (!previous) throw new Error('Reorg exceeds retained history; explicit rebuild required');
        await db.query('BEGIN');
        try {
          await db.query('DELETE FROM stands_events WHERE deployment_id=$1 AND block_number>$2', [d.deploymentId, previous.block_number]);
          await db.query('DELETE FROM stands_blocks WHERE deployment_id=$1 AND block_number>$2', [d.deploymentId, previous.block_number]);
          await db.query('UPDATE stands_cursors SET block_number=$2,block_hash=$3,updated_at=now() WHERE deployment_id=$1', [d.deploymentId, previous.block_number, previous.block_hash]);
          await db.query('COMMIT');
        } catch (error) { await db.query('ROLLBACK'); throw error; }
      }
    }
    const from = previous ? BigInt(previous.block_number) + 1n : BigInt(d.startBlock);
    if (from > safe) return { caughtUp: true, indexedBlock: previous?.block_number ?? null };
    const end = from + BigInt(chunk) - 1n < safe ? from + BigInt(chunk) - 1n : safe;
    // Read exact block hashes and fetch logs by hash, preventing mixed-fork batches.
    const blocks = [];
    for (let number = from; number <= end; number++) {
      const block = await rpc.getBlock({ blockNumber: number });
      const parent = blocks.at(-1)?.hash ?? previous?.block_hash;
      if (!block.hash || (parent && block.parentHash !== parent)) throw new Error('Chain changed during indexing; retry');
      blocks.push(block);
    }
    await db.query('BEGIN');
    try {
      for (const block of blocks) {
        const logs = await rpc.getLogs({ address: d.addresses, blockHash: block.hash! });
        for (const log of logs) {
          if (!log.transactionHash || log.logIndex === null) throw new Error('Incomplete mined log');
          let eventName: string | null = null, args: unknown = null;
          try { const decoded = decodeEventLog({ abi: d.abi, data: log.data, topics: log.topics }); eventName = decoded.eventName ?? null; args = decoded.args; } catch { /* Preserve unknown logs for later ABI upgrades/replay. */ }
          await db.query(`INSERT INTO stands_events VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING`,
            [d.deploymentId, d.chainId, String(block.number), block.hash, log.transactionHash, log.logIndex, log.address.toLowerCase(), eventName, json(args), json(log.topics), log.data]);
        }
        await db.query('INSERT INTO stands_blocks VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [d.deploymentId, String(block.number), block.hash, block.parentHash]);
      }
      const last = blocks.at(-1)!;
      if ((await rpc.getBlock({ blockNumber: last.number! })).hash !== last.hash) throw new Error('Chain changed before commit');
      await db.query(`INSERT INTO stands_cursors VALUES($1,$2,$3,now()) ON CONFLICT(deployment_id) DO UPDATE SET block_number=$2,block_hash=$3,updated_at=now()`, [d.deploymentId, String(end), last.hash]);
      await db.query('DELETE FROM stands_blocks WHERE deployment_id=$1 AND block_number<$2', [d.deploymentId, String(end - 127n)]);
      await db.query('COMMIT');
      return { caughtUp: end >= safe, indexedBlock: String(end) };
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  } finally {
    if (locked) await db.query('SELECT pg_advisory_unlock(hashtext($1))', ['stands:' + d.deploymentId]);
    db.release();
  }
}
