#!/usr/bin/env bash
set -euo pipefail
BASE=/var/www/stands
: "${1:?Pass a committed Git SHA}"
SHA="$1"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || exit 1
export GIT_SSH_COMMAND='ssh -i /home/light/.ssh/stands_deploy -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes'
exec 9>"$BASE/shared/deploy.lock"
flock -n 9 || { echo 'Stands deployment already running'; exit 1; }
git -C "$BASE/repo" fetch origin master
test "$(git -C "$BASE/repo" rev-parse origin/master)" = "$SHA"
RELEASE="$BASE/releases/$SHA"
if [[ ! -d "$RELEASE" ]]; then git -C "$BASE/repo" worktree add --detach "$RELEASE" "$SHA"; fi
cd "$RELEASE"
ln -sfn "$BASE/shared/.env" .env
export PATH="$BASE/shared/node/bin:$PATH"
export npm_config_cache="$BASE/shared/npm-cache"
npm ci --no-audit --no-fund
npm run typecheck:server
npm run build
npm run indexer:migrate
node_modules/.bin/tsx scripts/validate-server.ts
ln -sfn "$RELEASE" "$BASE/current-next"
mv -Tf "$BASE/current-next" "$BASE/current"
for service in api indexer keeper; do sudo -n install -m 0644 "deploy/stands-$service.service" "/etc/systemd/system/stands-$service.service"; done
sudo -n install -m 0644 deploy/nginx.conf /etc/nginx/sites-available/stands
sudo -n ln -sfn /etc/nginx/sites-available/stands /etc/nginx/sites-enabled/stands
sudo -n nginx -t
sudo -n systemctl daemon-reload
sudo -n systemctl enable stands-api stands-indexer stands-keeper
sudo -n systemctl restart stands-api stands-indexer stands-keeper
sudo -n systemctl reload nginx
systemctl is-active stands-api stands-indexer stands-keeper nginx
printf 'Stands deployed from Git commit %s\n' "$SHA"
