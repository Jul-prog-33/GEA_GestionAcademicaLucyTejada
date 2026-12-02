#!/bin/sh
set -eu
umask 077
dir=${BACKUP_DIR:-/backups}
mkdir -p "$dir"

backup() (
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  final="$dir/gea-$stamp.dump"
  temp=$(mktemp "$dir/.gea-XXXXXXXX")
  trap 'rm -f "$temp"' EXIT HUP INT TERM
  pg_dump --format=custom --no-owner --file="$temp" || exit 1
  pg_restore --list "$temp" >/dev/null || exit 1
  mv "$temp" "$final" || exit 1
  trap - EXIT HUP INT TERM
  find "$dir" -type f -name 'gea-*.dump' -mtime +14 -delete
  printf '{"event":"backup_completed","archive":"%s"}\n' "$final"
)

if [ "${1:-}" = "--daily" ]; then
  while :; do
    inicio=$(date +%s)
    if (backup); then
      restante=$((inicio + 86400 - $(date +%s)))
      sleep "$((restante > 0 ? restante : 1))"
    else
      sleep 300
    fi
  done
else
  backup
fi
