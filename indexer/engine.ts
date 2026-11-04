import {isStandsDeployment} from '../server/config';
import {processReadModel,rebuildReadModel} from './processor';
import {createStandsClient} from '../src/lib/stands-client';
import {createRpcPoolTransport} from '../shared/rpc-pool.mjs';
import {MULTICALL_BATCH} from '../src/config/multicall';
import {stands} from '../src/lib/contracts';
import { createHash } from 'node:crypto';
import { createPublicClient, decodeEventLog, isAddress, type Address } from 'viem';
import type { Pool, PoolClient } from 'pg';
import type { Deployment } from '../server/config';
export const json = (value: unknown) => JSON.stringify(value, (_, item) => typeof item === 'bigint' ? item.toString() : item);
export function deploymentFingerprint(d: Deployment) {
  return createHash('sha256').update(json({ chainId: d.chainId, startBlock: d.startBlock,
    addresses: d.addresses.map(a => a.toLowerCase()).sort(), abi: d.abi, factoryAddress: d.factoryAddress?.toLowerCase(), genesisHash:d.genesisHash })).digest('hex');
}
export async function registerDeployment(db: PoolClient, d: Deployment) {
  const fingerprint = deploymentFingerprint(d);
  await db.query('INSERT INTO stands_deployments VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [d.deploymentId, d.chainId, fingerprint]);
  const { rows } = await db.query('SELECT fingerprint FROM stands_deployments WHERE deployment_id=$1', [d.deploymentId]);
  if (rows[0].fingerprint !== fingerprint) throw new Error('Deployment configuration changed; use a new deploymentId or rebuild its index explicitly');
}
export function createRpc(d: Deployment) {
  return createPublicClient({chain:d.chainId===99901?createStandsClient(d.rpcUrls).chain:undefined,
    batch:{multicall:MULTICALL_BATCH},transport:createRpcPoolTransport(d.rpcUrls,{chainId:d.chainId,genesisHash:d.genesisHash,
      minIntervalMs:Number(process.env.RPC_MIN_INTERVAL_MS||250),cooldownMs:Number(process.env.RPC_COOLDOWN_MS||30000),
      onSwitch:event=>console.warn(JSON.stringify({service:'indexer',rpc: event}))})});
}
export async function indexOnce(pool: Pool, d: Deployment, confirmations: number, chunk: number, rpc = createRpc(d)) {
  if (await rpc.getChainId() !== d.chainId) throw new Error('RPC chain ID does not match deployment');
  if (d.genesisHash && (await rpc.getBlock({blockNumber:0n})).hash?.toLowerCase() !== d.genesisHash.toLowerCase()) throw new Error('RPC genesis does not match deployment');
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
          const canonical=await rpc.getBlock({blockNumber:BigInt(previous.block_number)});
          await processReadModel(db,d,BigInt(previous.block_number),canonical.timestamp,rpc);
          await db.query('COMMIT');
        } catch (error) { await db.query('ROLLBACK'); throw error; }
      }
    }
    if(previous&&isStandsDeployment(d)){
      const state=(await db.query('SELECT block_number,version FROM stands_read_model_state WHERE deployment_id=$1',[d.deploymentId])).rows[0];
      if(!state||state.version!==3||BigInt(state.block_number)!==BigInt(previous.block_number)){
        await db.query('BEGIN');
        try{await rebuildReadModel(db,d,BigInt(previous.block_number),rpc);await db.query('COMMIT');}
        catch(error){await db.query('ROLLBACK');throw error;}
      }
    }
    const from = previous ? BigInt(previous.block_number) + 1n : BigInt(d.startBlock);
    if (from > safe) return { caughtUp: true, indexedBlock: previous?.block_number ?? null };
    const end = from + BigInt(chunk) - 1n < safe ? from + BigInt(chunk) - 1n : safe;
    // Pin the complete header chain first; verify every range log against these hashes.
    const blocks: Awaited<ReturnType<typeof rpc.getBlock>>[] = [];
    for (let number = from; number <= end; number += 4n) {
      const length = Number(end-number+1n < 4n ? end-number+1n : 4n);
      const batch = await Promise.all(Array.from({length},(_,i)=>rpc.getBlock({blockNumber:number+BigInt(i)})));
      for (const block of batch) {
        const parent = blocks.at(-1)?.hash ?? previous?.block_hash;
        if (!block.hash || (parent && block.parentHash !== parent)) throw new Error('Chain changed during indexing; retry');
        blocks.push(block);
      }
    }
    let rangeLogs: Awaited<ReturnType<typeof rpc.getLogs>> | undefined;
    if (d.factoryAddress) {
      rangeLogs = await rpc.getLogs({address:d.addresses,fromBlock:from,toBlock:end});
      const discovered = new Set<string>();
      const poolIds = new Set<string>();
      const known = await db.query("SELECT args FROM stands_events WHERE deployment_id=$1 AND address=$2 AND event_name='LaunchCreated'",[d.deploymentId,d.factoryAddress.toLowerCase()]);
      const add = (args: Record<string,unknown>) => {
        for(const key of ['token','vault']) if(typeof args[key]==='string' && isAddress(args[key]))discovered.add(args[key].toLowerCase());
        if(typeof args.poolId==='string' && /^0x[0-9a-f]{64}$/i.test(args.poolId))poolIds.add(args.poolId.toLowerCase());
      };
      for(const row of known.rows)add(row.args);
      for(const log of rangeLogs) {
        if(log.address.toLowerCase()!==d.factoryAddress.toLowerCase())continue;
        try { const event=decodeEventLog({abi:d.abi,data:log.data,topics:log.topics});if(event.eventName==='LaunchCreated')add(event.args as unknown as Record<string,unknown>); }catch{}
      }
      // The official Manager is shared with other projects. Keep only this Factory's pools,
      // including pools discovered later in the same batch (first-buy swaps precede LaunchCreated).
      if (isStandsDeployment(d)) {
        const manager=stands.addresses.manager.toLowerCase();
        rangeLogs=rangeLogs.filter(log=>log.address.toLowerCase()!==manager
          || (log.topics[1]!==undefined && poolIds.has(log.topics[1].toLowerCase())));
      }
      const core=new Set(d.addresses.map(a=>a.toLowerCase()));
      const dynamic=[...discovered].filter(a=>!core.has(a)) as Address[];
      // Scan newly discovered addresses over the entire batch, including mint logs before LaunchCreated.
      for(let i=0;i<dynamic.length;i+=100)rangeLogs.push(...await rpc.getLogs({address:dynamic.slice(i,i+100),fromBlock:from,toBlock:end}));
      const hashes=new Map(blocks.map(b=>[b.number!.toString(),b.hash]));
      for(const log of rangeLogs)if(log.blockNumber===null||hashes.get(log.blockNumber.toString())!==log.blockHash)throw new Error('Logs do not match pinned block chain');
    }
    await db.query('BEGIN');
    try {
      for (const block of blocks) {
        const logs = rangeLogs ? rangeLogs.filter(log=>log.blockNumber===block.number) : await rpc.getLogs({ address: d.addresses, blockHash: block.hash! });
        for (const log of logs) {
          if (!log.transactionHash || log.logIndex === null) throw new Error('Incomplete mined log');
          let eventName: string | null = null, args: unknown = null;
          try { const decoded = decodeEventLog({ abi: d.abi, data: log.data, topics: log.topics }); eventName = decoded.eventName ?? null; args = decoded.args; } catch { /* Preserve unknown logs for later ABI upgrades/replay. */ }
          await db.query(`INSERT INTO stands_events(deployment_id,chain_id,block_number,block_hash,transaction_hash,log_index,address,event_name,args,topics,data,block_timestamp) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING`,
            [d.deploymentId, d.chainId, String(block.number), block.hash, log.transactionHash, log.logIndex, log.address.toLowerCase(), eventName, json(args), json(log.topics), log.data,block.timestamp===undefined?null:String(block.timestamp)]);
        }
        await db.query('INSERT INTO stands_blocks VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [d.deploymentId, String(block.number), block.hash, block.parentHash]);
      }
      const last = blocks.at(-1)!;
      if ((await rpc.getBlock({ blockNumber: last.number! })).hash !== last.hash) throw new Error('Chain changed before commit');
      await db.query(`INSERT INTO stands_cursors VALUES($1,$2,$3,now()) ON CONFLICT(deployment_id) DO UPDATE SET block_number=$2,block_hash=$3,updated_at=now()`, [d.deploymentId, String(end), last.hash]);
      await processReadModel(db,d,end,last.timestamp,rpc,from);
      await db.query('DELETE FROM stands_blocks WHERE deployment_id=$1 AND block_number<$2', [d.deploymentId, String(end - 127n)]);
      await db.query('COMMIT');
      return { caughtUp: end >= safe, indexedBlock: String(end) };
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  } finally {
    if (locked) await db.query('SELECT pg_advisory_unlock(hashtext($1))', ['stands:' + d.deploymentId]);
    db.release();
  }
}
