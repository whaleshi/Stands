import { setTimeout } from 'node:timers/promises';
import { integer, loadDeployment } from '../server/config';
const deployment = loadDeployment();
const port = integer(process.env.API_PORT, 3001, 1);
let healthy = false;
for (let attempt = 0; attempt < 20; attempt++) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2000) });
    const body = await response.json();
    if (response.ok && body.success && body.data.chainId === deployment.chainId && body.data.deploymentId === deployment.deploymentId) { healthy = true; break; }
  } catch {}
  await setTimeout(1000);
}
if (!healthy) throw new Error('API health check failed; static release was not activated. Inspect PM2 and restore the previous service release.');
