#!/usr/bin/env bash
# Backup and restore drill (12/29) on a throwaway local Postgres: play on database A, back it up, restore into an
# empty database B, start the game on B and check the same player signs in with the same progress.
# Needs the postgres server binaries (initdb/pg_ctl). Run: bash e2e/backup-drill.sh
set -euo pipefail
BIN=$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)
DIR=$(mktemp -d /tmp/wm-drill.XXXX); PGPORT=5499; GPORT=2591
chown postgres "$DIR" 2>/dev/null || true
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
as_pg "$BIN/initdb -D $DIR/data -A trust -U postgres >/dev/null"
as_pg "$BIN/pg_ctl -D $DIR/data -o '-p $PGPORT -k $DIR' -l $DIR/log start >/dev/null"
cleanup() { pkill -f "PORT=$GPORT" 2>/dev/null || true; kill "${SRV:-0}" 2>/dev/null || true; as_pg "$BIN/pg_ctl -D $DIR/data stop -m fast >/dev/null" || true; }
trap cleanup EXIT
U="postgresql://postgres@127.0.0.1:$PGPORT"
psql "$U/postgres" -qc "create database a" -c "create database b"
start() { REPO=postgres RUN_MIGRATIONS=1 DATABASE_URL="$U/$1" PORT=$GPORT npx tsx packages/server/src/index.ts >"$DIR/srv-$1.log" 2>&1 & SRV=$!
  for _ in $(seq 60); do curl -sf "http://127.0.0.1:$GPORT/api/health" >/dev/null && return; sleep 0.5; done; cat "$DIR/srv-$1.log"; exit 1; }
api() { curl -sf -X "$1" "http://127.0.0.1:$GPORT$2" -H 'content-type: application/json' ${TOK:+-H "authorization: Bearer $TOK"} ${3:+-d "$3"}; }

start a
G=$(api POST /api/guest '{}'); TOK=$(node -pe 'JSON.parse(process.argv[1]).token' "$G")
api POST /api/placement '{"learning":"en","band":"A2"}' >/dev/null
api POST /api/settings '{"chatFreeText":false}' >/dev/null
BEFORE=$(api GET /api/me | node -pe 'const m=JSON.parse(require("fs").readFileSync(0));JSON.stringify({id:m.userId??m.id,name:m.name,bands:m.bands,settings:m.settings})')
kill $SRV; wait $SRV 2>/dev/null || true

DATABASE_URL="$U/a" scripts/backup-db.sh "$DIR/backups"
DATABASE_URL="$U/b" scripts/restore-db.sh "$DIR"/backups/*.dump
if DATABASE_URL="$U/b" scripts/restore-db.sh "$DIR"/backups/*.dump 2>/dev/null; then echo "not ok - restore over a non-empty database was allowed"; exit 1; fi
echo "  ok - restore refuses a database that already has game tables"

start b
AFTER=$(api GET /api/me | node -pe 'const m=JSON.parse(require("fs").readFileSync(0));JSON.stringify({id:m.userId??m.id,name:m.name,bands:m.bands,settings:m.settings})')
kill $SRV; wait $SRV 2>/dev/null || true
echo "  before: $BEFORE"; echo "  after:  $AFTER"
[ "$BEFORE" = "$AFTER" ] && echo "  ok - the same player signs in on the restored database with the same progress" || { echo "  not ok - progress differs"; exit 1; }
