# Production deployment

Commit and push master before deployment. The server clones the private repository with a dedicated read-only deploy key, fetches that commit and creates a detached release worktree. No local build artifacts are uploaded.

Dedicated installation: `/var/www/stands`, database `stands_v2`, role `stands_app`, API `127.0.0.1:5210`, Nginx port `18088`, systemd services `stands-api`, `stands-indexer`, `stands-keeper`. Other sites and services are not replaced. Nginx credentials are stored only in `/etc/nginx/stands.htpasswd`; runtime secrets in `shared/.env` (0600). Public URL and `AUTH_APP_ORIGIN` must match. Configure the corresponding X OAuth callback in the developer portal before testing X authorization from the public origin.

Server release command: `bash /var/www/stands/repo/deploy/server-release.sh <40-character commit SHA>`. Node is installed only in `shared/node`, leaving the system runtime intact. Verify `nginx -t`, HTTP basic authentication, `/api/health`, unit status and logs after deployment. Build or validation failures occur before switching the release symlink.
