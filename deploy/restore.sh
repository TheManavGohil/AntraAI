#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "$0")/common.sh"
preflight
archive=$(realpath "${1:?Pass encrypted backup}")
identity=$(realpath "${2:?Pass the private age identity file}")
[[ -z "$(compose ps --status running --services web worker renderer)" ]] || { echo 'Stop web/workers before restore.' >&2; exit 1; }
umask 077
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
age -d -i "$identity" -o "$stage/backup.tar" "$archive"
python3 - "$stage/backup.tar" "$stage" <<'VALIDATE'
import sys,tarfile
from pathlib import PurePosixPath
with tarfile.open(sys.argv[1]) as tar:
 for entry in tar:
  path=PurePosixPath(entry.name)
  if path.is_absolute() or '..' in path.parts or not(entry.isfile() or entry.isdir()) or path.parts[0] not in ['objects','database.dump','inventory.json','release-images.json','source-revision.txt']:raise SystemExit('Unexpected backup archive entry')
 tar.extractall(sys.argv[2],filter='data')
VALIDATE
python3 - "$stage" "$DATA_ROOT/objects" <<'VERIFY'
import sys,json,hashlib
from pathlib import Path
stage=Path(sys.argv[1]);dest=Path(sys.argv[2])
if any(p.is_file() for p in dest.rglob('*')):raise SystemExit('Restore requires empty object storage')
manifest=json.loads((stage/'inventory.json').read_text())
expected={f['key'] for f in manifest['files']}
actual={str(p.relative_to(stage/'objects')) for p in (stage/'objects').rglob('*') if p.is_file()}
if expected!=actual:raise SystemExit('Backup object inventory differs')
for item in manifest['files']:
 p=stage/'objects'/item['key']
 with p.open('rb') as stream: digest=hashlib.file_digest(stream,'sha256').hexdigest()
 if p.stat().st_size!=item['bytes'] or digest!=item['sha256']:raise SystemExit('Backup checksum verification failed')
VERIFY
compose up -d --wait db
count=$(compose exec -T db psql -U antraai -d antraai -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
[[ "$count" == 0 ]] || { echo 'Restore requires an empty PostgreSQL database.' >&2; exit 1; }
cp -a "$stage/objects/." "$DATA_ROOT/objects/"
chown -R 1000:1000 "$DATA_ROOT/objects"
compose exec -T db pg_restore -U antraai -d antraai --exit-on-error --single-transaction --no-owner --no-acl < "$stage/database.dump"
compose run --rm --no-deps web node scripts/audit-data.mjs
echo 'Database and object checks passed. Run deploy/antra.sh up after checking the destination environment and hostname.'
