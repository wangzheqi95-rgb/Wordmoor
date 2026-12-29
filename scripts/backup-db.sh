#!/usr/bin/env bash
# Back up the game database to a file (12/29). Supabase's free plan keeps no downloadable backups, so run this
# regularly (by hand, or from a scheduled job) and keep the files somewhere safe — they hold every player's data.
#   DATABASE_URL='postgresql://…' scripts/backup-db.sh [out-dir]      → out-dir/wordmoor-YYYYmmdd-HHMMSS.dump
# Needs pg_dump 15+ (same major version as the server or newer). Restore with scripts/restore-db.sh.
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL (Supabase: Session pooler connection string)}"
out="${1:-backups}"; mkdir -p "$out"
file="$out/wordmoor-$(date -u +%Y%m%d-%H%M%S).dump"
# only the game's own tables (public schema); no owners or grants, so it restores into any fresh project
pg_dump "$DATABASE_URL" --format=custom --schema=public --no-owner --no-privileges --file="$file"
pg_restore --list "$file" >/dev/null   # the file is readable
echo "$file ($(du -h "$file" | cut -f1))"
