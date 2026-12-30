#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "$0")/common.sh"
preflight
command=${1:-help}
shift || true
case "$command" in
 build) compose build web ;;
 pull) compose pull web worker db proxy ;;
 up)
  compose up -d --wait db
  compose run --rm --no-deps web node scripts/migrate.mjs
  compose up -d web worker proxy
  ;;
 provision)
  compose up -d --wait db
  compose run --rm --no-deps web node scripts/download-books.mjs
  compose run --rm --no-deps web node scripts/import-books.mjs
  ;;
 import-local)
  source_dir=$(realpath "${1:?Pass the private local export directory}")
  [[ -f "$source_dir/export.json" && -f "$source_dir/legacy.sqlite" ]] || exit 1
  [[ -z "$(compose ps --status running --services web worker renderer)" ]] || { echo 'Stop web and workers before import.' >&2; exit 1; }
  python3 - "$DATA_ROOT/objects" <<'EMPTY'
import sys
from pathlib import Path
if any(p.is_file() for p in Path(sys.argv[1]).rglob('*')):raise SystemExit('Import requires empty object storage')
EMPTY
  cp -a "$source_dir/objects/." "$DATA_ROOT/objects/"
  chown -R 1000:1000 "$DATA_ROOT/objects"
  compose up -d --wait db
  compose run --rm --no-deps web node scripts/migrate.mjs
  compose run --rm --no-deps --user 0 -v "$source_dir:/import:ro" web node scripts/import-sqlite.mjs /import/legacy.sqlite
  compose run --rm --no-deps web node scripts/audit-data.mjs
  ;;
 invite) compose run --rm --no-deps web node scripts/invite.mjs "$@" ;;
 audit) compose run --rm --no-deps web node scripts/audit-data.mjs ;;
 backup) exec "$REPO/deploy/backup.sh" "$@" ;;
 restore) exec "$REPO/deploy/restore.sh" "$@" ;;
 stop) compose --profile render stop web worker renderer proxy ;;
 status) compose ps ;;
 logs) compose logs --tail 100 "${1:-web}" ;;
 *) echo 'Usage: deploy/antra.sh build|pull|provision|import-local DIR|up|invite ARGS|audit|backup FILE.age|restore FILE.age KEYFILE|stop|status|logs [SERVICE]' ;;
esac
