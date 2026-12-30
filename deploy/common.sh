#!/usr/bin/env bash
set -Eeuo pipefail
REPO=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
ENV_FILE=${ANTRAAI_ENV_FILE:-$REPO/deploy/production.env}
ENV_FILE=$(realpath -m "$ENV_FILE")
export ANTRAAI_ENV_FILE="$ENV_FILE"
value() { python3 - "$ENV_FILE" "$1" <<'ENV'
import sys
from pathlib import Path
for line in Path(sys.argv[1]).read_text().splitlines():
 line=line.strip()
 if not line or line.startswith('#') or '=' not in line:continue
 k,v=line.split('=',1)
 if k.strip()==sys.argv[2]:print(v.strip().strip('\"\''));break
ENV
}
compose() { docker compose --project-directory "$REPO" --env-file "$ENV_FILE" -f "$REPO/compose.yaml" "$@"; }
preflight() {
 DATA_ROOT=$(value DATA_ROOT)
 [[ "$DATA_ROOT" = /* && "$DATA_ROOT" != / ]] || { echo 'DATA_ROOT must be an absolute dedicated data directory.' >&2; exit 1; }
 if [[ ${ANTRAAI_ALLOW_DIRECTORY_DATA:-0} != 1 ]]; then mountpoint -q "$DATA_ROOT" || { echo 'Data disk is not mounted. Refusing to start with an empty OS-disk directory.' >&2; exit 1; }; fi
 [[ -f "$DATA_ROOT/.antraai-data" ]] || { echo 'Initialize the data disk first.' >&2; exit 1; }
 [[ "$(cat "$DATA_ROOT/.antraai-data")" == antraai-data-v1 ]] || exit 1
 export DATA_ROOT
}
