import { setTimeout } from 'node:timers/promises';
import { customLaunchDeployment, integer, loadDeployment, type Deployment } from '../server/config';
import { createPool } from '../server/db';
import { createRpc, indexOnce } from './engine';
const deployment = loadDeployment(), pool = createPool();
const confirmations = integer(process.env.INDEXER_CONFIRMATIONS, 6, 1);
const chunk = integer(process.env.INDEXER_BLOCK_CHUNK, 1000, 1);
const interval = integer(process.env.INDEXER_POLL_INTERVAL_MS, 2000, 100);
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stopping = true; });
async function run(deployment:Deployment) {
  const rpc = createRpc(deployment);
  let failures = 0;
  do {
    try {
      const started=Date.now();
      const progress = await indexOnce(pool, deployment, confirmations, chunk, rpc);
      failures = 0;
      console.log(JSON.stringify({ deploymentId: deployment.deploymentId, ...progress, cycleMs:Date.now()-started }));
      if (process.argv.includes('--once')) break;
      await setTimeout(progress.caughtUp?interval:50);
    } catch (error) {
      console.error('Index batch failed:', deployment.deploymentId, error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, '[RPC]') : 'unknown');
      if (process.argv.includes('--once')) throw error;
      await setTimeout(Math.min(60000, interval * 2 ** Math.min(++failures, 5)));
    }
  } while (!stopping);
}
try {
  const custom = customLaunchDeployment(deployment);
  await Promise.all(custom ? [run(deployment),run(custom)] : [run(deployment)]);
} finally { await pool.end(); }
