#!/bin/bash
# Initializes the local D1 database: applies the schema baseline, then every
# Prisma migration in prisma/migrations/, in chronological order.
#
# Safe to re-run against a partially-initialized DB: a migration that is
# already applied fails on "duplicate column"/"already exists" and is
# reported as skipped rather than aborting the rest of the run.
#
# This replaced a hardcoded two-file list that silently fell out of sync
# with prisma/migrations/ and left local D1 copies missing columns
# (e.g. products.featured) that only the full migration set adds.
set -uo pipefail

LOG_FILE="$(mktemp)"
trap 'rm -f "$LOG_FILE"' EXIT

echo "Applying schema.sql..."
npx wrangler d1 execute DB --local --file=./schema.sql || true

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
    if ! npx wrangler d1 execute DB --local --file="$file" > "$LOG_FILE" 2>&1; then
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

echo "Local D1 database initialized."
