# Operations

Version 0.1 (2026-12-06).

## 1. Free-tier limits

The quotas below were checked against the providers' pages on 2026-12-06. Re-check them before launch, because quotas change.

| Resource | Free quota | DrieNova estimate (early stage) | Alert at |
|---|---|---|---|
| Supabase database size | 500 MB | Small. Text, numbers and audit rows. `audit_logs` and `payment_events` grow fastest. | 70% / 85% / 95% |
| Supabase file storage | 1 GB | **The binding limit.** The Free plan also refuses any file over 50 MB, so about 20 videos at that size fit. | 70% / 85% / 95% |
| Supabase egress | 5 GB (plus 5 GB cached) | Video playback dominates. 1 GB of video watched by 5 members is the whole quota. | 70% / 85% / 95% |
| Monthly active users | 50,000 | Far below | — |
| Edge function invocations | 500,000 a month | Only media requests. Order expiry runs in `pg_cron`, not a function. | 70% / 85% |
| Edge function count | Sources disagree (25 or 100) | 1 | — |
| Inactivity pause | After 1 week without activity | Risk for a quiet pilot | — |
| Cloudflare Pages | 500 builds a month, 20,000 files a site, unlimited static bandwidth | 33 files a build | — |

Sources: supabase.com/pricing, supabase.com/docs/guides/functions/limits, supabase.com/docs/guides/platform/billing-on-supabase, developers.cloudflare.com/pages/platform/limits/, and the Cloudflare changelog of 2026-01-23 (Pages file limit).

**Conclusion for the owner.** Every component fits the free tiers except **lesson video**. Video storage and egress exceed the Free quota as soon as there is a real course library. Options, none of them taken without authorisation:

- (a) Host videos unlisted on a free external host and link to them. This weakens access control.
- (b) Upgrade Supabase.
- (c) Use a dedicated video service.

**Owner decision needed before uploading real courses.**

### Monitoring

These are manual checks; there are no paid monitoring tools.

- Weekly, check Supabase Dashboard → Usage, and record the database, storage, egress and invocation figures in the table below.
- Supabase sends usage emails when you approach quotas. Make sure the owner's email receives them.
- For trends, use SQL: `select pg_size_pretty(pg_database_size(current_database()));`, plus `count(*)` on `audit_logs` and `payment_events`.

| Date | DB MB | Storage MB | Egress GB | Invocations | Notes |
|---|---|---|---|---|---|
| (not deployed yet) | | | | | |

## 2. Backups and restore drill

- Free has **no point-in-time recovery**, and you should not rely on platform backups.
- Weekly, run `npm run backup`, then `npm run backup:verify`. The backup covers the database (app schemas plus member accounts) and every storage file. It goes into the git-ignored `data/backups/` folder (setup: `data/README.md`, ADR 0011).
- Copy the newest backup folder off this PC (external drive or a private cloud folder). Keep the drive encrypted with BitLocker, because the backup holds receipts and member data.
- Quarterly, run a **restore drill**. These steps have not been run yet:
  1. Create a scratch Free project.
  2. Run `supabase db push --db-url <scratch>` to apply the schema.
  3. Restore the member accounts first, then the app data, each as a data-only restore (the session-pooler URL of the scratch project):
     `pg_restore --data-only --no-owner --dbname "<scratch-db-url>" data/backups/<stamp>/database/auth-data.dump`
     `pg_restore --data-only --no-owner --disable-triggers --dbname "<scratch-db-url>" data/backups/<stamp>/database/app.dump`
     If `--disable-triggers` is refused for lack of superuser, run without it and note that restored rows add fresh audit rows.
  4. Restore the files: set `RESTORE_SUPABASE_URL` and `RESTORE_SERVICE_ROLE_KEY` in `data/backup.env` to the scratch project, then run `node scripts/backup.mjs restore-storage data/backups/<stamp> --apply`.
  5. Point a local dev build at it, sign in, open a course and a receipt.
  6. Record the result here.
  7. Delete the scratch project.

| Drill date | Dump date | Result | Time taken |
|---|---|---|---|
| (not run yet) | | | |

## 3. Routine jobs

| Job | How | Check |
|---|---|---|
| Stale-order expiry | `pg_cron` every 15 min runs `public.expire_stale_orders()` | `select * from cron.job_run_details order by start_time desc limit 5;` |
| Payment proofs to review | Admin → Payments | Daily |
| Payment methods, QR codes, logos, payment window, approval time, checkout note | Admin → Payments (methods, Checkout settings). Every change is listed under Configuration history and in the audit log. Proofs keep a snapshot of the account they were paid to, so editing or hiding a method never changes past orders. | When an account changes |
| Moderation queue | Admin → Moderation | Daily while the community is active |

## 4. Cost report

| Item | Cost |
|---|---|
| Supabase Free | ₱0 |
| Cloudflare Pages Free | ₱0 |
| Payments | No gateway. Bank or e-wallet transfer fees, if any, are set by the buyer's bank. |
| Domain (optional) | Not purchased. `*.pages.dev` is used. |
| **Total today** | **₱0** |

## 5. Sign-in pages

The sign-in pages are one centred card on a decorative backdrop drawn in CSS and SVG (theme colours, no images). The earlier screenshot slideshow was removed at the owner's request on 2026-12-06.

## 6. Community

Only admins post (Admin → Community): publish or save a draft, pin, unpin, turn comments off, edit, delete, and hide or restore comments with a reason. Members comment, reply one level deep, edit or delete their own comments and report others. Media goes to the private `community-media` bucket and is shown through one-hour signed URLs to community readers only.

## 7. Courses and Video Library

Admin → Trailers: the Home trailer is for people without a membership; a course trailer shows on the course page to people who cannot open the course. MP4 or WebM, up to 30 seconds and 20 MB. Anyone can open a trailer file, so never use a paid lesson.

Admin → Q&A: write a question, mark the right answer and post it. Members see it for 24 hours. After that it moves to "Removed after 24 hours", where Post again opens it for another 24 hours with new results.

Admin → Plans → Edit → Sale price: the lower price, when it starts and when it ends, in Philippine time. The normal price comes back by itself. End sale now stops it early. Started orders keep their price.

Admin → Courses → Edit: the pencil beside a chapter renames it and the bin deletes it. Delete lesson is inside each lesson. Deleting a chapter also deletes its lessons. Deleting a lesson removes its uploaded file, knowledge check and members' progress; Video Library videos stay. The deleted rows are kept in the audit log, but files and progress cannot be brought back. To hide a lesson instead, set its status to Archived.

Admin → Video Library: upload MP4/WebM (up to 50 MB, the Supabase Free limit per file; compress larger ones with `npm run video:compress`; length read from the file), an optional 16:9 thumbnail, a category, who can watch, a publish time (now, scheduled or draft) and an optional end date. Access rules: all members (any active account); membership; buyers of a course (purchase or admin grant; membership alone does not count); membership or that course. Locked videos stay listed with the reason; the file is signed only after `authorize_media('video', id)` passes. Files live in the private `library-media` bucket; mind the free-tier storage limit.
