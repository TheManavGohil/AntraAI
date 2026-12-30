#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname "$0")/common.sh"
preflight
output=$(realpath -m "${1:?Pass a new destination ending in .age}")
[[ "$output" == *.age && ! -e "$output" ]] || { echo 'Choose a new .age output file.' >&2; exit 1; }
recipient=$(value BACKUP_RECIPIENT)
[[ -n "$recipient" ]] || { echo 'Set BACKUP_RECIPIENT to your public age recipient.' >&2; exit 1; }
command -v age >/dev/null
umask 077
stage=$(mktemp -d)
mapfile -t active < <(compose ps --status running --services)
cleanup(){ rm -rf -- "$stage"; if ((${#active[@]}));then compose start "${active[@]}" >/dev/null;fi; }
trap cleanup EXIT
compose --profile render stop web worker renderer
compose exec -T db pg_dump -U antraai -d antraai --format=custom --no-owner --no-acl > "$stage/database.dump"
compose run --rm --no-deps web node scripts/object-inventory.mjs /state/objects > "$stage/inventory.json"
compose images --format json > "$stage/release-images.json"
git -C "$REPO" rev-parse HEAD > "$stage/source-revision.txt" 2>/dev/null || printf "unknown\n" > "$stage/source-revision.txt"
# Include durable objects only; PostgreSQL is captured by its consistent logical dump.
tar -C "$stage" -cf - database.dump inventory.json release-images.json source-revision.txt -C "$DATA_ROOT" objects | age -r "$recipient" -o "$output.partial"
mv -- "$output.partial" "$output"
echo "Encrypted backup created: $output"
echo 'Copy it outside the VM and outside the Azure student subscription.'
