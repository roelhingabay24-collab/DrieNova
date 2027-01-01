# Evidence ledger

This ledger records what was actually run, what it showed, and what has not been verified. Add new entries at the top. Never record a result that was not observed.

## Process notes

- **MEA Manager Skill: unavailable.** It is not in the installed skill catalogue. It was **not simulated**; the work was done directly.
- **Skills used:** `ui-ux-pro-max` and `anthropic-skills:frontend-design`, for design guidance. The `dataviz` skill was **not** invoked; the design system defers chart choices until it is.
- **External repositories** (anthropics/skills, impeccable, taste-skill, unslop, emilkowalski/skills, hallmark, vercel web-interface-guidelines, shadcn/ui, ui-experiments, shadcn-admin) were **read as references only. None were installed.** Licences are in `docs/design/design-exploration.md` §2.1.
- **Agents:** one security-review subagent was started early. It was stopped when the owner said "please don't use any agents", and **its output was discarded.** All later review, QA and research were done in-session by the same model, so they are **not independent** reviews.
- **Docker:** none was used or added, per the owner's instruction.

## 2027-01-02: Member home, questions, trailers and plan sales (before going live)

- **Built:** ADR 0020, migrations `20270102000100` and `20270102000200`. No edge function or setting change.
- **Checks:** 409 unit, component and database tests (165 and 244), typecheck, contrast, standards gate and build passed.
- **Browser:** the full run (desktop and phone at the same time) gave 311 passed, 12 skipped, 13 failed. Three failed because Charts and Mentorship moved under Menu on phones; those checks were updated. The other ten passed unchanged when run again without the second run beside them. All 13 have passed since.
- **Access, tested from both sides in the database suite:** only active members get questions and answers; days add up when a person renews or changes plan; a plan sale starts and ends by its own dates.
- **Looked at:** the new and changed screens on desktop and phone, and eight of them in the light theme at 768 px, with sample data.
- **Not verified:** anything on the hosted database, a real trailer upload, a real payment at a sale price, and a real phone.

## 2026-12-31: Interface polish and one video player (before going live)

- **Built:** ADR 0019 (controls on the picture in every player), phone layouts for admin tables, a bottom menu for admin on phones, and polish on member, admin and help pages. No database, function or permission change.
- **Checks:** 378 unit, component and database tests, typecheck, contrast, standards gate and build passed. Browser: 265 passed, 11 skipped, 6 failed. The 6 looked for wording changed on purpose ("all" is now "everything"; "Owned" shares the lesson-count line); the two checks were updated and all 10 related runs passed.
- **Looked at:** screenshots of 43 screens on desktop and mobile, before and after, with sample data; six of them also in the light theme. The owner approved from those pictures.
- **Not verified:** a real phone, iPhone full screen, and the `/mfa` page picture. Contrast of white controls over a video was judged by eye.

## 2026-12-30: New videos on Cloudflare R2 live

- **Applied and deployed (owner approved):** migration `20270101000100`, functions `video-storage` and `get-signed-media`, PR #14; the R2 switch is on.
- **Not verified:** the owner's first real upload to R2 and its playback.

## 2026-12-30: New videos on Cloudflare R2 (before going live)

- **Built:** ADR 0018, migration `20270101000100`, function `video-storage`, R2 links in `get-signed-media`.
- **Checks:** 378 unit, component and database tests, typecheck, contrast, standards gate, build and the edge-function type check passed. Browser: 268 passed, 10 skipped, 0 failed, with R2 replaced by a stand-in.
- **Link signing:** recomputed with separate code. An upload link is valid only for its own size and type.
- **Observed on the real bucket:** the site may send `PUT`; another origin gets 403; an unsigned read gets 400.
- **Not verified here:** an upload to and playback from the real bucket.

## 2026-12-30: Group mentorship and course introductions live

- **Applied (owner approved):** migrations `20261231000100` to `20261231000300`; the dry run listed only those. Counts of profiles, orders, courses, videos, memberships and payment proofs were the same before and after. `mentorship_for_members` is false, and row-level security is on for the four new tables.
- **Deployed:** PR #13 merged after CI passed. The live site serves the new admin and mentorship code; `npm run smoke` passed 17 checks. A visitor reading `mentorship_links` gets `42501`.
- **Google sign-in:** Google refused `/auth/callback` (`redirect_uri_mismatch`) after PR #12 until the owner added it to the OAuth client. The owner then signed in.
- **Not verified:** a real upload or playback in the course editor, a mentorship payment, and a meeting link.

## 2026-12-30: Group mentorship and course introductions (local only)

- **Built:** group mentorship (ADR 0016) and the course editor with an introduction video, library videos in lessons and reordering (ADR 0017). Migrations `20261231000100` to `20261231000300`.
- **Checks:** typecheck, contrast, standards gate and build passed. Unit, component and database tests: 365 passed, 4 skipped; `request-limits.test.ts` failed in setup during the parallel run and passed when run alone.
- **Browser:** 260 passed, 10 skipped, 0 failed on desktop and mobile, in four parallel parts with the timeouts raised to 150 s per test and 30 s per check for the slow laptop. Screens were inspected.
- **Observed on hosted (read-only):** 0 chapters, 0 lessons and 2 library videos with a file, so the new position rule has no existing rows to change.
- **Not verified:** anything on hosted Supabase. The migrations are not applied, and no real upload, playback, payment or meeting link was tried.

## 2026-12-29: 50 MB upload limit, request form removed, new favicon (local only)

- **Upload failure:** hosted Supabase refused a 97.9 MB library video ("The object exceeded the maximum allowed size"). The Free plan caps each file at 50 MB; the app allowed 200 MB. The video, lesson and community forms now stop larger files before uploading. The project's plan was not checked in the dashboard.
- **Invitation request form removed (owner):** `/apply` opens `/signup`, and "Create account" replaces "Request invitation". Invitation codes are still required. The `request_invitation` RPC and existing requests are unchanged.
- **Favicon:** larger mark, plus `favicon.ico` and `apple-touch-icon.png`.
- **Checks:** unit and component tests, typecheck, contrast, standards gate and build passed. Database tests: 144 passed and 3 timed out on a laptop running on battery; the two affected files passed alone (38 tests).
- **Browser:** 226 passed, 10 skipped, 2 failed, with waits raised to 30 s for the slow laptop. Both failures were one test expecting the old "Before you apply" heading; it was updated and the landing tests rerun.
- **Not verified:** anything live. On 2026-12-29 `https://drienova.drienova.workers.dev` returned 404 (Cloudflare error 1042) on every path tried.

## 2026-12-23: Request limits and faster reads live on hosted Supabase

- **Applied (owner approved):** migration `20261223000100`; the dry run listed only that one, and `migration list` now shows it on both sides. Anonymous row counts for courses, lessons, chapters, plans and videos were the same before and after.
- **Deployed:** `get-signed-media` version 2 and `activate-account` version 3, both with `verify_jwt` on.
- **Media limit, observed on hosted:** 75 anonymous requests inside one minute gave 60 × 403 (not entitled) and 15 × 429 with `Retry-After: 60`. A made-up `X-Forwarded-For` on every request gave the same result, so it does not get around the limit.
- **Access:** `take_rate_limit` called with the public key returns `42501`. A request to `get-signed-media` without a key returns 401. `activate-account` with a wrong password returns its normal error.
- **Sign-in:** a made-up account now gets `invalid_credentials` instead of `captcha_failed`, so Auth no longer requires the captcha.
- **Not verified:** the 30-in-10-minutes limit of `activate-account` on hosted, playback by a signed-in member, and hosted query timings. The website part of commit `7ab2cfc` is not deployed.

## 2026-12-23: Member home, caching, request limits, faster reads (local only)

- **Member home** rebuilt to the approved concept. The full browser suite ran in four parallel parts: 210 passed, 16 failed, mostly on timeouts; every failed test passed on a lighter re-run.
- **Migration `20261223000100`:** request counter, once-per-query caller checks in eight policies, two progress indexes. `test:db`: 147 passed. In PGlite (median of 11): 500 videos 30.5 → 9.4 ms, 300 lessons 12.8 → 3.7 ms. Hosted timings not measured.
- **Edge Functions:** `deno check` passed. The limiter's own logic was run with a fake database. Neither function was run end to end. Which address header hosted Supabase passes on is not verified.
- **Observed on hosted (read-only, made-up account):** Auth refuses every sign-in with `captcha_failed`; with Cloudflare's dummy token the reason is `invalid-input-secret`, so the secret key saved in Supabase is not valid. The live site's scripts contain no Turnstile code.
- **Observed on the live site:** `/assets/*` is cached for a year; `/media/*` was `max-age=0`. The new `/media/*` rule is not deployed.
- **Keys:** no repeated values or names in `.env`; no service-role key in the built app or Git history (one public anon key in history).

## 2026-12-20: Follow-up fixes to the two-step sign-up (local only)

- **Migration `20261220000100_admin_find_user_invited`:** `admin_find_user` also returns `invited` (whether `invited_at` is set).
  - `test:db`: 143 passed. The new case checks that admins see the flag for waiting and joined accounts, and that members are refused.
  - Not applied to hosted Supabase. Apply it together with `20261219002500`.
- **Admin → Members:**
  - Accounts without a redeemed code show "Waiting for invitation code", plus a notice explaining that granted access starts once they redeem one.
  - E2E covers it, and the screenshot was inspected.
  - Contrast of the warn text on the selected row: 8.24 (dark), 5.19 (light).
- **Checkout:** `useCheckout` sends a signed-in account without an invitation to `/invitation?next=…` instead of calling `start_bank_transfer`, which used to show "Your account is suspended". The `account_inactive` message now covers both cases. E2E covers it.
- **Privacy:** sign-up no longer derives `display_name` from the email address. The database default "Member <id8>" applies until the member renames the account. E2E checks the sign-up metadata.
- **Checks:** `check:standards` OK, typecheck 0 errors, `test:unit` 137 passed, `check:contrast` OK (minimum 4.64).

## 2026-12-20: Sign-up first, invitation code second; optional Turnstile captcha (local only)

- **Database (migration `20261219002500_invitation_after_signup`):**
  - Adds `profiles.invited_at` and backfills it from `created_at` for every existing account.
  - `private.is_active_user` now requires it.
  - Sign-up without a code creates an inactive account instead of failing.
  - A valid code sent with sign-up is redeemed at once.
  - New `public.redeem_invitation(code)` for the second step.
- **`test:db`:** 142 passed across 15 files. New cases:
  - an account without a code stays inactive;
  - redeeming after sign-up;
  - refusing unknown, used, expired and revoked codes, and anonymous callers;
  - an email-locked code only works for its own email;
  - a role invitation redeemed later grants the role with an audit row;
  - a member cannot set `invited_at` itself.
- **Web:**
  - `/signup` asks only for email, password and the risk checkbox.
  - New `/invitation` step.
  - `RequireMember` sends uninvited accounts there.
  - Captcha (Cloudflare Turnstile) on sign-up, sign-in, password reset and change password. It is active only when `VITE_TURNSTILE_SITE_KEY` is set.
  - The CSP now allows `https://challenges.cloudflare.com` for scripts and frames.
- **Other checks:**
  - Typecheck passed and `check:standards` passed. `test:unit`: 137 passed.
  - E2E for sign-up and the invitation step: 12 passed (desktop and mobile).
  - Auth-related specs (app, layout, admin navigation, staff workflows, invitations, username setup): 116 passed, 2 skipped.
- **Not verified:**
  - The migration is **not applied** to hosted Supabase (needs owner approval). It must be applied **before** this frontend is deployed.
  - The Turnstile widget has not been run against a real site key, and Supabase captcha is not turned on (see `docs/deployment.md` §8a).
  - The privacy policy does not yet name Turnstile; that is a legal copy change awaiting owner approval.

## 2026-12-19: Tutorials only; journal and community switched off for members (local only)

- **Owner decisions:** video tutorials only; journal and community removed from the member app; policies without coaching, community or journal wording and without personal details. Pushed as commit `ce0a0f3` (UI) on `fix/clear-error-messages`.
- **UI checks:**
  - Typecheck, `check:standards`, unit tests (137) and `check:contrast` (171 pairs, minimum 4.64) passed. The build passed.
  - Full Playwright run: 199 passed, 5 failed, 10 skipped (journal-only tests). The 5 were outdated assertions (mobile "Charts" label, journal pricing row). They were fixed; membership, chart-library and motion re-ran green. The full suite was not re-run after that.
  - Screenshots of the landing in light mode, /legal, the dashboard and /charts on mobile were inspected.
- **Database (migration `20261219002400_member_feature_switches`):**
  - Adds the `journal_for_members` and `community_for_members` settings, both off, and gates `private.can_view_trades` and `private.can_use_community` on them. Staff are unaffected; no rows are deleted.
  - `test:db`: 139 passed across 15 files, including the new `member-feature-switches.test.ts`. That file covers: members are refused even with a plan that includes both features; staff keep access; switches accept only true/false and only staff can change them; switching on restores access.
- **Applied to hosted Supabase (owner approved, 2026-12-19):** `test:db` passed again (139), then `supabase db push --linked` applied `20261219002400_member_feature_switches`. `migration list` now shows it on both sides.
- **Not verified:** a real member being refused journal or community rows on the live API (needs a member session). The UI changes are not deployed.

## 2026-12-16: Chart library "This could not be loaded" on production

- **Observed on hosted Supabase** (anon key, read-only): `GET /rest/v1/chart_library` returned `404 PGRST205 "Could not find the table 'public.chart_library' in the schema cache"`. Migration `20261214002200_chart_library` is not applied to production. `20261214002300_receipt_limit` is pending too.
- **App fix (local, not pushed):**
  - `friendlyError` now reads plain supabase-js error objects; before, it returned "[object Object]" for them.
  - It maps a missing table, column or RPC (`PGRST205`, `PGRST202`, `42P01`, `42703`, `42883`) to "This feature is not set up on the server yet. Please contact support."
  - `ErrorNotice` uses it, so every page shows the reason instead of "Something went wrong."
- **Checks:**
  - `apps/web/tests/error-messages.test.tsx` failed 3 of 4 before the fix; all 4 pass after it.
  - New chart-library e2e test passes on desktop and mobile.
  - `read-reliability`, `admin-navigation` and `app` specs: 64 passed. Web unit tests: 65 passed. Typecheck and `check:standards` OK.
- **Production fix (owner approved, 2026-12-16):**
  - Applied after `test:db` passed (134 tests) and the new web build (which shrinks receipts) was confirmed live.
  - `supabase db push` applied `20261214002200_chart_library` and `20261214002300_receipt_limit`. `migration list` now shows 0 of 23 differing.
  - Redeployed `get-signed-media`.
- **Checked afterwards with the anon key:**
  - `chart_library` now exists and refuses anon (`42501`, as intended).
  - `get-signed-media` with `kind: library_chart` returns `not_entitled` for an unknown id, not `invalid_request`.
- **Not verified:** a signed-in member opening a real chart on the live site.

## 2026-12-15: Player full screen keeps the controls; shortcut hints per button

- **Problem:** the native full-screen button and the F key full-screened the bare `<video>`, so the Speed, ±10s and Shortcuts bar was left behind.
- **Change:**
  - `useStageFullscreen` full-screens the video and its bar together, in both the library and lesson players. The native full-screen button is hidden (`controlsList="nofullscreen"`, plus the Chromium pseudo-element). Full screen is reached with the bar's new button, F, or a double-click. iPhone Safari cannot full-screen an element and falls back to the native video full screen, without the bar.
  - Each control shows its key (J, L, `[` `]`, F, Esc) only while that control is hovered or keyboard-focused, and carries `aria-keyshortcuts`.
- **Checks:**
  - `tests/e2e/video-fullscreen.spec.ts` passes (3 tests; the hover test is skipped on mobile). It covers controls staying visible and working in full screen, F in and out, and one hint at a time.
  - Screenshots were inspected in and out of full screen.
  - Player-related specs: 63 passed, 1 skipped. Web unit tests: 61 passed. `check:standards` and `check:contrast` OK.
- **Not verified:** real iPhone and Firefox behaviour.

## 2026-12-15: "The video could not be loaded": get-signed-media is not deployed

- **Observed on hosted Supabase:** a POST to `/functions/v1/get-signed-media` with the anon key returned `404 {"code":"NOT_FOUND","message":"Requested function was not found"}`. The same call to `activate-account` returned 400, so that function is deployed and this one is not. Until it is deployed, every video, lesson file and chart signed URL fails.
- **App fix (local):** `callFunction` in `lib/supabase.ts` now turns function errors into plain messages through `functionErrorMessage`. A missing function shows "This feature is not set up on the server yet. Please contact support.", a network failure shows "The server could not be reached…", and the function's own `message` is shown when it sends one. Before, all three showed "Something went wrong. Try again."
- **Checks:**
  - `tests/e2e/media-errors.spec.ts` covers the three cases. It failed 2 of 3 before the fix; after it, 6 of 6 pass (desktop and mobile).
  - typecheck clean; `check:standards` OK; Vitest 262 passed.
- **Not verified:** playback after deploying the function. That needs the owner to run `npx supabase functions deploy get-signed-media --project-ref ttjnhjytdtgvjigudwom --use-api` (deployment.md §4) and to confirm the `ALLOWED_ORIGINS` secret.

## 2026-12-15: Pricing cards, app-wide UI polish and motion pass (local only)

- **Pricing:**
  - One shared `PricingCards` component on `/pricing` and `/membership`. Each plan card shows the services that plan includes, with "Best value" on the plan that is cheapest per day.
  - When there are several plans, the best-value card shows the saving in pesos: the costliest-per-day plan bought enough times to cover the same days, minus this plan's price.
  - Signed-in members get a promo-code field; signed-out visitors get "Sign in to join".
  - A pricing FAQ, built from the `pricing` flag in `faqs.ts`, sits under the cards.
- **Phones:**
  - The journal filter form opens from a Filters button. The form opens automatically when a filter is set, and a Clear button appears when only a chip is active.
  - Sign out moved from the top bar into the avatar menu.
- **Desktop:** the sidebar avatar menu was removed (owner request). The admin sidebar gained an Account link.
- **Empty states:** each now offers one next step.
- **Checkout stepper:** finished steps show a checkmark, and a progress bar fills as steps finish.
- **Motion** (checked against the `animate` skill rules):
  - Hover lift and zoom only apply with a fine pointer (a mouse) and when reduced motion is off.
  - Toasts enter with `@starting-style` transitions, not keyframes.
  - The Ctrl K command palette no longer animates.
  - The account menu now opens from its top-right corner, next to the avatar.
  - Skeletons pulse only with motion allowed.
  - Buttons use the app's `--ease-out` curve.
- **New command:** `npm run video:compress` makes a smaller copy of a video before upload. On the 8-minute library video it went from 32.3 MB to 10.0 MB; one frame of the original and a harder-compressed version could not be told apart. The audio has not been listened to.
- **Verified locally:**
  - typecheck, `check:standards` and `check:contrast`;
  - 262 Vitest tests and the production build;
  - full Playwright suite: 193 passed and 1 skipped (desktop and mobile);
  - desktop and mobile screenshots of the pricing page, membership page, journal, avatar menu and checkout, inspected.
- **Design research:** 21st.dev gave only component names and descriptions; Refero gave no content (the page is built by JavaScript); Dribbble was blocked; Mobbin was behind a login. No design values were taken from those sites.
- **Not verified:** none of this is deployed. Real devices and live data have not been checked.

## 2026-12-15: Local backups in `data/` (ADR 0011, option A)

- **Decision:** the owner chose option A: keep Supabase live and keep local backups. No Supabase data was read, changed or deleted.
- **Built:**
  - `data/` is git-ignored except its README;
  - `scripts/backup.mjs` adds `npm run backup` and `npm run backup:verify` and a `restore-storage` command;
  - `operations.md` §2 has the new backup and restore steps;
  - `deployment.md` has a "Development project" step.
- **Gap found and fixed in the docs:** the earlier backup command dumped only `public` and `private`, so a restore would have lost every member login. The new backup also dumps `auth` data.
- **Verified locally:**
  - 11 unit tests (`scripts/backup.test.mjs`): safe Windows file names, folder paging, eTag reuse, checksum verification.
  - An end-to-end run against a fake Storage server on this PC:
    - the first backup downloaded 5 files; the second downloaded 0 and linked 5;
    - names `CON`, `a:b.png` and `r.jpg`/`R.jpg` became separate safe files;
    - verify passed;
    - restore refused the source project, a dry run uploaded nothing, and `--apply` uploaded 4 and skipped 1 that already existed;
    - a wrong key exited 1 with HTTP 401.
  - A run without `pg_dump` reported "Backup NOT complete" with exit 2.
- **Not verified:**
  - Any run against hosted Supabase. The secret key and database password are not yet in `data/backup.env`, and the Supabase CLI is not logged in.
- **First real storage backup (2026-12-15, `--storage-only`):** it listed 6 hosted buckets: `course-media`, `trade-charts`, `public-assets`, `payment-receipts`, `community-media` and `library-media`. It downloaded 1 object (in `library-media`) and verify passed. The legacy JWT `service_role` key worked for listing and downloading. The other buckets returned 0 objects. That the counts match the dashboard was not checked independently. The database dump is waiting for the database password.
- **Installed:** PostgreSQL 17.12 client tools from EDB's portable binaries zip, into `%LOCALAPPDATA%\Programs\pgsql17`, without admin rights. The Authenticode signature was valid (EnterpriseDB Corporation). The script finds them there, and a test run against a closed port failed as expected, with the password absent from the output.
  - How real Storage handles `sb_secret_` keys sent only as `apikey`.
  - The database restore drill, including whether `--disable-triggers` is allowed on Supabase.

## 2026-12-14: Receipt 1 MB limit, public content and policies, hero button labels

- **Receipts (local only):**
  - The browser shrinks images over 1 MB to WebP or JPEG (long side 2000 px). It refuses PDFs over 1 MB and sources over 20 MB.
  - Migration `20261214002300_receipt_limit.sql` sets the `payment-receipts` bucket limit to 1 MB, and `submit_payment_proof` refuses `receipt_too_large` and `receipt_type_invalid` based on `storage.objects.metadata`.
  - Verified locally: 5 new PGlite tests (allowed and refused) and 7 unit tests; the bank-transfer, payment-configuration and staff-operations suites pass.
  - **Not verified on hosted Supabase:** the migration is not applied yet, and it is unconfirmed that hosted Storage writes `metadata.size` and `metadata.mimetype` as the check expects. Shrinking a real phone screenshot in Edge and Safari has not been checked by hand.
  - Feasibility of OCR and automatic activation: `docs/payments/verification-feasibility.md`.
- **Public content:**
  - Rewritten policies, all still marked draft: terms, membership and access, payments, refunds and cancellation, mentorship, privacy (with cookies and local storage), intellectual property, risk, educational disclaimer, community.
  - New About, Contact and support, and FAQ pages, a `/legal` index, and footer, sign-up and checkout links. The audit is in `docs/legal/content-audit.md`.
  - Operator details are placeholders until the owner supplies them.
- **Landing:** the hero buttons now read "Request invitation" and "Explore courses".

## 2026-12-14: Landing redesign around the intro video, polish pass and AI-slop cleanup

- **Hero:** the intro video replaced the illustrative hero chart as the hero media. On mobile it comes straight after the headline, so it is on the first screen; on desktop it spans the right column. The poster is now the fully annotated chart frame (frame 530, 17.7 s: support, resistance, entry, stop, 3.0R target, no caption); the end card was dropped as the poster because its "Request your invitation" picture sat beside the real button. A neutral play button with a "Watch the intro 0:42" chip plays it with sound on click, and the native controls appear after that. The separate video section and the hero chart code were removed. The journal section keeps its example ticket.
- **Owner's "17 design polish tips" list, applied app-wide:**
  - Tip 2: Open Graph and Twitter meta, a 1200×630 `og-image.jpg` made from the approved end card, `theme-color`, and the title "DrieNova · Private trading mentorship" (it was "Drienova").
  - Tip 3: the video is 30 fps.
  - Tip 5: `whitespace-nowrap` on every Button and ButtonLink.
  - Tip 6: an eased multi-stop `.scrim-bottom` replaces the two-stop overlay gradient.
  - Tip 9: `::selection` is now 38 % accent with ink text; the old soft accent was nearly invisible on the dark canvas.
  - Tip 11: the focus ring is kept; the hero play button has its own ring.
  - Tip 12: `body { overflow-x: clip }`, plus a new `layout.spec.ts` that turns the clip off and fails if any public, member or admin page lays out wider than the viewport.
  - Tip 15: `min-h-dvh` and `min-h-[calc(100dvh-…)]` became `svh`. Fixed heights and dialog max-heights stay on `dvh`.
  - Tip 16: a `--shade` token (ink hue) replaces `shadow-black` and the hard-coded hex shadows.
  - Tip 17: `hanging-punctuation` on blockquotes.
  - Tips 4 (one-hue neutrals), 10 (design system) and 13 (no thin small text) already held. Tip 7: JetBrains Mono's zero is already dotted, so it can't be confused with O. Tip 14 (urgency) was deliberately not applied: Financial Content Compliance forbids pressure copy.
- **AI-slop cleanup:** the research sources are listed in the conversation. Removed: the decorative radial glow behind the hero, the pill badge above the H1, and the 2×2 grid of icons in boxes. "What you get" is now a list of rows like the journal anatomy list, with a specific headline instead of "Everything a serious learner needs, in one quiet place."
- **App-wide AI-slop audit:** every screen outside the design lab was scanned for each tell in the research.
  - Removed the sign-in pages' decorative backdrop: two blurred accent blobs, a masked grid, wavy SVG lines and an accent-tinted shadow. The form now sits on a plain canvas.
  - Merged the journal's four floating stat cards into one ruled strip.
  - Kept, with reasons: course and study-path cards (clickable, with media), plan cards (each holds a form), the left stripe on the selected journal row (it marks selection), the updates timeline line, and the admin QR preview's dot grid (it marks a preview canvas). Form field grids aren't cards.
  - Not found anywhere: indigo or violet, emoji used as icons, pill badges, icon-in-box tiles (the only icon boxes are close buttons), ALL CAPS without tracking, or generic AI marketing words (the only hit was a code comment).
- **Checks:**
  - `npm run ci` passed: standards, typecheck, 227 Vitest tests, contrast and build.
  - The full Playwright suite passed: 149 passed, 1 skipped on purpose.
  - After the final hero tweaks (poster frame, column balance), the standards gate and typecheck passed again, and app, layout and motion specs passed (56).
  - The new tests check that the video is in the first viewport on desktop and mobile, that it plays from the hero button (`currentTime` > 0.5 s, no media error), and that no page scrolls sideways.
  - Screenshots inspected: the hero in dark and light themes at 1024, 1366 and 1600 px; mobile 390 px; the feature rows.
  - After the app-wide audit, `npm run ci` hit the known host-load flake: one PGlite test timed out at 60 s and one Vitest worker failed to start. Re-run with `--maxWorkers=4`, all 227 tests passed; contrast (156 pairs) and the build passed too.
  - The full Playwright run then showed 147 passed and 2 failed. Both failures were the new sideways-scroll test timing out with 7–8 pages in one test on a slow 17-minute run. It was split into one test per page; 44 passed (22 pages × desktop and mobile).
  - Screenshots inspected: the sign-in page and the journal stats strip, on desktop and mobile. The link preview on real social apps and playback on the deployed site are unverified.

## 2026-12-14: Landing intro video

- The owner approved the narrated intro (`output/drienova-ad/DrieNova-landing-intro-v3-voiced.mp4`, 42.5 s). It was re-encoded for the web: H.264 CRF 25, AAC 128 kb/s, faststart, 1920×1080. That cut it from 12.3 MB to 5.2 MB; frames at 17 s and 21 s were inspected and the text stays sharp. It is saved with a 1280 px poster and an English WebVTT captions track (timed from `make_audio.py`) in `apps/web/public/media/`.
- On the landing page it sits in a new "In 42 seconds" section below the hero. It uses a native `<video>` with controls and `preload="none"`, has no autoplay and reserves a 16:9 box, so nothing loads until a visitor presses play and the layout doesn't shift. The CSP already allows `media-src 'self'`.
- The landing Playwright test (desktop and mobile) checks: the video has no autoplay and `preload="none"`, there is no `.mp4` request on load, and the poster, the captions track and the files are served with the right types. A temporary test played the video in Edge: it advanced 2.5 s at 1920×1080 with no media error and 1 text track. Section screenshots inspected at desktop and mobile. Typecheck passed.
- The four "human" slots still use the fallback footage (see `script-v3.md`). Playback on the deployed Cloudflare site is unverified.

## 2026-12-14: Chart library (phase 1) and Account password dialog

- New migration `20261214002200_chart_library.sql`: the `chart_library` table, the private `chart-library` bucket (2 MB, PNG/JPEG/WebP), `can_view_chart`, and the `authorize_media('library_chart')` branch (ADR 0010). It is applied in PGlite only. **Not yet on hosted Supabase; `get-signed-media` must be redeployed** for the new kind.
- DB tests (8, PGlite, real migrations) check both sides of each rule:
  - members list and sign published charts;
  - accounts without a membership see them listed but cannot sign;
  - an ended membership locks the image;
  - drafts and scheduled charts are hidden from members;
  - anonymous and suspended accounts are refused;
  - only `aal2` admins can write;
  - bad symbols, timeframes and paths are rejected;
  - every app timeframe and setup is accepted;
  - writes are audited.
- Playwright (desktop and mobile, fixtures):
  - the Journal tab and filters;
  - no media requests while listing;
  - the viewer with its note and lesson and journal links;
  - download with a readable file name;
  - the locked state with an upgrade link;
  - admin upload: a 2400×1200 source came out at 2000×1000, the watermark corner differs from the flat background while the rest of the image is unchanged, and the symbol is normalised (` btc usdt ` saved as `BTCUSDT`).
  - Screenshots inspected.
- Account: password change moved into a dialog (current, new, confirm). The current password is checked by Supabase Auth sign-in before `updateUser`; a "Sign out other devices" row was added. A real password change against hosted Auth is unverified.
- `npm run ci` passed: standards OK (207 files, 22 migrations), typecheck, 227 Vitest tests, contrast and build. Full Playwright: 141 passed, 1 skipped on purpose. `deno check` of both edge functions passed.

## 2026-12-13: Production journal 400, CSP font block, UI consistency

- After the Cloudflare build variables were set, the live site served the current bundle. Home and the journal then failed in production with HTTP 400. A read-only request with the public key returned `42703 column trade_updates.chart_path does not exist`. The web build reads that column, but hosted Postgres lacks migration `20261208002100_trade_update_charts`. Tables from `…1700` and `…1800` and the `verify_signin_setup` function from `…2000` respond, so only `…2100` is missing. The fix is to apply that migration; no code change is needed. Applying it in production is pending owner approval.
- The live CSS inlined one small woff2 subset as a `data:` URI, which `font-src 'self'` blocks. The Vite build now never inlines fonts. The rebuilt CSS has 0 `data:font` URLs and 16 font files. A unit test covers it. The CSP is unchanged.
- The PostgREST schema listing returns 401 to the public key. Anonymous reads of `trade_updates` and `notification_preferences` are refused (42501).
- UI changes:
  - App page titles and descriptions now align with the content column.
  - The Video Library categories are one dropdown.
  - The Account page uses settings rows.
  - Checkout copies only the destination number and the reference code. Its step labels are shorter and fit on one line on mobile. The redundant read-only "Amount paid" field was removed; the server still uses the order total.
  - The Risk Calculator page, route, navigation and tests were removed at the owner's request.
- Desktop (1366 × 900) and mobile (390 × 844) screenshots of Account, Video Library and Checkout were inspected. `npm run ci` passed: standards, typecheck, 211 Vitest tests, 156 contrast pairs and the build. This ran before the calculator removal and the font test. All 10 `staff-workflows` Playwright cases passed.
- Later the same day the owner ran `supabase/bundle.sql`, which contains only `20261208002100`, in the SQL Editor. A read-only request with the public key then returned `42501 permission denied` instead of `42703`, so `trade_updates.chart_path` now exists and anonymous reads stay refused. A signed-in journal read and the `get-signed-media` redeploy (still `404`) remain unverified.

## 2026-12-13: Scratch output untracked; Cloudflare build and temporary-password sign-in

- `output/` is now gitignored and its 285 files tracked on `main` are removed from git; local copies stay on disk. With it out of scope, `npm run ci` passed locally: standards OK (199 files, 21 migrations), typecheck, 211 Vitest tests, 156 contrast pairs and the build.
- Cloudflare build #50d80475 failed at **Building**, with **Build variables: None** in the dashboard. A clean clone built with `WORKERS_CI=1` and empty Supabase values reproduced the intended stop: `Missing Cloudflare build variables: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY`. Code cannot fix this: the two public values must be set in Cloudflare > drienova > Settings > Build > Build variables, then the build retried. Until then the live site keeps serving an older bundle.
- That older bundle labels the field "Email" and does not send temporary passwords to `activate-account`, so a temporary password is rejected by Auth (`/auth/v1/token` 400, "That email and password do not match an account"). The current code on `main` accepts a temporary password on **Sign in**.
- A synthetic `check_only` request to hosted `activate-account` returned `400` with `Access-Control-Allow-Origin` for `https://drienova.drienova.workers.dev`. The same request from `http://localhost:5173` returned no CORS header, so a local app pointed at production reports "Temporary password setup is unavailable". No real account or credential was used.
- Later full runs on the same machine took 213–275 s instead of 68 s and timed out up to five tests across unrelated suites (PGlite tests at 60 s, the spawned smoke CLI at 5 s). With `npx vitest run --maxWorkers=4` all 211 tests passed in 162 s. The default 21-file parallelism is sensitive to host load; no test change was made.
- Not verified: the Cloudflare build after the variables are set, and a real invitation sign-in on the live site.

## 2026-12-11: App review, release checks and localhost activation

- Four sequential agents covered architecture, implementation, review and optimization. See `output/drienova-production-readiness/plan.md`, `review.md` and `optimization.md` for scope, retained risks and the measured smoke improvement.
- The journal now lets members load older posts when the first page has no rows for the selected status. Home and Courses now offer retry when lesson or progress reads fail instead of reporting zero progress. Before and after screenshots were inspected at 1366 × 900 and 390 × 844. A mobile control initially sat under the bottom navigation and was moved into the empty state. The final visual harness passed 48 journal and 56 learning assertions.
- Final local checks passed for `npm.cmd test` (205 tests, including 40 smoke tests), 24 focused Playwright cases, type checking, production build, both Edge Function typechecks and all 156 contrast pairs. `npm.cmd run ci` remained blocked by two existing inline scripts in `output/leor-morph/viewer.html`. Protected standards updates remain open.
- The live site and `activate-account` passed the new smoke checks. A browser request with a synthetic username reached activation and got the expected invalid-credential response. The production project rejected preflights from localhost and the local app is configured to use that production project. Real invitations should be opened on the live site. No real credential or production account was used in the verification.
- Hosted `get-signed-media` still returned `404`. Hosted activation with a real invitation, controlled MFA rollout, and private media playback remain unverified. These app changes have not been deployed.

## 2026-12-09: First sign-in and Edge Function origins

- Production `activate-account` returned HTTP 204 to requests from the live Cloudflare app and localhost without an `Access-Control-Allow-Origin` header. The browser blocks those requests until the Edge Function's `ALLOWED_ORIGINS` includes the exact app origin.
- The sign-in form now reports a temporary-password service failure after Auth rejects the fallback sign-in. Desktop and mobile Playwright checks verified that distinction, ordinary credential rejection, and a successful password sign-in during a simulated service outage.

## 2026-12-09: Username-based member setup

- Staff can issue a member username and temporary password from Invitations. The recipient enters them on Sign in. Supabase Auth receives the chosen password only after the setup credential is verified and the new password passes validation.
- Local checks passed for 146 Vitest tests, the production build, both Edge Function typechecks, and eight focused Playwright cases. Desktop and mobile screenshots were inspected. The deployment bundle applied migrations 16–20, preserved MFA, and succeeded on repeat in PGlite.
- Production migration, Edge Function deployment and hosted sign-in remain unverified.

## 2026-12-08: Reset a pending account setup

- Staff can reset a pending temporary password from the invitation row. The database revokes the selected setup and issues its replacement in one transaction, preserving the recipient and role.
- The account-setup database test verified that the previous credential fails, the replacement verifies, and a non-owner cannot reset an admin setup. Six desktop and mobile Playwright cases passed with intercepted Supabase calls. Invitations and confirmation screenshots were inspected at 1366 × 900 and 390 × 844.
- The deployment SQL applied migrations through `20261208001900` in PGlite and succeeded on repeat. The recipient audit query distinguished an incomplete setup from an activated Admin signup. Production deployment and the reported recipient's account state remain unverified.

## 2026-12-08: Supabase configuration in Cloudflare Workers Builds

- A local production build with empty Supabase values reproduced **Backend not connected** and a disabled **Sign in** in Edge. The same inputs now stop Workers Builds with an error naming the missing variables.
- A build supplied with the existing project URL and public key enabled **Sign in**. Edge sent the configured URL and public key to an intercepted Supabase Auth endpoint. Wrangler had no authenticated Cloudflare session. The dashboard settings, new deployment and hosted sign-in remain unverified.

## 2026-12-07: Staff operations and member workflows

- The staff queue requests one set of counters. Payment and community lists load summaries, then fetch private receipts and post contents when staff open a row. A refund updates the order, access and audit records together. A journal outcome and the trade closure also commit together.
- Plan course changes apply to current and future memberships on that plan. Changes keep separate purchases independent. Expired setups can be replaced without asking staff for the verified email again.
- Local verification recorded 138 Vitest passes and 101 Playwright passes with one intentional duplicate screenshot skip. Browser tests used synthetic data at 1366 × 900 and 390 × 844. Standards, type checking, production build, token contrast and both Edge Function checks passed.
- The production entry JavaScript chunk measured approximately 699 kB minified and 209 kB gzipped, down from approximately 740 kB and 219 kB in the previous build. Vite still reports its large chunk warning.
- Hosted account activation, receipt upload and download, test transfers, refunds and media playback await the staging check in the deployment guide.

## 2026-12-07: Staff navigation, admin dialogs and account setup

- Shared sign-in, staff area switching, paged admin lists, plan creation and invitation setup are implemented in the workspace.
- The browser sweep recorded 93 passes and one intentional skip. After correcting activation to reuse the verified email, eight browser regression checks passed. The activation screenshots show the three password fields and the test verifies the subsequent MFA enrollment.
- The full local Vitest sweep passed 136 tests. The three affected PGlite test files passed all 20 tests after the activation correction. Deno checked both Edge Functions. The standards, production build and contrast checks passed.
- Hosted migrations, `activate-account` deployment, real confirmation email and real media uploads remain unverified.

## 2026-12-06: Admin MFA switch (off before release) and role invitations

- **Owner decision:** turn off the admin two-step requirement until release. Recommended against first, then built as a database switch: `private.security_config.admin_mfa_required` (migration `20261206001200`), read by `is_admin()`, `is_owner()` and the app's `RequireAdmin` through `public.admin_mfa_required()`. Ships **off**. A missing row counts as required. No API role can change it.
- **Role invitations** (migration `20261206001300`): the owner can issue Admin invitations in Admin → Invitations; sign-up with one grants `admin` and writes a `grant_role` audit row. Admins can issue member invitations only; owner invitations are refused.
- **Tests:** DB tests run with the switch on (`createDb()`), so all MFA tests still guard the release behaviour. New: 4 switch tests, 6 role-invitation tests.
- **Checks run:** `npm run ci` exit 0 (standards OK, 133 Vitest tests, 144 contrast pairs, build). Playwright on port 5183: 79 passed, 1 skipped. `supabase/bundle.sql` (2 migrations) applied to PGlite after the first 11 migrations: switch off, 2 versions recorded; a second run was refused.
- **Not verified:** the bundle on the hosted project; the new Role field in a browser screenshot.
- **Open release gate:** turn the switch back on (deployment.md §6).

## 2026-12-06: Cloudflare Worker deploy config; demo mode removed

- **Cloudflare:** the owner created a Worker (not a Pages project). Its build failed at `npx wrangler deploy` with "application detection logic has been run in the root of a workspace". Fix: root `wrangler.jsonc` serving `apps/web/dist` as static assets with SPA fallback. A local `wrangler@4.171.0 deploy --dry-run` read 48 asset files. The hosted build after the push was **not observed by Claude**.
- **Env:** Vite now reads env files from the repository root (`envDir`). A local build with the owner's root `.env` contained the Supabase project URL.
- **Demo mode removed** (owner decision): `lib/demo/`, `tests/e2e/demo.spec.ts` (7 tests × 2 projects), the "Demo" tag, demo notices, the demo Playwright server and the `VITE_DEMO_MODE` define. Standards 1.0.1 replaces the "mirror data paths in demo backend" rule.
- **Checks run:** `npm run ci` exit 0 (standards OK, 123 Vitest tests, 144 contrast pairs min 4.64, build). Playwright full suite on port 5183: 79 passed, 1 skipped.
- **Coverage lost:** the demo tests were the only browser tests of the video library, membership page, owner MFA sign-in and checkout steps. Those flows now have no browser test until they run against the hosted project.
- **Sign-up from the Supabase dashboard fails** with "Database error creating new user". This is expected: the invitation trigger refuses accounts without a code. The first owner is created as in deployment.md §6.

## 2026-12-06: Migrations applied to the hosted project (ttjnhjytdtgvjigudwom)

- **How:** the CLI could not log in (the browser sign-in failed), so all 11 migrations were applied through `supabase/bundle.sql` (`npm run db:bundle`) in Dashboard → SQL Editor, as one transaction that also records each version in `supabase_migrations.schema_migrations`.
- **Tested before use:** the bundle was applied to PGlite with the Supabase shim: 11 versions, 33 public tables, 0 without RLS. A second run was refused with nothing applied.
- **Hosted result, reported by the owner (not observed by Claude):** the check query returned 11 migrations and 33 public tables. The RLS count (expected 0) was not reported.
- **Not verified yet:** calls through real PostgREST and Auth, the edge function deploy, Auth settings (TOTP, password length, site URL), `pg_cron` order expiry, and Cloudflare Pages. `_headers` now names the project ref.

## 2026-12-06: Payment checkout redesign, payment-method configuration, verification research

From the owner's brief "Payment UI/UX and Verification Enhancement", with a checkout mockup.

- **Database:** migration `20261206001100_payment_configuration.sql`:
  - `payment_accounts.logo_path`;
  - `payment_submissions.remarks` and `account_snapshot` (backfilled, NOT NULL), so each proof keeps the account details it was paid to;
  - trigger `guard_submission_evidence` makes sent evidence immutable;
  - `submit_payment_proof` gains `p_remarks`;
  - settings `payment_review_eta` and `payment_checkout_note`, with text validation;
  - `public.payment_guidance()` for signed-in buyers only.
  - 9 new PGlite tests (`payment-configuration.test.ts`); the 18 bank-transfer tests still pass.
- **Checkout:** `/checkout/:orderId` follows the mockup:
  - breadcrumb and a 4-step stepper;
  - method cards with logos;
  - QR and transfer details with copy buttons;
  - proof form with reference, date, read-only amount, receipt and optional remarks;
  - verification note;
  - sticky order summary with deadline, estimated approval, status pill and timeline.
- **Admin → Payments:**
  - logo and QR upload, replace and remove (old files are kept for snapshots);
  - a live buyer preview;
  - checkout settings (payment window, approval time, note) and a read-only "manual review" verification method;
  - configuration history from `audit_logs`;
  - review cards show the snapshot and buyer remarks.
- **Demo backend:** mirrors logo, snapshot, remarks, `payment_guidance`, a staff-only guard on payment accounts and settings writes, setting validation and audit rows.
- **Research:** ADR 0008. No official API or webhook exists for personal GCash, Maya or BDO accounts or for static QR codes. Automatic confirmation needs a licensed gateway or aggregator, which ADR 0007 excludes. **Not built; awaiting the owner's decision.**
- **Checks run:**
  - `npm run typecheck`: exit 0.
  - `npm test`: 123 passed.
  - `npm run check:standards`: OK.
  - `npm run check:contrast`: 144 pairs, min 4.64:1.
  - `npm run build`: exit 0.
  - Playwright full suite: 89 passed, 1 skipped (before the new tests).
  - 2 new demo tests: 4 passed (desktop and mobile).
- **Screenshots inspected:**
  - checkout desktop dark, mobile dark and light, submitted state;
  - admin payments list, edit with preview, settings and history in dark and light.
  - One defect found and fixed: transfer details wrapped badly at 390 px, so labels now stack above values.
- **Not verified:** the migration on hosted Supabase (needs `npm run db:push`); real logo and QR uploads to `public-assets` (demo refuses uploads); a real transfer approved end to end.

## 2026-12-06: Video Library, per-video access, Membership page

Approved by the owner ("approve"). The three open questions were not answered, so the recommended defaults were used: "All registered members" means any active account; Saved is a filter inside the library; the access rules apply to library videos only (courses unchanged).

- **Database:** migration `20261206001000_video_library.sql`: `videos`, `video_progress`, `video_bookmarks`, `private.can_watch_video`, computed column `can_watch`, `authorize_media('video', ...)`, private `library-media` bucket; videos audited. 8 PGlite tests: every rule against member, course buyer and plain account; signing refused when locked; expired membership locks membership videos but keeps course-linked ones; drafts, scheduled and expired hidden; suspended accounts; constraint checks; admin-only writes with MFA; progress only for watchable videos and only as yourself; private bookmarks.
- **Edge function:** `get-signed-media` accepts `kind: 'video'`; **needs redeploying**.
- **Member app:** `/videos` (categories, search, continue watching, saved, locked labels), `/videos/:id` (resume, progress every 15 s and on pause/leave, refetch on expired link, save, locked state with the right next step), `/membership` (plan, benefits, active since, expiry, days left, status, renewal through the existing bank/QR checkout, payment verification status, periods, how to pay). Nav: Workspace (Home, Courses, Video Library, Journal, Community) and Personal (Membership, Account). The Account page links to Membership instead of repeating it. Course pages now say when a course is also included with a membership and that membership access ends with it.
- **Admin:** `/admin/videos`.
- **Checks run:** `npm run ci` passed (114 unit/web tests, 95 DB tests, build). Playwright: 89 passed, 1 skipped (after fixing my own test selectors and one real bug: a stale file error blocked saving drafts). Screenshots inspected: library (desktop, mobile), locked video, player error state, membership page.
- **Not verified:** real video playback, uploads and signed links (no storage in demo or PGlite); needs a hosted run.

## 2026-12-06: Invitations, admin-led community, separate admin sign-in, new logo and login slideshow

- **MEA:** not installed, and not simulated.
- **Invitations:** migration `20261206000800_invitations.sql`; sign-up is refused in the `auth.users` trigger without a valid code. 12 PGlite tests.
- **Admin-led community:** migration `20261206000900_admin_led_community.sql`. Members can no longer create posts (RLS: insert, update and delete need `is_admin()`, which needs MFA). Members comment, reply one level, edit or delete their own comments and report comments; comments can be turned off per post; feed order is pinned, then `published_at` descending; posts are audited. 11 PGlite tests cover member post refusal, admin without MFA, tampering, order, drafts, own-comment edits, comments off, reports, moderation audit, media validation, blocking and rate limits.
- **Separate admin sign-in:** `/admin/login`; accounts without a staff role are signed out with a message. The member sidebar no longer links to the portal; `/admin` redirects signed-out visitors to `/admin/login`. Demo account buttons were removed from the sign-in page; README lists the demo credentials.
- **Logo:** the owner's DN mark, redrawn as SVG (`LogoMark` in `components/brand.tsx`, `public/favicon.svg`, cache-busted `?v=2`).
- **Login slideshow:** real app screenshots, crossfade, dots, pause button, no autoplay under reduced motion; the desktop page fits the viewport (checked: scroll height equals viewport height + header border fixed).
- **Checks run:** `npm run ci` (typecheck, 106 unit/web tests, 87 DB tests, contrast, build) passed. Playwright (Edge, desktop and mobile): 87 passed, 1 skipped, after fixing two selectors. Screenshots inspected: login desktop and mobile, admin login, admin community.
- **Not verified:** a hosted Supabase run of the new migrations; media upload and signed URLs (the demo has no storage, and PGlite has no Storage API).

## 2026-12-06: Revised operating model, compliance assessment and legal drafts

The owner asked for a reassessment of requirements, the legal documents and the regulatory registrations for a private, invitation-only mentorship community run by one individual. They also asked to "invoke MEA".

- **MEA:** not installed, and **not simulated**. Research was done by web search in-session, with no agents.
- **QR reversal.** The owner's model asks for "direct QR bank transfers" a few minutes after "no QR for now". This was read as: static QR images of the owner's own accounts are allowed; gateway QR codes are not. The QR upload (Admin → Payments) and the QR display at checkout, removed earlier the same day, were restored. ADR 0007 is amended.
- **Delivered:**
  - `docs/legal/compliance-assessment.md`: requirements, registrations graded Verified, Reported or Open, a content review and open questions.
  - Six draft documents in `apps/web/src/features/legal/content.ts` (terms, mentorship agreement, payments and refunds, privacy, risk, community), shown at `/legal/*` with a draft banner.
  - `/legal/refunds` redirects to `/legal/payments`.
- **Main findings:**
  - The trade feed (live entry, stop and targets for paying members) is the main investment-adviser risk.
  - Invitation-only membership is not built.
  - Operator details are placeholders.
  - The app issues no invoices.
- **Ran after the final change:**
  - `npm run ci`: exit 0, with 88/88 tests and 144 contrast pairs at a minimum of 4.64.
  - Full Playwright suite: 81 passed, 1 skipped, including the new legal-documents test on desktop and mobile.
- **Screenshot inspected:** the mobile mentorship agreement page.
- **Not verified:**
  - The legal conclusions themselves. Several rest on secondary sources; see the assessment's §7.
  - The restored QR display, which has no automated test, because demo mode refuses QR uploads.

## 2026-12-06: Bank transfer only; payment and refund policies

The owner decided:

- No PayMongo, and no other payment gateway or intermediary. A gateway needs a registered organisation account.
- No QR codes for now.

The owner also supplied the text of two policies: a payment and refund policy, and a refund and cancellation policy.

- **What changed.**
  - Removed the `create-checkout`, `payment-webhook` and `reconcile-payment` edge functions and the PayMongo helper with its unit tests.
  - Removed the web app's gateway option, the `/checkout/return` page, the QR upload (Admin → Payments) and the QR display (checkout).
  - Order expiry is now a `pg_cron` SQL job.
  - Migration `20261206000700` sets the default `provider` to `manual`.
  - Published `/legal/payments` and `/legal/refunds`, linked from the footer, the member sidebar and the checkout page. See ADR 0007.
- **One wording change to the owner's text.** The payment policy said "using the official QR code provided by DrieNova". With QR codes dropped, that would be false, so it now reads "to the official DrieNova accounts shown at checkout". The rest is verbatim, apart from headings in sentence case.
- **Ran after the final change:**
  - `npm run ci`: exit 0, with 88/88 Vitest tests. Two new database tests check that orders default to `manual`.
  - Contrast: 144 pairs, minimum 4.64.
  - `deno check`: passed for `get-signed-media`.
  - Full Playwright suite on ports 5183 and 5184, before the policy pages: 79 passed, 1 skipped.
  - After the policy pages, `app.spec` and `demo.spec`: 36 passed, including a new policy-page test on desktop and mobile.
  - Production bundle: no `paymongo` string.
- **Screenshot inspected:** the desktop refund policy page.
- **Not built:** a way to record a refund and revoke access for a bank-transfer order. The gateway webhook was the only caller of that path.

## 2026-12-06: Demo mode with demo accounts

The owner asked for a demo account, without Supabase setup.

- **What was built.**
  - An in-browser sample backend, `apps/web/src/lib/demo/backend.ts`. It answers the auth, PostgREST, RPC, function and storage calls that supabase-js makes.
  - Two demo accounts: a member, and an owner who still goes through two-step verification.
  - A "Demo" tag in the app header.
- **When it runs.** Only with no backend configured, and only in dev or in a build with `VITE_DEMO_MODE=true`.
- **Bug found by the new test, and fixed.** The admin portal sent a freshly signed-in admin to `/dashboard`. Cause: route guards saw the new session before roles had loaded, and `refresh()` reused a stale session. Fix, in `lib/auth.tsx`: the session is published only after roles and the MFA level have loaded, and `refresh()` reads the live session. This also applies with a real backend.
- **Ran after the final change:**
  - `npm run ci`: exit 0, with 81/81 Vitest tests and 144 contrast pairs, minimum 4.64.
  - Full Playwright suite on ports 5183 and 5184, because the owner's own dev server was using 5173 and was left running: **77 passed, 1 skipped**. This includes `demo.spec.ts`, 3 tests × desktop and mobile:
    - member sign-in with the sample data;
    - a wrong password is refused;
    - owner MFA rejects a wrong code, accepts `123456`, then reaches `/admin`.
- **Bundle check.** A default production build contains no demo backend chunk and no demo URL string. A build with `VITE_DEMO_MODE=true` contains the chunk.
- **Limits.**
  - The demo is not a security boundary, and does not test RLS. RLS is covered by the PGlite database tests.
  - Demo changes reset on reload.

## 2026-12-06: Linear-style restyle, motion and front-end best practices

The owner asked for front-end best practices, then motion, then for the UI to look like Linear (linear.app screenshot as the reference).

- **Guidance used:** Modern Web Guidance (via `npx modern-web-guidance`) for forms and autofill, dialogs, `color-scheme`, reduced motion, view transitions and scroll-driven animation. Also `ui-ux-pro-max` and `frontend-design`.
- **Commands run, after the final change:**
  - `npm run ci`, which covers typecheck, Vitest, contrast and build. Result: **exit 0**, with **81/81** Vitest tests, **144** contrast pairs at a minimum of **4.64:1** and **0** pairs below 4.5, and a production build.
  - `npx playwright test` across all three specs, in Edge on desktop 1366×900 and on mobile (Pixel 7). Result: **71 passed and 1 skipped** (full run). The community restyle and a layout-width fix landed after that run, and the app and motion specs were re-run: **38/38 passed**.
  - The motion spec covers four things:
    - animations actually run when no motion preference is set;
    - rows are staggered;
    - under reduced motion, no animation runs and nothing is left hidden;
    - the theme cycle and `color-scheme`.
- **Screenshots inspected (images opened and looked at):**
  - Desktop: landing, dashboard, trades, community (before and after its fix), account, admin overview and admin trades.
  - Mobile: trades and dashboard.
  - **Issue found and fixed:** the community composer was wider than the post list. Cause: the app-page column used padding, and a child's own padding overrode it. The column is now set by width.
  - **Not inspected after the restyle:** the light theme in the app shell, the course, signup and admin promotions screens, and the command palette.
- **Not verified:** a real screen reader, Safari and Firefox, View Transitions in browsers other than Chromium, and a real device.

## 2026-12-06: design exploration (directive 2)

| Check | Command | Result |
|---|---|---|
| Type-check | `npm run typecheck` | Exit 0 |
| Design-lab interaction, a11y and screenshot suite (Edge) | `npx playwright test tests/e2e/design-lab.spec.ts` | 33 passed, 1 skipped (the screenshot matrix runs on the desktop project only) |
| axe-core, WCAG 2.0/2.1/2.2 A and AA, 5 concepts × light/dark × desktop/mobile | Same spec | 0 serious or critical violations |
| Screenshots, 1440/768/375 × light/dark × 5 concepts | Same spec | 30 PNGs in `tests/e2e/screenshots/design-lab/`, with no horizontal overflow. **12 of the 30 were opened and inspected:**<br>• All 5 concepts at 1440 light. A at 1440 light was opened again after its fix.<br>• B 1440 dark, after its fix.<br>• A 375 dark, B 375 light, C 768 dark, D 375 dark, E 375 light.<br>The other captures were checked only by the automated overflow test. |
| Defects found by that visual inspection | — | 5 found and fixed (listed in design-exploration.md §4). 1 keyboard race was found by the tests and fixed. |
| Token contrast | `npm run check:contrast` | 144 pairs; minimum 4.64:1; 0 below 4.5:1 |
| Production build excludes the design lab | `npm run build` | Exit 0. No DesignLab chunk; 33 files in dist. |
| Lesson player saves on pause (new) | Type-check, plus the lesson E2E | Exit 0 and 2 passed. **The pause save itself has no dedicated test.** |
| Full UI suite | `npx playwright test` | 61 passed, 1 skipped |
| Full Vitest | `npx vitest run` | 81 passed (51 database, 25 unit, 5 component) |

**Research gaps:** MasterClass was blocked by a Cloudflare challenge. Mobbin, Refero, Pageflows and Dribbble require login. None of these were studied.

**Fact correction found while writing docs:** `supabase db dump` runs `pg_dump` in Docker (source: supabase.com/docs/guides/self-hosting/restore-from-platform.md, and github.com/supabase/cli/pull/2). The deployment backup step now uses the plain PostgreSQL client `pg_dump`.

## 2026-12-06: platform build (directive 1)

| Check | Command | Result |
|---|---|---|
| Database: RLS, grants, commerce, promotions, payments, trades, community, hardening | `npm run test:db` (PGlite, real migrations) | 51 passed |
| Unit: money, time, access window, validation, PayMongo signature and normalisation | `npm run test:unit` | 25 passed |
| Components | Vitest web project | 5 passed |
| Edge functions type-check | `npx -y deno@2.9.6 check …` | All 4 passed |
| UI flows (Edge, intercepted Supabase, synthetic fixtures) | `npx playwright test tests/e2e/app.spec.ts` | 28 passed |
| Build | `npm run build` | Exit 0. Main bundle 459 kB (143 kB gzip); admin and member chunks lazy. |

Defects found during this phase and fixed:
- The `lesson_progress` upsert grant was missing; a regression test was added.
- FORCE RLS caused recursion and was removed.
- An inline script violated the CSP and was externalised.
- Promo codes could be brute-forced; a rate limit was added.
- Settings values were unvalidated; range validation was added.

## Not verified: open release gates

| # | Item | Why not | How to close |
|---|---|---|---|
| 1 | Migrations on a hosted Supabase project, through real PostgREST and Auth | Migrations applied 2026-12-06 (owner-reported counts); API and Auth calls not yet exercised | deployment.md §1–3; then repeat the key DB tests through the API |
| 2 | ~~A real PayMongo sandbox webhook~~ | Closed: no gateway is used (ADR 0007) | A real small bank transfer, approved end to end (deployment.md §5) |
| 3 | Concurrent promotion-cap race | PGlite has one connection | Parallel checkouts against the hosted DB |
| 4 | Deployed CSP and security headers | Nothing has been deployed | deployment.md §8.6 |
| 5 | Screen readers (NVDA, VoiceOver), real touch devices, forced colours | No such tools in this environment | Manual pass after the concept is chosen |
| 6 | Edge function count on Free (sources say 25 or 100) | Sources conflict | Check the dashboard; we use 2 Edge Functions |
| 7 | Whether scheduled calls prevent the Free inactivity pause | Undocumented | Observe on the deployed project |
| 9 | Admin MFA switch is off (pre-release owner decision) | Turned off on purpose before release | Run the `update private.security_config ...` line in deployment.md §6 before real members join |
| 8 | Independent security review | The owner asked for no agents | A human reviewer, or an agent if the owner later allows it |
