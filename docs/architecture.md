# Architecture

Version 0.1 (2026-12-06). Requirements source: `DrieNova_Architecture_MVP.md`, supplied by the owner and not stored in this repository. Changes from that document are listed in section 5 and recorded as ADRs.

## 1. Shape

```
Browser (React SPA on Cloudflare Workers static assets, CSP script-src 'self')
  │  supabase-js (PKCE auth, anon key, user JWT)
  ├──► Supabase PostgREST ──► Postgres: RLS deny-by-default + narrow grants + audited RPCs
  ├──► Supabase Auth (email/password, TOTP MFA; admin requires aal2 when configured)
  └──► Edge Functions (Deno)
         get-signed-media    user/anon JWT → authorize_media RPC → short-lived signed URL
         activate-account   setup link + temporary password → private verification → create the verified Auth account

Payments: start_bank_transfer RPC → buyer transfers to an owner account → uploads proof
          (submit_payment_proof) → admin approves under configured MFA policy (review_payment) → grant.
          pg_cron runs expire_stale_orders every 15 minutes. No payment gateway.
```

**Rule:** Postgres decides price, entitlement, visibility and role through row-level security (RLS), SECURITY DEFINER helpers and RPCs. Keep the service-role key in Edge Functions.

## 2. Domains

| Domain | Tables | Enforced by |
|---|---|---|
| Identity | `profiles`, `user_roles`, `invitations` | Staff prepare a username or verified email and issue a temporary password. On activation, the privileged function creates the Auth user and `handle_new_user` consumes the setup. Owners can assign an admin role through `owner_set_role`. |
| Catalog and learning | `courses`, `chapters`, `lessons`, `lesson_assets`, `lesson_progress`, `plans`, `plan_courses` | `can_access_course` and `can_access_lesson`. Previews are public. Progress is per user, and `completed_at` comes from the server clock. |
| Commerce | `promotions`, `orders`, `order_items`, `promotion_redemptions`, `payment_events`, `memberships`, `entitlements` | Prices and discounts are calculated server-side. Discounts never stack. A promotion row is locked `FOR UPDATE` while its cap is checked. Webhooks are idempotent on `(provider, provider_event_id)`. |
| Trades | `trade_posts`, `trade_updates` | A call is visible from `published_at` to `expires_at`, the 30-day window. That window is independent of membership: membership controls whether you can see the feed at all, not how long a call stays. Published levels cannot be changed; changes go into `trade_updates`. |
| Community | `community_posts`, `comments`, `reactions`, `user_blocks`, `reports`, `notifications` | Plain text only. Per-hour rate limits come from `settings`. Non-admins cannot set moderation status. |
| Platform | `settings`, `audit_logs`, `private.checkout_attempts` | Settings are range-validated. Audit rows are written by trigger and record the reason given for every admin action. |

## 3. Time, money and IDs

- Money is stored as **integer centavos** (PHP) in `*_minor` columns and formatted by `formatMinor`. Peso input is parsed with string arithmetic, never floats.
- Timestamps are stored as `timestamptz` in UTC and displayed in **Asia/Manila** with a "PHT" suffix. Revenue reports group by Manila calendar day.
- Primary keys are UUIDs. A trade price is `numeric(20,8)` stored as an exact decimal, and the UI shows it exactly as the admin entered it.

## 4. Frontend

- **Routes:** public guest routes (`/`, `/activate-account`) use `RequireGuest` so signed-in users cannot return to the marketing landing page. Legacy `/signup` links lead to sign-in or preserve the code at the protected `/invitation` page. Shared sign-in lives at `/login` (declarative redirect when signed in). Learner routes use `RequireMember` (keeping staff out of the learner shell); admin routes use `RequireAdmin` (checking the staff role and MFA `aal2` when required). Course and lesson routes (`/courses/*`) use `CatalogLayout` (public storefront for guests, unified Coursera-style `MemberLayout` for learners, redirect to `/admin/courses` for staff). There is no UI role/workspace switcher; staff manage their own profile at `/admin/account`.
- **Data:** TanStack Query handles reads. Writes go through RPCs or edge functions, and server error codes map to plain text in `friendlyError`.
- **Security headers:** `public/_headers` sets the CSP, HSTS and frame denial. There are no inline scripts (`theme-init.js` is an external file).
- **Design lab:** `/design-lab` is included only in dev, or when `VITE_DESIGN_LAB=true`. Production builds tree-shake it out.

## 5. Changes from the original architecture document

| Original | Now | Why | ADR |
|---|---|---|---|
| `pnpm-workspace.yaml` | npm workspaces | pnpm is not installed here; npm works the same with zero extra tooling | 0001 |
| `admin-*` edge functions | Audited Postgres RPCs (`admin_*`, `owner_set_role`) | Fewer moving parts and invocations. Each check is atomic with its write, and the audit row sits in the same transaction. | 0002 |
| `get-lesson-playback` | `get-signed-media` (lessons and trade charts) | One authorisation path for all private media | 0003 |
| Local Supabase (Docker) for tests | PGlite in-process Postgres running the real migrations | The owner requires no Docker. It is fast and runs in CI. | 0004 |
| One webhook signature format | Superseded: no payment gateway is used | Bank transfer only | 0005, 0007 |
| Hosted gateway checkout (PayMongo) | Direct bank or e-wallet transfer, verified by an admin | Owner decision: no third-party payment service, no QR codes for now | 0007 |
| Promo attempts unlimited | `register_checkout_attempt`: 10 per user per 10 minutes | Stops brute-forcing promo codes | 0006 |
| Staff workspace switcher & public-only courses | Strict role portals (`RequireMember`/`RequireAdmin`), `RequireGuest` on landing/onboarding, Coursera-style `CatalogLayout` | Eliminates broken staff-in-member states, prevents post-login return to landing, keeps learners in-app | 0009 |

## 6. Known risks

| Risk | Mitigation and status |
|---|---|
| Supabase Free pauses a project after a week of inactivity | Documented. It is **not verified** whether scheduled function calls count as activity. Owner decision needed: upgrade before launch, or accept manual restores. |
| A transfer is approved against the wrong bank statement line | Payment code in the transfer note, unique reference numbers and receipt hashes, exact-amount check, configured MFA policy, audit trail. |
| The promotion-cap race is tested on a single connection only | The row lock is in place. A real concurrency test against hosted Postgres is still to do. |
| Signed URLs can be shared for their lifetime (300s by default) | Short TTL. No DRM; this is accepted for an MVP. |
| Losing the last owner account | `owner_set_role` refuses to remove the last owner. The bootstrap SQL is in `deployment.md`. |
