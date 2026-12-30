#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "$0")/common.sh"
[[ $EUID == 0 ]] || { echo 'Run with sudo on the deployment host.' >&2; exit 1; }
[[ -f "$ENV_FILE" ]] || { cp "$REPO/deploy/production.env.example" "$ENV_FILE"; chmod 600 "$ENV_FILE"; echo 'Created production.env. Set DATA_ROOT, APP_HOST and APP_ORIGIN, then rerun.'; exit 0; }
DATA_ROOT=$(value DATA_ROOT)
[[ "$DATA_ROOT" == /* && "$DATA_ROOT" != / ]] || exit 1
if [[ ${ANTRAAI_ALLOW_DIRECTORY_DATA:-0} != 1 ]];then mountpoint -q "$DATA_ROOT" || { echo 'Mount the dedicated data disk before initialization.' >&2; exit 1; };fi
mkdir -p "$DATA_ROOT/objects" "$DATA_ROOT/cache" "$DATA_ROOT/postgres" "$DATA_ROOT/proxy"
chown 1000:1000 "$DATA_ROOT/objects" "$DATA_ROOT/cache"
chmod 750 "$DATA_ROOT/objects" "$DATA_ROOT/cache" "$DATA_ROOT/postgres"
python3 - "$ENV_FILE" "$DATA_ROOT" <<'INIT'
import sys,secrets,os,re
from pathlib import Path
p=Path(sys.argv[1]);s=p.read_text()
for key in ['POSTGRES_PASSWORD','AUTH_SECRET']:
 s=re.sub(r'^'+key+r'=\s*$',lambda _:key+'='+secrets.token_hex(32),s,flags=re.M)
p.write_text(s);os.chmod(p,0o600)
marker=Path(sys.argv[2])/'.antraai-data'
if marker.exists() and marker.read_text().strip()!='antraai-data-v1':raise SystemExit('Unknown data marker; refusing to replace it')
marker.write_text('antraai-data-v1\n')
INIT
echo 'Data directories initialized; existing secrets preserved. Edit provider keys and hostname in the private environment file.'
