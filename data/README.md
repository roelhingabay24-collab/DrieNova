# data/

Local copies of DrieNova's live data (ADR 0011, option A). Everything in this folder except this README is git-ignored, because it holds member accounts, payment receipts and keys.

The live data stays on hosted Supabase. This folder holds backups only. Nothing here is read by the website.

## Layout

```
data/
  backup.env                 your keys (create it; never commit or share it)
  backups/
    20261215-093000Z/        one finished backup (UTC time)
      manifest.json          every file with its size and SHA-256
      database/app.dump      public + private schemas (pg_dump custom format)
      database/auth-data.dump member accounts (auth schema, data only)
      storage/<bucket>/...   every file from every storage bucket
    20261215-093000Z.partial a run that did not finish; safe to delete
```

A file that has not changed since the previous backup is hard-linked to the earlier copy, not downloaded again. This saves disk space and the Free plan's monthly egress. Deleting an older backup folder does not affect newer ones.

## One-time setup

1. Install the **PostgreSQL 17 client tools**. No server and no Docker are needed. On this PC they are already installed, without admin rights, from EDB's portable `postgresql-17.12-4-windows-x64-binaries.zip`. They are in `%LOCALAPPDATA%\Programs\pgsql17\pgsql\bin`, which the script checks automatically. Elsewhere, put them on `PATH` or set `PG_BIN` to their folder.
2. Create `data/backup.env`:

   ```
   SUPABASE_URL=https://YOUR-REF.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=        # Dashboard → Settings → API keys → secret key
   SUPABASE_DB_URL=                  # Dashboard → Connect → Session pooler connection string, with password
   # PG_BIN=C:\Program Files\PostgreSQL\17\bin

   # Only for restore-storage, and never the production project unless you mean it:
   # RESTORE_SUPABASE_URL=
   # RESTORE_SERVICE_ROLE_KEY=
   ```

   These keys can read everything, including receipts. Keep this file on this PC only. Turn on BitLocker for the drive.

## Commands

| Command | What it does |
|---|---|
| `npm run backup` | Dumps the database and downloads every storage bucket. Reads only; nothing in Supabase changes. |
| `npm run backup -- --db-only` / `--storage-only` | Only one half. |
| `npm run backup:verify` | Rechecks the newest backup (or `-- data/backups/<stamp>`) against its checksums. `pg_restore --list` also checks that the dumps can be read. |
| `node scripts/backup.mjs restore-storage data/backups/<stamp>` | Dry run: shows what would be uploaded to `RESTORE_SUPABASE_URL`. |
| `... restore-storage data/backups/<stamp> --apply` | Uploads files that are missing there. Existing files are never overwritten. It refuses to touch the source project unless you add `--same-project`. |

Database restore steps are in [docs/operations.md](../docs/operations.md) §2. Practise them in a scratch project, never in production.

## Off-site copy

A backup on the same disk does not survive a disk failure or theft. After each backup, copy the newest folder to a second place: an external drive, or a private cloud folder that only you can open.
