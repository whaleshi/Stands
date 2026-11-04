#!/usr/bin/env bash
set -euo pipefail
BASE=/var/www/stands
: "${1:?Pass a committed Git SHA}"
SHA="$1"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || exit 1
export GIT_SSH_COMMAND='ssh -p 443 -o Hostname=ssh.github.com -i /home/light/.ssh/stands_github_v2 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes'
exec 9>"$BASE/shared/deploy.lock"
flock -n 9 || { echo 'Stands deployment already running'; exit 1; }
for attempt in 1 2 3 4 5; do
  if git -C "$BASE/repo" fetch origin master; then break; fi
  if [[ "$attempt" == 5 ]]; then exit 1; fi
  sleep "$((attempt * 2))"
done
test "$(git -C "$BASE/repo" rev-parse origin/master)" = "$SHA"
RELEASE="$BASE/releases/$SHA"
if [[ ! -d "$RELEASE" ]]; then git -C "$BASE/repo" worktree add --detach "$RELEASE" "$SHA"; fi
cd "$RELEASE"
ln -sfn "$BASE/shared/.env" .env
export PATH="$BASE/shared/node/bin:$PATH"
export npm_config_cache="$BASE/shared/npm-cache"
npm ci --no-audit --no-fund
npm run typecheck:server
# Bound the build heap so this shared host retains memory for its other projects.
NODE_OPTIONS="--max-old-space-size=2048" npm run build
npm run indexer:migrate
node_modules/.bin/tsx scripts/validate-server.ts
ln -sfn "$RELEASE" "$BASE/current-next"
mv -Tf "$BASE/current-next" "$BASE/current"
sudo -n install -m 0644 deploy/nginx.conf /etc/nginx/sites-available/stands
sudo -n ln -sfn /etc/nginx/sites-available/stands /etc/nginx/sites-enabled/stands
sudo -n nginx -t
sudo -n install -m 0755 deploy/certbot-stands-reload.sh /etc/letsencrypt/renewal-hooks/deploy/stands-nginx-reload
# Stop legacy Stands units before PM2 starts, especially the signing Keeper.
for service in api indexer keeper; do
  if systemctl cat "stands-$service.service" >/dev/null 2>&1; then
    sudo -n systemctl disable --now "stands-$service.service"
  fi
done
export STANDS_APP_ROOT="$BASE/current"
export STANDS_NODE_BINARY="$BASE/shared/node/bin/node"
# PM2 retains pm_exec_path/cwd on reload, even when the ecosystem file changes.
# Recreate only our three processes after graceful shutdown; persisted Keeper state stays intact.
for app in stands-keeper stands-indexer stands-api; do
  if pm2 describe "$app" >/dev/null 2>&1; then pm2 delete "$app"; fi
  pm2 start ecosystem.config.cjs --only "$app" --update-env
done
pm2 save
sudo -n systemctl reload nginx
curl --fail --retry 10 --retry-delay 2 --retry-connrefused http://127.0.0.1:5210/api/health
printf 'Stands deployed from Git commit %s\n' "$SHA"
