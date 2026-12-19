# Security

Version 0.1 (2026-12-06). Each control is listed with where it is enforced and what tests it. Section 3 lists what is **not** yet verified.

## 1. Trust boundaries

| Boundary | Who is on the other side | Control |
|---|---|---|
| Browser → PostgREST | Any visitor, with the public anon key | RLS deny-by-default, column-level grants, SECURITY DEFINER helpers with `search_path=''` |
| Browser → edge functions | Signed-in user (JWT) or anon | `verify_jwt = true` for both functions. Media signing re-reads the user and authorizes **as the caller**; activation verifies one-time temporary-password proof before privileged Auth creation. Credential-free OPTIONS checks establish CORS reachability only. |
| Buyer → payment proof | Signed-in member | Receipts go to a private bucket under the member's own folder. `submit_payment_proof` checks order ownership, exact amount, unique reference and receipt hash. Only an authorized admin under the configured MFA policy can approve. |
| Admin console | Staff | Role **plus** an active profile, and `aal2` when `admin_mfa_required` is enabled, checked in Postgres (`private.is_admin`). The UI guard is convenience only. |

## 2. Controls in place, with their evidence

| Requirement | Control | Tested by |
|---|---|---|
| RLS deny-by-default | Revoke all; narrow grants; RLS on every public table | `supabase/tests/access.test.ts` |
| Configurable admin MFA | Migration `20261206001200` defaults `admin_mfa_required` off (pre-release owner decision). When enabled, `is_admin()` requires `aal2` and `RequireAdmin` sends staff to `/mfa`. Enable before real members join (deployment section 6). | `admin-mfa-switch.test.ts`; staff route tests. Hosted policy must be verified separately. |
| Only the owner assigns roles | `owner_set_role`; last-owner protection; no direct grants on `user_roles` | `hardening.test.ts`, `access.test.ts` |
| Server-calculated price and discounts, no stacking, atomic caps | `create_checkout_order`; promotion row `FOR UPDATE`; reservation with `reserved_until`; one redemption per user | `commerce.test.ts` |
| Promo brute force | `register_checkout_attempt`, 10 per 10 minutes per user | `hardening.test.ts` |
| Payment approval | Manual review by an authorized admin under the configured MFA policy; duplicate reference and receipt checks; one grant path (`private.grant_order`) | `bank-transfer.test.ts`, `commerce.test.ts` |
| Refunds and disputes revoke access | `revoke_order`; refunded and disputed orders are terminal | `commerce.test.ts` |
| 30-day trade window | Expiry stamped by trigger; checked in a policy; independent of membership dates | `trades-community.test.ts` |
| Published calls are immutable | `guard_trade_post`; corrections go in `trade_updates` | `trades-community.test.ts` |
| Private media | Private buckets; `authorize_media` as the caller; signed URL TTL 30–3600s (300s default) | DB tests; function `deno check` |
| Community safety | Plain-text rendering (React escapes it; no HTML injection paths); length limits; per-hour rate limits; blocks; reports; admin moderation | `trades-community.test.ts` |
| Audit | Trigger on key tables; every admin RPC requires a reason | DB tests |
| Settings tampering | Range validation trigger | `hardening.test.ts` |
| XSS and clickjacking | CSP with `script-src 'self'` (plus `https://challenges.cloudflare.com` for the Turnstile captcha script and frame) and no inline scripts; `frame-ancestors 'none'`; `X-Frame-Options DENY` | E2E runs under the dev server. **The deployed headers are not verified.** |
| Invitation-only access | Sign-up creates an inactive account (`profiles.invited_at` null). `private.is_active_user` requires a redeemed invitation, so every member gate refuses it until `redeem_invitation` succeeds; email-locked codes only work for their email. Captcha (Turnstile, checked by Supabase Auth) on sign-up, sign-in and reset once enabled | `invitations.test.ts`, `invitation-roles.test.ts` |
| Open redirect | `safeRedirectPath` (same-origin path only); checkout never leaves the site | `shared.test.ts` |
| Secrets | Only `VITE_SUPABASE_URL` and the anon key reach the browser. The service-role key exists only as a function secret. There are no payment gateway keys. | Review of `.env.example` and the source |

## 3. Not verified yet (release gates)

1. Migrations applied to a **hosted Supabase project**, and RLS exercised through the real PostgREST with real JWTs.
2. A **concurrent** promotion-cap race on real Postgres (PGlite runs on one connection).
3. The **deployed CSP**, with the project ref filled in, on Cloudflare Workers static assets: check the browser console for violations.
4. An independent security review. A specialist agent run was stopped at the owner's request ("no agents"), and its output was discarded. The review in this repo was done in-session by the same model that wrote the code, so it is not independent.

## 4. Owner bootstrap and incident basics

- **First owner:** see `deployment.md` step 6. That is the only manual role insert. Every later role change goes through `owner_set_role`.
- **Leaked service-role key:** rotate the JWT secret / API keys in Supabase, redeploy the functions, and review `audit_logs` and `payment_events`.
