import { setTimeout } from 'node:timers/promises';
import { integer, loadDeployment } from '../server/config';
import { createPool } from '../server/db';
import { indexOnce } from './engine';
const deployment = loadDeployment(), pool = createPool();
const confirmations = integer(process.env.INDEXER_CONFIRMATIONS, 6, 1);
const chunk = integer(process.env.INDEXER_BLOCK_CHUNK, 100, 1);
const interval = integer(process.env.INDEXER_POLL_INTERVAL_MS, 2000, 100);
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stopping = true; });
try {
  do {
    try {
      const progress = await indexOnce(pool, deployment, confirmations, chunk);
      console.log(JSON.stringify({ deploymentId: deployment.deploymentId, ...progress }));
      if (process.argv.includes('--once')) break;
      if (progress.caughtUp) await setTimeout(interval);
    } catch (error) {
      console.error('Index batch failed:', error instanceof Error ? error.message.replace(/https?:\/\/\S+/g, '[RPC]') : 'unknown');
      if (process.argv.includes('--once')) throw error;
      await setTimeout(interval);
    }
  } while (!stopping);
} finally { await pool.end(); }
