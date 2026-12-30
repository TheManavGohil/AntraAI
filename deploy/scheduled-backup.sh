#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "$0")/common.sh"
destination=$(value BACKUP_DIR)
[[ "$destination" == /* && "$destination" != / ]] || { echo 'Set an absolute BACKUP_DIR.' >&2; exit 1; }
umask 077
mkdir -p "$destination"
exec "$REPO/deploy/backup.sh" "$destination/antraai-$(date -u +%Y%m%dT%H%M%SZ).age"
