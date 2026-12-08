---
name: d1-migration
description: Add or change a Warpzone database table/column via a D1 migration in prisma/migrations, and apply it locally or remotely. Use for any schema change.
---

# Warpzone D1 migration

The database is Cloudflare D1 (SQLite), binding `DB`, database name `warpzone`. Migrations are plain SQL in `prisma/migrations/<YYYYMMDD>_<snake_name>/migration.sql` (wrangler.toml `migrations_dir`). Prisma is not the ORM; routes use raw `db.prepare`.

## Steps
1. Create `prisma/migrations/<today YYYYMMDD>_<short_name>/migration.sql`. Folder names sort chronologically; `scripts/init-local-db.sh` applies them in that order.
2. Write it to be **re-runnable**:
   - `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`.
   - `ALTER TABLE … ADD COLUMN` can't be guarded in SQLite; put each in its own migration or accept that the init script will report "already applied".
   - Start with a comment block: what the table/column is for, allowed values for status-like TEXT columns (e.g. `-- status: 'pending' | 'settled'`).
3. Conventions from existing tables: `id TEXT PRIMARY KEY`, FKs to `profiles(id)` with explicit `ON DELETE`, money as `REAL NOT NULL DEFAULT 0`, timestamps `TEXT NOT NULL DEFAULT (datetime('now'))` with `created_at` + `updated_at`, index every FK and every column used in a `WHERE` filter.
4. If the change affects the baseline, update `schema.sql` too so fresh setups match.
5. Update types in `src/types/index.ts` and any route/query that reads the table.
6. Apply locally: `npm run init-local-db`. Confirm with `npx wrangler d1 execute DB --local --command "PRAGMA table_info(<table>)"`.

## Remote (production) — always ask first
Never run anything with `--remote` without the user's explicit yes in chat for that specific migration.
1. Back up: `npm run db:backup` (writes a `wrangler d1 export`).
2. Apply: `npx wrangler d1 execute DB --remote --file=prisma/migrations/<dir>/migration.sql`.
3. Verify with a `PRAGMA table_info` against `--remote`.
Destructive changes (DROP, data rewrites, column renames via table rebuild) need a written rollback plan in the migration's comment block before asking.

## Don't
- Add one-off `scripts/fix-*-v2.sql` patches for schema changes. Schema goes in a migration so local, CI, and prod stay in sync.
- Commit `*.db` files (gitignored after Fix 16).
