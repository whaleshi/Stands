#!/usr/bin/env bash
set -euo pipefail
case " ${RENEWED_DOMAINS:-} " in
  *" stands.social "*) /usr/sbin/nginx -t && /usr/bin/systemctl reload nginx ;;
esac
