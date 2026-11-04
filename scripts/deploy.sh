#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
source "${DEPLOY_ENV_FILE:-.deploy.env}"
: "${DEPLOY_HOST:?}" "${DEPLOY_USER:?}" "${DEPLOY_PATH:?}"
[[ "$DEPLOY_HOST" =~ ^[a-zA-Z0-9.-]+$ && "$DEPLOY_USER" =~ ^[a-zA-Z0-9_-]+$ && "$DEPLOY_PATH" = /var/www/stands ]] || exit 1
[[ -z "$(git status --porcelain)" ]] || { echo 'Commit changes before deployment'; exit 1; }
SHA="$(git rev-parse HEAD)"
git push origin HEAD:master
SSH_OPTS=(-p "${DEPLOY_PORT:-22}" -o StrictHostKeyChecking=yes)
if [[ -n "${DEPLOY_SSH_KEY:-}" ]]; then SSH_OPTS+=(-i "$DEPLOY_SSH_KEY"); fi
ssh "${SSH_OPTS[@]}" "$DEPLOY_USER@$DEPLOY_HOST" "bash '$DEPLOY_PATH/repo/deploy/server-release.sh' '$SHA'"
