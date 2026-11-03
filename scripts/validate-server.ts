import { loadDeployment } from '../server/config';
const deployment = loadDeployment();
if (!process.env.INDEXER_DATABASE_URL) throw new Error('INDEXER_DATABASE_URL is required');
console.log('Server configuration valid for chain', deployment.chainId);
