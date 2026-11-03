#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
TARGET="${1:-all}"
case "$TARGET" in web|indexer|all) ;; *) echo 'Use web, indexer or all'; exit 1;; esac
source "${DEPLOY_ENV_FILE:-.deploy.env}"
: "${DEPLOY_HOST:?}" "${DEPLOY_USER:?}" "${DEPLOY_PATH:?}"
# Restrict remote shell interpolation; never print credentials or source server secrets.
[[ "$DEPLOY_HOST" =~ ^[a-zA-Z0-9.-]+$ && "$DEPLOY_USER" =~ ^[a-zA-Z0-9_-]+$ && "$DEPLOY_PATH" =~ ^/[a-zA-Z0-9/_-]+$ ]] || exit 1
[[ "$DEPLOY_PATH" != / && "$DEPLOY_PATH" != /var && "$DEPLOY_PATH" != /var/www ]] || exit 1
PORT="${DEPLOY_PORT:-22}"
[[ "$PORT" =~ ^[0-9]+$ ]] || exit 1
SSH_OPTS=(-p "$PORT" -o StrictHostKeyChecking=yes)
if [[ -n "${DEPLOY_SSH_KEY:-}" ]]; then SSH_OPTS+=(-i "$DEPLOY_SSH_KEY"); fi
npm test
npm run test:integration
npm run typecheck:server
VITE_DATA_MODE=live npm run build
RELEASE="$(date -u +%Y%m%d%H%M%S)-$$"
DEST="$DEPLOY_PATH/releases/$RELEASE"
ssh "${SSH_OPTS[@]}" "$DEPLOY_USER@$DEPLOY_HOST" "mkdir -p '$DEST' '$DEPLOY_PATH/shared'"
# Explicit allowlist: no env files, credentials, local account state or ayoo sources.
tar -czf - package.json package-lock.json tsconfig.server.json src server indexer scripts ecosystem.config.cjs contracts/deployment.json contracts/elysium.json contracts/abi contracts/abi-manifest.json dist |
  ssh "${SSH_OPTS[@]}" "$DEPLOY_USER@$DEPLOY_HOST" "tar -xzf - -C '$DEST'"
ssh "${SSH_OPTS[@]}" "$DEPLOY_USER@$DEPLOY_HOST" "bash -s -- '$DEPLOY_PATH' '$RELEASE' '$TARGET'" <<'REMOTE'
set -euo pipefail
BASE="$1"; RELEASE="$2"; TARGET="$3"
cd "$BASE/releases/$RELEASE"
exec 9>"$BASE/shared/deploy.lock"
flock -n 9 || { echo 'A deployment is already running'; exit 1; }
test -f "$BASE/shared/.env"
ln -s "$BASE/shared/.env" .env
npm ci --no-audit --no-fund
npm run typecheck:server
node_modules/.bin/tsx scripts/validate-server.ts
# Existing services continue running until all source/config checks pass.
npm run indexer:migrate
case "$TARGET" in
 web) pm2 startOrReload ecosystem.config.cjs --only stands-api --update-env ;;
 indexer) pm2 startOrReload ecosystem.config.cjs --only stands-indexer --update-env ;;
 all) pm2 startOrReload ecosystem.config.cjs --update-env ;;
esac
if [[ "$TARGET" != indexer ]]; then
  node_modules/.bin/tsx scripts/check-health.ts
  ln -s "releases/$RELEASE" "$BASE/current-next-$RELEASE"
  mv -Tf "$BASE/current-next-$RELEASE" "$BASE/current"
fi
pm2 save
REMOTE
printf 'Deployed %s release %s\n' "$TARGET" "$RELEASE"
