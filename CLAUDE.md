# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

DrieNova is a trading-education, membership and community platform. It is a React SPA (Cloudflare Pages) on hosted Supabase (Postgres with RLS, Auth with TOTP MFA, private Storage, one Deno edge function). It is serverless and free-tier first.

## Engineering standards and gates

[ENGINEERING_STANDARDS.md](ENGINEERING_STANDARDS.md) holds the rules for every discipline. Before implementing, read its sections 2–3 and the discipline sections your change touches. It is not imported here, to save context.

The rules are enforced by:
- `npm run check:standards` (`scripts/check-standards.mjs`). It also runs in the pre-commit hook, at the start of `npm run ci`, in GitHub CI, and in the Claude Code `Stop` hook.
- `.githooks/pre-push`: runs typecheck and the tests.
- The Claude Code guard (`scripts/hooks/guard.mjs`). It blocks writes to `.env*` files. It asks first before editing existing migrations, `_headers`, CI, hooks or the standards file, and before `supabase db push`, deploys or `--no-verify`.

When you fix a class of defect, follow section 6 of the standards: add the rule, bump the version, and add a check to `check-standards.mjs` where possible.

## Hard constraints (owner decisions)

- **No Docker, anywhere.** Not for dev, tests or deploy. Database tests run the real migrations in PGlite (ADR 0004). Deploys go to hosted Supabase (`npx supabase db push`, `npx supabase functions deploy`).
- **No payment gateway.** Payment is a manual bank or e-wallet transfer: the buyer uploads proof, then an admin approves it with MFA (ADR 0007). Static QR images of the owner's accounts are allowed. No cards, no auto-renewal and no automatic deductions.
- **Linear-style UI.** Dark theme by default; prefer rows and lists over card grids. Every text/background token pair must pass `check:contrast`.
- **Security lives in Postgres, never in the browser.** Price, entitlement, visibility and role are decided by RLS, column grants, SECURITY DEFINER helpers and RPCs. Hiding a button is never the enforcement. Only the edge function holds the service-role key.

## Commands

Requires Node 22 or newer (README says 24+). Use npm workspaces, not pnpm.

```bash
npm run dev                 # web app on :5173; with no Supabase env vars it runs in demo mode
npm run typecheck           # tsc for packages/shared and apps/web
npm test                    # all Vitest projects: db, unit, web
npm run test:db             # PGlite database tests only (supabase/tests)
npm run test:unit           # shared-package unit tests plus web component tests
npm run check:contrast      # WCAG 4.5:1 for every theme token pair
npm run check:functions     # deno check of the edge functions (npx -y deno@2.9.6 works without installing Deno)
npm run build               # production build into apps/web/dist
npm run ci                  # standards gate, then typecheck, test, contrast, build
npm run check:standards     # policy gate only (under a second)
npm run test:e2e            # Playwright (Edge, desktop and mobile)
npm run db:push             # DB tests, then npx supabase db push (production; needs approval)
npm run predeploy           # ci plus edge-function typecheck
npm run smoke -- <url>      # after deploy: headers, assets, no demo backend in the build
```

Run a single test:

```bash
npx vitest run supabase/tests/video-library.test.ts             # one file
npx vitest run --project db -t "community"                       # by test name
npx playwright test tests/e2e/demo.spec.ts --project=desktop -g "video"
```

How Playwright runs:
- It starts its own dev servers. Move them with `PW_PORT` and `PW_DEMO_PORT` (for example `PW_PORT=5183 PW_DEMO_PORT=5184`) so they don't collide with a running dev server.
- It uses one worker.
- `PW_CHANNEL=chromium` switches away from Edge, as CI does.
- The `design-lab` screenshot test is skipped on purpose.

## Architecture

**Layout:**
- `apps/web`: the SPA.
- `packages/shared` (`@drienova/shared`): money, time, access-window and validation logic and shared types, used by the web app and the tests.
- `supabase/migrations`: applied in filename order; each new file builds on the earlier ones.
- `supabase/functions/get-signed-media`: the only edge function.
- `docs/`: architecture, security, database, deployment, operations, ADRs in `docs/decisions/`, and `evidence-ledger.md`.

**Backend shape:**
- Reads go through PostgREST under RLS that denies by default.
- Writes that need checks go through audited RPCs (`admin_*`, `owner_set_role`, `start_bank_transfer`, `submit_payment_proof`, `review_payment`, ...), not edge functions (ADR 0002).
- `private.*` holds SECURITY DEFINER helpers such as `is_admin()` (which requires a staff role and `aal2`), `can_access_lesson`, `can_watch_video` and `can_use_community`.
- Migrations that add `private` helpers end by revoking all `private` function grants and re-granting the ones in use. A new helper called from RLS needs its own `grant execute`.
- Audit rows come from the `private.audit_row` trigger.
- PostgREST upserts set every column sent, so column-level `update` grants must include the key columns.

**Private media:**
- `get-signed-media` calls the `authorize_media(kind, id)` RPC as the caller. Kinds are `lesson`, `trade_chart` and `video`.
- It signs a short-lived URL only if that RPC returns a row.
- A new media kind needs both a branch in `authorize_media` and support in the function. Redeploy the function after changing it.

**Domain conventions:**
- Money is integer centavos (PHP) in `*_minor` columns. Never use floats.
- Timestamps are stored in UTC and displayed in Asia/Manila ("PHT").
- Trade prices are `numeric(20,8)` and shown exactly as entered.
- Published trade levels are immutable; changes go into `trade_updates`.
- Community posting is admin-only (enforced by RLS). Members can only comment, reply, edit or delete their own comments, and report.
- Pinned posts are listed first, then newest; comments never reorder posts.

**Frontend (`apps/web/src`):**
- `app/router.tsx` has three route trees: public, member (`RequireAuth`) and admin (`RequireAdmin`, which needs staff plus aal2). The admin and member trees have separate layouts (`layouts/Layouts.tsx`) and are lazy-loaded. The member UI must not link to the admin portal.
- Members sign in at `/login`; staff sign in at `/admin/login`, which refuses non-staff. The two share `SignInForm` in `features/auth/AuthPages.tsx`.
- Code is organized by feature under `features/<domain>/`, usually with a `queries.ts` holding TanStack Query hooks and column lists, plus pages.
- The `@` import alias points to `src`. Shared UI lives in `components/ui` and `components/brand.tsx` (`Logo`, `LogoMark`, `RiskNote`).
- Use `db()` from `lib/supabase.ts`. It throws `NotConfiguredError` when no backend is set. Server error codes are mapped to plain text by `friendlyError`.
- `/design-lab` exists only in dev or with `VITE_DESIGN_LAB=true`.
- The CSP blocks inline scripts (see `public/_headers`), so don't add inline `<script>` tags.

**Demo mode:**
- When neither `VITE_SUPABASE_URL` nor `VITE_SUPABASE_ANON_KEY` is set (in dev, or in a build with `VITE_DEMO_MODE=true`), supabase-js is pointed at a fake `fetch` in `lib/demo/backend.ts`.
- That file is an in-memory imitation of PostgREST, RPCs and RLS rules, and it is lazy-loaded so production bundles never include it.
- **When you add a table, RPC or access rule, also update the demo backend** (its `view()` read rules, write guards and RPC handlers) or demo mode breaks.
- Demo data resets on page reload, but the session persists.
- Demo accounts are `ana@demo.test` (member) and `owner@demo.test` (owner). Both use password `demo1234`, and the owner's MFA code is `123456`.

## Testing notes

- **DB tests** (`supabase/tests/harness.ts`):
  - `createDb()` applies `supabase-shim.sql` and every migration to a fresh PGlite instance.
  - `as(db, actor, fn)` runs `fn` as `anon`, as `authenticated` (with a uid and `aal1` or `aal2`) or as `service_role`, with JWT claims set inside one transaction.
  - `failure(promise)` returns the error message of an operation that must be rejected.
  - Test new access rules from both sides: who is allowed and who is refused.
  - A row hidden by RLS returns nothing; it does not raise an error.
- **E2E tests** come in two kinds:
  - `app.spec.ts` intercepts Supabase HTTP with the fixtures in `tests/e2e/fixtures.ts`. Fixtures return the same rows regardless of query filters.
  - `demo.spec.ts` drives the real demo backend. Navigate inside the app rather than reloading, because a reload resets demo data.
- Required form labels end in `*`, so match them with `getByRole('textbox', { name: /^Post/ })` or `input[name=...]` rather than an exact `getByLabel`.

## Before claiming something works on the real backend

`docs/evidence-ledger.md` records what has been verified locally and what has been verified against hosted Supabase. Update it when you verify something new. Uploads, signed URLs, playback and deploys of new migrations or functions cannot be verified locally.
