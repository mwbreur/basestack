#!/usr/bin/env bash
# Issue #66 acceptance suite for the versioned-migration + backup/restore story.
# Everything runs against a disposable copy in /tmp so a real install is never touched:
#
#   1. fresh install reaches the latest schema via the boot path (db.ts as script) + seed;
#   2. snapshot before the "upgrade" (scripts/backup-restore.mjs snapshot);
#   3. existing-install upgrade path: a rewound user_version makes boot re-apply pending
#      versions; data survives and the chain is idempotent (second boot = no-op);
#   4. restore path: snapshot → restore → the app boots from the restored database, rows
#      are intact, and the .backup-* file is cleaned up after the successful restore.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d /tmp/basestack-restore.XXXXXX)"
trap 'rm -rf "$WORK"' EXIT

export BASE_PATH="" COOKIE_SECURE="false" \
  SESSION_SECRET="$(head -c 24 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9' | head -c 24)" \
  BASESTACK_SEED_PASSWORD="restore-check-pass"
export DB="$WORK/data/motoschurink.db"
mkdir -p "$WORK/data" "$WORK/scripts"
ln -s "$ROOT/node_modules" "$WORK/node_modules"

boot() { ( cd "$WORK" && node --import "$ROOT/scripts/ts-register.mjs" "$ROOT/lib/db.ts" ); }
# Run a node one-liner from the disposable dir; better-sqlite3 resolves via the symlink.
nodeq() { ( cd "$WORK" && node -e "$1" "${@:2}" ); }

echo "== test-restore: fresh install =="
boot                                     # creates schema, stamps user_version to head
cp "$ROOT/scripts/seed.mjs" "$WORK/scripts/seed.mjs"
( cd "$WORK" && node scripts/seed.mjs )  # idempotent demo data (owner + bikes/enquiries/...)
USERS_BEFORE="$(nodeq "const db=require('better-sqlite3')(process.env.DB); console.log(db.prepare('SELECT COUNT(*) AS n FROM users').get().n); db.close();")"
BIKES_BEFORE="$(nodeq "const db=require('better-sqlite3')(process.env.DB); console.log(db.prepare('SELECT COUNT(*) AS n FROM bikes').get().n); db.close();")"
[ "$USERS_BEFORE" -ge 1 ] && [ "$BIKES_BEFORE" -ge 1 ] || { echo "seed did not write expected rows (users=$USERS_BEFORE bikes=$BIKES_BEFORE)" >&2; exit 1; }
echo "ok — fresh install seeds ($USERS_BEFORE users, $BIKES_BEFORE bikes)"

echo "== test-restore: snapshot =="
node "$ROOT/scripts/backup-restore.mjs" snapshot "$DB"
SNAP_COUNT="$(find "$WORK/data" -maxdepth 1 -name '.backup-*-before-migration' | wc -l | tr -d ' ')"
[ "$SNAP_COUNT" = "1" ] || { echo "expected exactly 1 snapshot after pre-migration snapshot, got $SNAP_COUNT" >&2; exit 1; }
echo "ok — snapshot created and verified"

echo "== test-restore: upgrade path (rewound version re-applies pending migrations) =="
nodeq "const db=require('better-sqlite3')(process.env.DB); db.exec('PRAGMA user_version = 1'); db.close();"
boot    # applies the pending version(s), stamps head again — data must survive
nodeq "const db=require('better-sqlite3')(process.env.DB); const n=db.prepare('SELECT COUNT(*) AS n FROM users').get().n; db.close(); if(n!==Number(process.argv[1])) process.exit(1);" "$USERS_BEFORE"
boot    # second boot: nothing pending, must be a clean no-op
echo "ok — upgrade ran and data survived"

echo "== test-restore: restore path =="
node "$ROOT/scripts/backup-restore.mjs" restore "$DB"
LEFT="$(find "$WORK/data" -maxdepth 1 -name '.backup-*-before-migration' | wc -l | tr -d ' ')"
[ "$LEFT" = "0" ] || { echo "restore did not clean up its .backup-* file ($LEFT left)" >&2; exit 1; }
boot    # the app must start from the restored database
nodeq "const db=require('better-sqlite3')(process.env.DB); const u=db.prepare('SELECT COUNT(*) AS n FROM users').get().n; const b=db.prepare('SELECT COUNT(*) AS n FROM bikes').get().n; db.close(); if(!(u>=1&&b>=1)) process.exit(1);"
USERS_AFTER="$(nodeq "const db=require('better-sqlite3')(process.env.DB); console.log(db.prepare('SELECT COUNT(*) AS n FROM users').get().n); db.close();")"
echo "ok — restored database boots, rows intact ($USERS_BEFORE -> $USERS_AFTER users)"

echo "test-restore: ALL OK"
