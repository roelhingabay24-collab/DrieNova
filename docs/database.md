# Database

Version 0.1 (2026-12-06). Postgres is hosted on Supabase. Migrations live in `supabase/migrations/` and are applied in filename order.

| Migration | Contents |
|---|---|
| `…0100_schema.sql` | Enums, 26 public tables, check constraints, `updated_at` triggers, seed `settings` |
| `…0200_access.sql` | The `private` schema helpers, audit/guard triggers, revoke-all then narrow grants, and RLS on every table (48 policies) |
| `…0300_rpc.sql` | Pricing helpers, checkout and payment RPCs (service-role only), media and course-access RPCs, and the audited admin RPCs |
| `…0400_storage.sql` | Buckets: `course-media` (private, 200 MB; the Free plan caps every file at 50 MB), `trade-charts` (private, 5 MB), `public-assets` (public, 2 MB), plus their policies |
| `…0500_hardening.sql` | `private.checkout_attempts`, `register_checkout_attempt`, and range validation for `settings` |
| `20261231000100`, `…0200_group_mentorship.sql` | `mentorship_sessions`, `mentorship_links` (staff only), `mentorship_requests`, `mentorship_bookings`; seat holds, credits and moves; member and staff RPCs (ADR 0016) |
| `20261231000300_course_intro_and_library_videos.sql` | `chapters.is_intro` (always position 0), `lesson_assets.video_id`, `authorize_media` for library videos in lessons (ADR 0017) |
| `20270101000100_videos_on_r2.sql` | `r2_files` (space used on Cloudflare R2), `bucket` on `videos`, storage limit, `authorize_media` for R2 files (ADR 0018) |
| `20270102000100_days_add_up_and_plan_sales.sql` | `private.next_membership_period` (days left are always kept), plan sales on `promotions`, `plan_offers`, `lessons.published_at` (ADR 0020) |
| `20270102000200_questions_and_trailers.sql` | `qa_questions`, `qa_answers` (RPC only), `trailers`, public bucket `trailers` (ADR 0020) |

## Access model

1. **Default deny.** `revoke all` from `anon` and `authenticated`, then grant specific columns. For example, `lesson_progress` grants update on only `(user_id, lesson_id, position_seconds, completed_at)`.
2. **RLS on every public table.** Policies call `private.*` SECURITY DEFINER helpers with `search_path=''`:
   - `is_admin()` requires an admin or owner role, **and** an `aal2` JWT, **and** an active profile.
   - `can_access_course` and `can_access_lesson` check previews, entitlements and plan memberships.
   - `trade_is_visible` applies the window `published_at ≤ now() < expires_at`. `can_view_trades` requires a membership whose plan includes the trade feed.
3. **No FORCE RLS.** The definer helpers run as the table owner on purpose (ADR 0002).
4. **Triggers:**
   - `guard_trade_post`: published calls are immutable, and `published_at` and `expires_at` are stamped from the `trade_visibility_days` setting at publication.
   - `guard_community_row`: moderation fields are admin-only, removed content is locked, and rate limits apply.
   - `guard_progress`: completion uses the server clock and is sticky.
   - `audit_row`: writes the actor, the diff and `drienova.audit_reason`.

## RPCs

| Function | Caller | Notes |
|---|---|---|
| `create_checkout_order(user, kind, product, promo)` | called by `start_bank_transfer` | Server price; checks the promotion (active, applies, cap under row lock, once per user); minimum total; supersedes older pending orders |
| `attach_checkout_session`, `expire_stale_orders` | service role | Session bookkeeping |
| `apply_payment_event(...)` | service role. **Dormant:** its gateway callers were removed (ADR 0007) | Idempotent. Checks amount, currency and checkout id. Grants on paid; revokes on refund or dispute; flags partial refunds for review |
| `register_checkout_attempt(user, limit, window)` | service role | Rate limit, 10 per 10 minutes by default |
| `take_rate_limit(bucket, limit, window_seconds)` | service role | Counts one request; false when over the limit (ADR 0012) |
| `authorize_media(kind, id)` | anon, authenticated | Returns bucket and path only when the caller is entitled |
| `my_course_access(course)` | anon, authenticated | Access summary for the UI |
| `admin_grant_access`, `admin_revoke_access`, `admin_set_user_status`, `admin_moderate`, `admin_find_user`, `admin_revenue_summary` | admin (aal2) | Each requires a reason of at least 5 characters, which is written to `audit_logs` |
| `owner_set_role(user, role, grant, reason)` | owner (aal2) | Refuses to remove the last owner |
| `book_mentorship`, `release_mentorship_booking`, `move_mentorship_booking`, `request_mentorship`, `withdraw_mentorship_request`, `mentorship_link`, `list_mentorship_sessions` | authenticated | Work only for active members while `mentorship_for_members` is on. A paid member keeps the seat and link when it is switched off |
| `admin_mentorship_sessions`, `admin_save_mentorship_session`, `admin_decline_mentorship_request`, `admin_cancel_mentorship_session` | admin (aal2) | Create, change and cancel group sessions; answer requests |
| `admin_add_course_video`, `admin_order_course` | admin (aal2) | Add a lesson with its video; save the order of a whole course |
| `admin_video_storage`, `admin_reserve_r2_file`, `admin_r2_deletable` | admin (aal2) | Space used, reserve space for an upload, check that a file is unused |
| `plan_offers()` | anon, authenticated | What each plan costs this person now, with the promotion checkout would use |
| `admin_set_plan_sale`, `admin_end_plan_sale` | admin (aal2) | One sale per plan: price, start and end |
| `qa_today()`, `answer_question(id, choice)` | authenticated | Active members only; the right answer comes after answering |
| `admin_questions`, `admin_save_question`, `admin_repost_question`, `admin_delete_question` | admin (aal2) | Questions and their results; answers are fixed once somebody has answered |
| `unused_r2_files` | service role | Files to clear: unused for more than a day |

## Settings (validated ranges)

| Key | Default | Range |
|---|---|---|
| `trade_visibility_days` | 30 | 1–365 |
| `checkout_order_ttl_minutes` | 60 | 5–1440 |
| `checkout_min_total_minor` | 2000 (₱20.00). Owner decision. | 100–100,000,000 |
| `signed_url_ttl_seconds` | 300 | 30–3600 (also clamped in the function) |
| `community_posts_per_hour` / `community_comments_per_hour` | 10 / 60 | 1–1000 / 1–5000 |
| `mentorship_for_members` | false. Update the public policies before turning it on (ADR 0016). | boolean |
| `mentorship_hold_hours` | 12 | see the migration |
| `videos_on_r2` / `r2_limit_gb` | false / 9 | boolean / 1–1000 |
| `community_requires_membership` | false (owner decision pending) | boolean |

## Tests

`npm run test:db` runs 51 tests:

1. `supabase/tests/harness.ts` starts **PGlite** (Postgres compiled to WASM, in-process).
2. It loads `supabase-shim.sql`, which provides the `anon`, `authenticated` and `service_role` roles, `auth.users`, `auth.uid()`, `auth.jwt()` and the storage tables.
3. It applies the real migrations.
4. Each test runs inside a transaction as a specific actor (`set local role`, plus JWT claims).

The shim only imitates Supabase's platform objects. Behaviour that depends on the real platform still needs checking on a hosted project; see the evidence ledger.
