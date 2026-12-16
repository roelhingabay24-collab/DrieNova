# ADR 0011: Moving data out of Supabase into local storage — assessment

**Status:** accepted (2026-12-15): **option A**. Supabase stays the live store. No Supabase data was changed, migrated or deleted. See "Decision" at the end.

## Request

The owner asked to store application data locally in `D:/My projects/DrieNova` instead of Supabase:
- a `data/` directory;
- SQLite or a similar lightweight database;
- local folders for receipts, charts and media;
- no Docker.

The same features, security, access control, backups and recovery must be kept, and secrets and uploads kept out of Git. The owner asked for an assessment before any change, and said no Supabase data is to be deleted until a migration is verified.

## What depends on Supabase today

Measured from the repository on 2026-12-14.

| Area | What Supabase does | Size |
|---|---|---|
| Database | Postgres: 23 migrations (3,260 lines), 95 SQL functions, 88 row-level security policies, audit triggers, `private.*` SECURITY DEFINER helpers | All prices, entitlements, payments, roles and visibility are decided here |
| Data API | PostgREST serves reads and writes under RLS | 127 `.from()` call sites and 26 RPCs in the web app |
| Authentication | Supabase Auth: passwords, sessions and JWTs, TOTP MFA (`aal2` required for every admin action), invitations, password reset email | 16 auth call sites; `auth.uid()` and `aal` are used inside the policies |
| Storage | 6 private buckets: `payment-receipts`, `trade-charts`, `course-media`, `library-media`, `community-media`, `public-assets`. Upload rules are policies on `storage.objects` | 19 storage call sites |
| Edge Functions | `get-signed-media` (short-lived signed links for lessons, videos and charts), `activate-account` (temporary-password activation, which holds the service-role key) | 2 functions |
| Hosting | Cloudflare serves the static web app only. It has no server code and no database | `wrangler.jsonc` |
| Tests | PGlite runs the real Postgres migrations offline (ADR 0004) | 24 test files, 245 tests |

## The central problem

**The live site runs on Cloudflare's servers, not on this PC.** Members open the site from their own phones. A database file at `D:/My projects/DrieNova/data/` can only be reached by a program running on this PC. So "data stored locally" means one of these:

1. The app is used only on this PC. Members cannot sign in. That ends the product.
2. This PC becomes the production server: always on, reachable from the internet, and holding every member's data.
3. The data is stored in SQLite, but on Cloudflare (D1 for the database, R2 for files), not in this folder.

Each option means rewriting the whole backend, because Postgres does more here than store rows. It also enforces the security rules (the project's hard constraint "Security lives in Postgres"). SQLite has no row-level security, no roles, no `auth.uid()` and no SECURITY DEFINER functions. All 88 policies and 95 functions would move into hand-written server code, and every rule would need to be re-proved.

## Options

### A. Keep Supabase for live data and separate development (recommended)

- Create a free second Supabase project for development, and point `.env` at it.
- Production data is no longer touched while building, which was the original worry (the local app currently writes to live data).
- **Effort:** under an hour.
- **Risk:** none to existing features.
- **What stays local:** code, migrations and the offline PGlite tests (already the case).
- **Backups:**
  - add a scheduled `pg_dump`-style export and a Storage download script that writes into `data/backups/` (git-ignored);
  - the owner then also has local copies, which partly meets the "store locally" goal without moving the live system.

### B. This PC as the server: Node + SQLite + files in `data/`, published through Cloudflare Tunnel

- **What gets rebuilt:**
  - a new API server;
  - authentication from scratch: password hashing, sessions, TOTP MFA, invitation and reset emails;
  - all 88 policies as application checks;
  - all 26 RPCs and the audit trail;
  - signed media links;
  - a new test suite.
- **Operations:**
  - the PC must stay on and online 24/7;
  - Windows updates, power cuts and internet outages take the site down;
  - the PC holds members' personal data and payment receipts, so its disk must be encrypted;
  - Data Privacy Act duties move to the owner's machine;
  - backups must be copied off the machine, or one disk failure loses everything.
- **Effort:** several weeks.
- **Risk:** high, because every security rule is rewritten.
- **Docker:** not needed. Cloudflare Tunnel is a small program, not a container.

### C. Cloudflare D1 (SQLite) + R2 (files) + Workers

- Serverless, uses SQLite, no Docker, and runs on the same Cloudflare account that already hosts the site.
- **What gets rebuilt:** the same work as B (auth, MFA, policies as code, RPCs, signed links), but with no PC to keep running.
- **Data location:** not in the local folder. A local copy of D1 can be exported to `data/backups/`.
- **Effort:** several weeks.
- **Risk:** high, for the same security-rewrite reason.

### D. Local-only development backend (PGlite saved in `data/`)

- PGlite already runs the real migrations offline. It can save to a folder (`data/pgdata`), which would give a local development database with the **same** security rules.
- **Problem:** the web app talks to Supabase's APIs (PostgREST, Auth, Storage, Functions), and PGlite provides none of them. A local imitation of those four services would have to be built. That is roughly 1–2 weeks, it only ever serves development, and it can drift from real Supabase behaviour.
- Production stays on Supabase.

## Impact summary

| | A (recommended) | B (PC server) | C (Cloudflare D1/R2) | D (local dev backend) |
|---|---|---|---|---|
| Authentication and MFA | Unchanged | Rewritten | Rewritten | Imitated locally |
| Security rules (RLS) | Unchanged | Rewritten in app code | Rewritten in app code | Unchanged |
| Database operations | Unchanged | All rewritten | All rewritten | Unchanged |
| Storage and signed links | Unchanged | Rewritten, files on PC | Rewritten, files in R2 | Imitated locally |
| Cloudflare deployment | Unchanged | Plus Tunnel to the PC; site down when the PC is off | Worker gains server code | Unchanged |
| Data in `D:/…/data/` | Backups only | Yes, all live data | Backups only | Dev data only |
| Effort | Under 1 hour, plus backup script | Several weeks | Several weeks | 1–2 weeks |

## Migration safety, if B or C is chosen

1. Build the new backend alongside the old one. Supabase stays live and untouched.
2. Port the security tests first (allowed and refused for every rule), then run them against the new backend.
3. Export from Supabase (database dump plus every Storage object), import into the new store, and compare row counts and file checksums.
4. Switch the web app over behind a single setting, so it can switch back.
5. Run both in parallel for an agreed period.
6. Delete Supabase data only after written owner approval, and keep the final export.

## Git and secrets (applies to every option)

- `data/` gets its own `.gitignore` entry covering the database, uploads and backups. Only a `README` is tracked.
- Receipts and member data never enter the repository.
- Backups are written to `data/backups/` and should also be copied to a second location (an external drive or private cloud), because a backup on the same disk does not survive a disk failure.

## Recommendation

Choose **A**. It fixes the real risk found earlier (local work writing to production data), keeps every security rule as it is, and adds local backups in `data/`.

Choose B or C only if leaving Supabase is a goal in itself, for example cost or control. Both are rewrites, and they reverse the "security lives in Postgres" constraint and ADR 0002.

## Decision (2026-12-15)

The owner chose **A**. What was built:

- `data/` is git-ignored except its `README.md`. It holds `backup.env` (keys) and `backups/<UTC stamp>/`.
- `npm run backup` (`scripts/backup.mjs`) only reads from Supabase. It writes:
  - `database/app.dump`: the `public` and `private` schemas, with `pg_dump -Fc`;
  - `database/auth-data.dump`: member accounts, which the earlier `deployment.md` dump command left out, so a restore from it would have lost every login;
  - `storage/<bucket>/...`: every object in every bucket;
  - `manifest.json`, which records the size and SHA-256 of every file.
- A file whose eTag and size have not changed since the last backup is hard-linked to the earlier copy, not downloaded again. This protects the Free plan's egress allowance.
- `npm run backup:verify` rechecks every checksum. When `pg_restore` is installed, it also lists each dump to show it can be read.
- `restore-storage` is a dry run unless given `--apply`. It never overwrites a file that already exists, and it refuses the source project unless given `--same-project`.
- Database restore stays a manual, practised procedure (`operations.md` §2).
- The backup script uses the service-role key and database password on the owner's PC only. They are read from the git-ignored `data/backup.env` and never printed. The browser and the repository still never hold them (standards 4.3).

**Still the owner's to do:**
- Install the PostgreSQL 17 client tools.
- Fill in `data/backup.env`.
- Run the first backup.
- Create the separate development project (`deployment.md`, "Development project").
- Keep an off-site copy.
