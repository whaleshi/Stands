const path = require('node:path');
const cwd = process.env.STANDS_APP_ROOT || __dirname;
const common = { cwd, exec_mode: 'fork', interpreter: process.env.STANDS_NODE_BINARY || process.execPath, autorestart: true, restart_delay: 5000,
  kill_timeout: 30000, max_memory_restart: '512M', env: { NODE_ENV: 'production' } };
module.exports = { apps: [
  { ...common, name: 'stands-api', script: path.join(cwd, 'node_modules/tsx/dist/cli.mjs'), args: 'server/api.ts', instances: 1,
    env: { ...common.env, STANDS_KLEOS_SNAPSHOT_FILE: process.env.STANDS_KLEOS_SNAPSHOT_FILE
      || (process.env.STANDS_APP_ROOT ? path.resolve(cwd, '..', 'shared', 'kleos-market.json') : '') } },
  { ...common, name: 'stands-indexer', script: path.join(cwd, 'node_modules/tsx/dist/cli.mjs'), args: 'indexer/run.ts', instances: 1 },
  { ...common, name: 'stands-keeper', script: path.join(cwd, 'keeper/start.mjs'), instances: 1 },
] };
