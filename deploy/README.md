# Production deployment

Commit and push master before deployment. The server clones the private repository with a dedicated read-only deploy key, fetches that commit and creates a detached release worktree. No local build artifacts are uploaded.

Dedicated installation: `/var/www/stands`, database `stands_v2`, role `stands_v2_app`, API `127.0.0.1:5210`, Nginx port `18088`, PM2 processes `stands-api`, `stands-indexer`, `stands-keeper`. Other sites and services are not replaced. Nginx credentials are stored only in `/etc/nginx/stands.htpasswd`; runtime secrets in `shared/.env` (0600). For temporary HTTP access by IP, set `AUTH_ALLOW_HTTP_IP=true`. Public URL and `AUTH_APP_ORIGIN` must match. Configure the corresponding X OAuth callback in the developer portal before testing X authorization from the public origin.

Server release command: `bash /var/www/stands/repo/deploy/server-release.sh <40-character commit SHA>`. Node is installed only in `shared/node`, leaving the system runtime intact. Verify `nginx -t`, HTTP basic authentication, `/api/health`, PM2 status and logs after deployment. Build or validation failures occur before switching the release symlink.

PM2 is managed as user `light`; `pm2 save` persists the complete process list for the existing startup service. Only the three `stands-*` processes are gracefully stopped and recreated on deployment so PM2 cannot retain a previous release path. Frontend assets are served by Nginx. Inspect with `pm2 status` and `pm2 logs stands-api` (or `stands-indexer`, `stands-keeper`). Dedicated Node is selected with `STANDS_NODE_BINARY`.

RPC failover: configure comma-separated `RPC_URLS` and optionally `KEEPER_RPC_URLS` in `shared/.env`. `RPC_MIN_INTERVAL_MS` defaults to 250 ms per process, with one request in flight; 429/transport/5xx failures cool the endpoint for 30 seconds, increasing up to four minutes on repeated failures. Every endpoint must match the configured chain and genesis before use. Reverts remain application errors. The indexer retains its pool across batches and pauses between catch-up ranges. If every node is cooling down, services back off instead of flooding the endpoints.

The Stands repository deploy key stays on the server at `/home/light/.ssh/stands_github_v2`; GitHub SSH is reached on `ssh.github.com:443`, avoiding the failing port-22 authentication route. The key is read-only and scoped to this repository.

Deployments replace Keeper and indexer first and the API last, starting each replacement immediately. The API remains available while background services drain. A single API instance still has a short restart interval; health checks verify recovery before deployment completes. Git fetch retries transient GitHub authentication/transport failures.

Index catch-up uses event ranges and sparse canonical checkpoints instead of fetching every empty block. `INDEXER_BLOCK_CHUNK` and `KEEPER_BLOCK_CHUNK` default to 1000. The indexer immediately continues while behind and uses its regular poll interval once caught up. It retains 128 checkpoints by count for rollback across empty ranges; event timestamps and hashes are checked against their own block headers, and the range anchor is checked before commit. Existing cursors, canonical events and signed Keeper jobs are retained during upgrades.
