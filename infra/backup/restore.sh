#!/bin/sh
set -eu
if [ "$#" -ne 2 ]; then
  echo 'Usage: restore.sh /path/gea-backup.dump new_database_name' >&2
  exit 2
fi
archive=$1
target=$2
case "$target" in
  ''|*[!a-zA-Z0-9_]*) echo 'Invalid target database name' >&2; exit 2 ;;
esac
if [ "$target" = "${PGDATABASE:-gea}" ]; then
  echo 'Choose a fresh restore database' >&2
  exit 2
fi
pg_restore --list "$archive" >/dev/null
createdb -- "$target"
psql -X -v ON_ERROR_STOP=1 --dbname="$target" <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'gea_worker') THEN CREATE ROLE gea_worker NOLOGIN; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'gea_runtime') THEN CREATE ROLE gea_runtime NOLOGIN; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'gea_reporter') THEN CREATE ROLE gea_reporter NOLOGIN; END IF;
END;
$$;
SQL
pg_restore --exit-on-error --single-transaction --no-owner --dbname="$target" "$archive"
psql -X -v ON_ERROR_STOP=1 --dbname="$target" -c 'SELECT count(*) FROM pgmigrations'
printf '{"event":"restore_completed","database":"%s"}\n' "$target"
