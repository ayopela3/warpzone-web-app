#!/bin/bash
# Applies schema.sql and every Prisma migration in prisma/migrations/ to the
# REMOTE (production) D1 database, in chronological order. This is the
# --remote counterpart of init-local-db.sh, run by the deploy workflow
# (.github/workflows/deploy.yml) before `npm run deploy`.
#
# Safe to re-run: a migration that's already applied fails on "duplicate
# column"/"already exists" and is reported as skipped rather than aborting
# the rest of the run — same contract as init-local-db.sh. This only works
# because every migration in this repo is written to be re-runnable (see
# .claude/skills/d1-migration); a migration that isn't (a DROP, a data
# rewrite, a column rename) must not rely on this script to be safe, and
# should get a written rollback plan and manual review per that skill.
set -uo pipefail

LOG_FILE="$(mktemp)"
trap 'rm -f "$LOG_FILE"' EXIT

echo "Applying schema.sql to remote DB..."
npx wrangler d1 execute DB --remote --file=./schema.sql || true

for migration_dir in $(ls prisma/migrations | sort); do
  file="prisma/migrations/${migration_dir}/migration.sql"
  if [ -f "$file" ]; then
    # Skip migrations that are comments/whitespace only (documented no-ops);
    # wrangler errors with "No SQL statements detected" on these.
    if [ -z "$(grep -v '^[[:space:]]*\(--.*\)\?$' "$file")" ]; then
      echo "Skipping no-op migration: ${migration_dir}"
      continue
    fi
    echo "Applying migration: ${migration_dir}"
    if ! npx wrangler d1 execute DB --remote --file="$file" > "$LOG_FILE" 2>&1; then
      if grep -qiE "duplicate column|already exists|no such column|no sql statements detected" "$LOG_FILE"; then
        echo "  already applied, skipping"
      else
        echo "  FAILED:"
        cat "$LOG_FILE"
        exit 1
      fi
    fi
  fi
done

echo "Remote D1 database migrated."
