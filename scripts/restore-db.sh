#!/usr/bin/env bash
# Restore a backup made by scripts/backup-db.sh into an EMPTY database (a new Supabase project, or a local one).
#   DATABASE_URL='postgresql://…' scripts/restore-db.sh backups/wordmoor-….dump
# Refuses to run if the target already has a users table, so a live database is never overwritten by mistake.
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL of the EMPTY target database}"
file="${1:?backup file}"
if [ "$(psql "$DATABASE_URL" -tAc "select to_regclass('public.users') is not null")" = "t" ]; then
  echo "target already has game tables: restore only into an empty database" >&2; exit 1
fi
# every new database already has the public schema: skip that one entry, restore the rest
list=$(mktemp); trap 'rm -f "$list"' EXIT
pg_restore --list "$file" | grep -v ' SCHEMA - public ' > "$list"
pg_restore --dbname="$DATABASE_URL" --no-owner --no-privileges --exit-on-error --use-list="$list" "$file"
psql "$DATABASE_URL" -tAc "select 'users: ' || count(*) from users"
