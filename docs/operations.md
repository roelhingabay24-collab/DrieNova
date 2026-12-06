# Operations

Version 0.1 (2026-12-06).

## 1. Free-tier limits

The quotas below were checked against the providers' pages on 2026-12-06. Re-check them before launch, because quotas change.

| Resource | Free quota | DrieNova estimate (early stage) | Alert at |
|---|---|---|---|
| Supabase database size | 500 MB | Small. Text, numbers and audit rows. `audit_logs` and `payment_events` grow fastest. | 70% / 85% / 95% |
| Supabase file storage | 1 GB | **The binding limit.** Lesson videos at 200 MB per file cap would fit about 5 videos. | 70% / 85% / 95% |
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
- Weekly, run the `pg_dump` command from `deployment.md` §9. Encrypt the file and store it off-platform (for example, the owner's own cloud drive).
- Quarterly, run a **restore drill**:
  1. Create a scratch Free project.
  2. Run `supabase db push` to apply the schema, then `pg_restore --data-only` the latest dump.
  3. Point a local dev build at it, sign in, and open a course.
  4. Record the result here.
  5. Delete the scratch project.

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

## 7. Video Library

Admin → Video Library: upload MP4/WebM (up to 200 MB; length read from the file), an optional 16:9 thumbnail, a category, who can watch, a publish time (now, scheduled or draft) and an optional end date. Access rules: all members (any active account); membership; buyers of a course (purchase or admin grant; membership alone does not count); membership or that course. Locked videos stay listed with the reason; the file is signed only after `authorize_media('video', id)` passes. Files live in the private `library-media` bucket; mind the free-tier storage limit.
