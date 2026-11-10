import {scanCanonicalRange} from '../shared/canonical-range.mjs';
import {hookReleaseForDeployment,isStandsDeployment} from '../server/config';
import {processReadModel,rebuildReadModel} from './processor';
import {createStandsClient} from '../src/lib/stands-client';
import {createRpcPoolTransport} from '../shared/rpc-pool.mjs';
import {MULTICALL_BATCH} from '../src/config/multicall';
import {processFunding} from './funding';
import {stands} from '../src/lib/contracts';
import { createHash } from 'node:crypto';
import { createPublicClient, decodeEventLog, formatLog, isAddress, numberToHex, parseAbiItem, toEventSelector, type Address, type Hex, type Log, type PublicClient } from 'viem';
import type { Pool, PoolClient } from 'pg';
import type { Deployment } from '../server/config';
export const json = (value: unknown) => JSON.stringify(value, (_, item) => typeof item === 'bigint' ? item.toString() : item);
const initialize = parseAbiItem('event Initialize(bytes32 indexed id, address indexed currency0, address indexed currency1, uint24 fee, int24 tickSpacing, address hooks, uint160 sqrtPriceX96, int24 tick)');
const swap = parseAbiItem('event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)');
const buybackBurned = parseAbiItem('event BuybackBurned(bytes32 indexed task, bool automatic, uint256 hypeSpent, uint256 tokensBurned, uint64 configRevision)');
const buybackBurnedTopic=toEventSelector(buybackBurned);
type HookRelease = NonNullable<ReturnType<typeof hookReleaseForDeployment>>;
type Checkpoint = {block_number:string;block_hash:string};
async function writeEvent(db:PoolClient,d:Deployment,log:Log,timestamp:bigint|undefined,hookBuyback?:Address){
  if(!log.transactionHash||log.logIndex===null||log.blockNumber===null||!log.blockHash)throw Error('Incomplete mined log');
  const address=log.address.toLowerCase(),abi=address===hookBuyback?.toLowerCase()?[buybackBurned] as const:d.abi;
  let eventName:string|null=null,args:unknown=null;
  try{const decoded=decodeEventLog({abi,data:log.data,topics:log.topics});eventName=decoded.eventName??null;args=decoded.args;}
  catch(error){if(address===hookBuyback?.toLowerCase())throw error;/* Preserve unknown logs for replay. */}
  await db.query(`INSERT INTO stands_events(deployment_id,chain_id,block_number,block_hash,transaction_hash,log_index,address,event_name,args,topics,data,block_timestamp) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING`,
    [d.deploymentId,d.chainId,String(log.blockNumber),log.blockHash,log.transactionHash,log.logIndex,address,eventName,json(args),json(log.topics),log.data,timestamp===undefined?null:String(timestamp)]);
}
// Existing Hook namespaces already contain the fee and release events. Backfill
// only the missing burn event; the funding row is written atomically after it.
async function hasHookFunding(db:PoolClient,d:Deployment){
  return !!(await db.query('SELECT 1 FROM stands_platform_funding WHERE deployment_id=$1',[d.deploymentId])).rowCount;
}
async function backfillHookBuybacks(db:PoolClient,d:Deployment,release:HookRelease,rpc:PublicClient,cursor:Checkpoint){
  const to=BigInt(cursor.block_number),address=release.addresses.buyback;
  const anchor=await rpc.getBlock({blockNumber:to});
  if(anchor.hash!==cursor.block_hash)throw Error('Chain changed during Hook buyback backfill');
  const {rows}=await db.query<{transaction_hash:Hex;block_number:string;block_hash:Hex;block_timestamp:string|null}>(`
    SELECT DISTINCT transaction_hash,block_number,block_hash,block_timestamp FROM stands_events
    WHERE deployment_id=$1 AND address=$2 AND event_name='BuybackReleased' AND block_number<=$3
    ORDER BY block_number`,[d.deploymentId,release.addresses.hook.toLowerCase(),cursor.block_number]);
  for(const row of rows){
    // A successful execution releases the funds and emits the burn in the
    // same transaction. Read only those receipts; no chain-wide replay.
    const receipt=await rpc.getTransactionReceipt({hash:row.transaction_hash});
    if(receipt.status!=='success'||receipt.blockHash!==row.block_hash||receipt.blockNumber!==BigInt(row.block_number)||row.block_timestamp===null){
      throw Error('Hook buyback receipt does not match the indexed release');
    }
    const logs=receipt.logs.filter(log=>log.address.toLowerCase()===address.toLowerCase()&&log.topics[0]===buybackBurnedTopic);
    if(!logs.length)throw Error('Hook buyback release has no execution event');
    for(const log of logs)await writeEvent(db,d,log,BigInt(row.block_timestamp),address);
  }
  await processFunding(db,d.deploymentId,to,anchor.timestamp,{vault:release.addresses.hook,buyback:address,custom:true});
  if((await rpc.getBlock({blockNumber:to})).hash!==cursor.block_hash)throw Error('Chain changed before Hook buyback backfill commit');
}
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
    let previous:Checkpoint|undefined = rows[0];
    const release=hookReleaseForDeployment(d),custom=!!release,projectsLaunches=isStandsDeployment(d)||custom;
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
          if(release&&!await hasHookFunding(db,d))await backfillHookBuybacks(db,d,release,rpc,previous);
          await processReadModel(db,d,BigInt(previous.block_number),canonical.timestamp,rpc);
          await db.query('COMMIT');
        } catch (error) { await db.query('ROLLBACK'); throw error; }
      }
    }
    if(previous&&release&&!await hasHookFunding(db,d)){
      await db.query('BEGIN');
      try{await backfillHookBuybacks(db,d,release,rpc,previous);await db.query('COMMIT');}
      catch(error){await db.query('ROLLBACK');throw error;}
    }
    if(previous&&projectsLaunches){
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
    const {blocks,logs:rangeLogs,endBlock:last}=await scanCanonicalRange({
      from,to:end,previous:previous?{hash:previous.block_hash}:null,
      readBlock:number=>rpc.getBlock({blockNumber:number}),
      readLogs:async()=>{
      const manager=stands.addresses.manager.toLowerCase();
      const scopeManager=projectsLaunches&&d.addresses.some(address=>address.toLowerCase()===manager);
      const coreAddresses=scopeManager?d.addresses.filter(address=>address.toLowerCase()!==manager):d.addresses;
      const rangeLogs:Log[]=await rpc.getLogs({address:coreAddresses,fromBlock:from,toBlock:end});
      if(release)rangeLogs.push(...await rpc.getLogs({address:release.addresses.buyback,event:buybackBurned,strict:true,fromBlock:from,toBlock:end}));
      if(!d.factoryAddress)return rangeLogs;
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
      // Filter at the RPC so unrelated pools cannot exhaust its log limit.
      // Include new pools in this batch because first-buy swaps precede LaunchCreated.
      if (scopeManager) {
        const ids=[...poolIds] as Hex[];
        for(let i=0;i<ids.length;i+=100) {
          const batchIds=ids.slice(i,i+100);
          const address=stands.addresses.manager;
          if (custom) {
            const args={id:batchIds};
            rangeLogs.push(...await rpc.getLogs({address,event:initialize,args,fromBlock:from,toBlock:end}));
            rangeLogs.push(...await rpc.getLogs({address,event:swap,args,fromBlock:from,toBlock:end}));
          } else {
            const logs=await rpc.request({method:'eth_getLogs',params:[{
              address,fromBlock:numberToHex(from),toBlock:numberToHex(end),topics:[null,batchIds],
            }]});
            rangeLogs.push(...logs.map(log=>formatLog(log)));
          }
        }
      }
      const core=new Set(d.addresses.map(a=>a.toLowerCase()));
      const dynamic=[...discovered].filter(a=>!core.has(a)) as Address[];
      // Scan newly discovered addresses over the entire batch, including mint logs before LaunchCreated.
      for(let i=0;i<dynamic.length;i+=100)rangeLogs.push(...await rpc.getLogs({address:dynamic.slice(i,i+100),fromBlock:from,toBlock:end}));
      return rangeLogs;
      },
    });
    await db.query('BEGIN');
    try {
      for (const block of blocks) {
        const logs = rangeLogs.filter(log=>log.blockNumber===block.number);
        for(const log of logs)await writeEvent(db,d,log,block.timestamp,release?.addresses.buyback);
        await db.query('INSERT INTO stands_blocks VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [d.deploymentId, String(block.number), block.hash, block.parentHash]);
      }
      await db.query(`INSERT INTO stands_cursors VALUES($1,$2,$3,now()) ON CONFLICT(deployment_id) DO UPDATE SET block_number=$2,block_hash=$3,updated_at=now()`, [d.deploymentId, String(end), last.hash]);
      await processReadModel(db,d,end,last.timestamp,rpc,from);
      if ((await rpc.getBlock({ blockNumber: last.number! })).hash !== last.hash) throw new Error('Chain changed before commit');
      // Retain checkpoints by count, so a large empty range cannot erase its rollback ancestor.
      await db.query('DELETE FROM stands_blocks WHERE deployment_id=$1 AND block_number < (SELECT block_number FROM stands_blocks WHERE deployment_id=$1 ORDER BY block_number DESC OFFSET 127 LIMIT 1)', [d.deploymentId]);
      await db.query('COMMIT');
      return { caughtUp: end >= safe, indexedBlock: String(end) };
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  } finally {
    if (locked) await db.query('SELECT pg_advisory_unlock(hashtext($1))', ['stands:' + d.deploymentId]);
    db.release();
  }
}
