# DrieNova architecture and interface review

DrieNova’s current architecture fits the product. Keep one web app and one Supabase project per environment. Keep the member and admin layouts distinct. Use the browser for navigation and presentation, and keep access, prices, payment approval and audit records in Postgres. The best next investment is making each staff workflow complete inside the app and making failures visible.

## Delivered

| Area | Change |
| --- | --- |
| Sign-in and account menu | Shared `/login`, role-based landing pages, preserved deep links and a legacy `/admin/login` redirect. Staff can switch areas from the account menu on desktop and mobile. The menu drops the repeated display-name line. |
| Admin design | Grouped navigation, a mobile page chooser, clearer page headings, and a reusable dialog with keyboard dismissal. Video, plans, course creation, journal entries, community posts, promotions and invitations open their editors on request. |
| Video and journal | Lists query a small page of summary columns. Opening a row loads details for that record. Video course options load only when the editor needs a course. |
| Membership plans | Staff can create, edit and publish plans in the app. New plans begin hidden. The list fetches only summary fields and the editor loads the selected plan. |
| Account setup | Staff verify the recipient’s email and prepare a setup link with a display-name suggestion and a random temporary password. Only owners can choose the admin role. The recipient enters the temporary password, the new password and its confirmation. The app uses the verified email from the setup record and signs the recipient in after activation. Regular self-signup retains its configured email confirmation. |
| Audit log | Rows expose a readable summary and expandable details. Future invitation audit entries retain the event and redact the code. Existing invitation codes are masked in the audit screen. Historical database rows retain their original contents. |

## Priorities

| Priority | Finding | Recommended change and acceptance check |
| --- | --- | --- |
| P1 | Admin Overview converts failed requests and missing counts into zeros. A network or permission error can look like zero revenue or open work. | Render an unavailable state with Retry per failed metric. Verify that a request failure shows unavailable while a successful empty period shows zero. [Overview query](../../apps/web/src/features/admin/AdminOps.tsx) |
| P1 | Posting a journal outcome writes the update and closes the trade in separate requests. A failed second write can leave a posted outcome on an open trade. | Add one audited Postgres operation for both changes. Test rollback and repeat submission. [Journal writes](../../apps/web/src/features/admin/AdminContent.tsx) |
| P1 | Admins can approve or reject bank-transfer proofs. There is no workflow to record a manual refund and revoke the associated access in the same operation. | Build a refund-recording action for already refunded transfers, with a reference, audit reason and idempotent order and entitlement updates. [Payment review](../../apps/web/src/features/admin/AdminPayments.tsx) · [Order revocation](../../supabase/migrations/20261206000300_rpc.sql) |
| P1 | Hosted migrations, email delivery and media service are independent of the web deploy. A working local app can still call an old hosted schema. | Add a staging release check for schema versions, account activation and email confirmation, payment proof and approval, and signed video playback. [Deployment](../../docs/deployment.md) |
| P2 | Chapter and lesson creation currently clears or refreshes the editor without checking the insert error. | Keep input on error, report the cause, and only clear after the row is confirmed. [Course editor](../../apps/web/src/features/admin/AdminContent.tsx) |
| P2 | Storage uploads and row saves are separate requests. A failed save or replacement can leave unused files behind. The same risk exists for community attachments and payment receipts. | Track upload attempts and clean up only objects proved to be unreferenced. Test a failed row write, a retry and a successful replacement with the previous file still usable until commit. [Videos](../../apps/web/src/features/admin/AdminVideos.tsx) · [Community](../../apps/web/src/features/admin/AdminCommunity.tsx) · [Receipts](../../apps/web/src/features/payments/BankTransferPage.tsx) |
| P2 | Promotion usage still reads redemption rows for the current page. The hosted API row cap can truncate counts for busy promotions. Community still loads a bounded feed with bodies and attachments up front. | Return grouped promotion counts from Postgres. Give staff a paginated community summary with attachment and comment details loaded when opened. [Promotions](../../apps/web/src/features/admin/AdminOps.tsx) · [Community](../../apps/web/src/features/admin/AdminCommunity.tsx) |
| P2 | Plans can sell journal and community benefits. Course bundles are stored in `plan_courses` and read by learning pages, but Plans has no course selector. | Add a course selector with an explicit decision about whether changing a plan should also change existing members’ access. Validate against one old membership and one new purchase. [Plan editor](../../apps/web/src/features/admin/AdminPayments.tsx) · [Learning access](../../apps/web/src/features/learning/queries.ts) |
| P2 | Member features already share typography and theme tokens, but dense admin tables, checkout states and small-screen layouts vary. | Standardize spacing, field labels, error states, table row actions and pagination as each feature is touched. Keep long course authoring on a page. Keep short create and edit tasks in dialogs. [Shared components](../../apps/web/src/components/ui) |
| P2 | The production build warns about a large initial JavaScript chunk. | Measure initial load on a mid-range mobile device. Split public and signed-in entry code after locating the largest dependencies. |

## Review coverage

The review covered the public and catalog entry points, sign-in and invitations, learning and video access, memberships, checkout and payment review, promotions, trading journal, community and moderation, reporting, audit and settings, and the Supabase migrations and Edge Functions behind them. All 22 literal RPC names in the web app and Edge Functions resolved against a local catalogue built from 15 migrations. The catalogue contains 67 public and private functions. The browser harness runs the real React app with synthetic Supabase responses. Database tests exercise migrations and permissions in PGlite. Hosted Auth, email, storage and deployment behavior remain unverified. The review used synthetic accounts, payments and invitation codes.

## Hosted rollout

1. Apply pending Supabase migrations in version order, including `20261206001500_account_setup.sql` and its preceding role-invitation and audit migrations.
2. Deploy `activate-account` with the project’s permitted browser origins. Staff must verify the recipient’s address before preparing an account through Invitations.
3. Use a disposable account to check password setup, automatic sign-in and role assignment. Repeat for an invited admin and verify the project’s MFA policy. Check that an ordinary administrator can prepare a member account and has no admin-role option.

See the [deployment guide](../../docs/deployment.md) for commands and [Supabase Auth admin createUser](https://supabase.com/docs/reference/javascript/auth-admin-createuser) for verified-email account creation.

## Verification

| Criterion | Steps and context | Evidence | Result |
| --- | --- | --- | --- |
| Account setup | Owner opens `/admin/invitations` at 1366×900 and 390×844, verifies the address and generates a temporary password | [Desktop](after-account-setup-desktop.png) · [Mobile](after-account-setup-mobile.png) | Verified with fixtures |
| First activation | Signed-out recipient opens their unique link at both viewports, enters the three password fields and reaches the staff MFA screen when required | [Desktop](after-activate-account-desktop.png) · [Mobile](after-activate-account-mobile.png) | Verified with fixtures |
| Area switching | Staff opens the account menu at both viewports, then switches to the member dashboard and back | [Desktop](after-admin-desktop.png) · [Mobile](after-member-mobile.png) | Verified with fixtures |
| Video library | Owner opens `/admin/videos` at both viewports, changes pages and opens a modal. The fixture records the 21-row request limit and verifies that course data loads on demand | [Desktop editor](after-video-dialog-desktop.png) · [Mobile list](after-videos-list-mobile.png) | Verified with fixtures |
| Plan creation | Owner opens `/admin/plans` at both viewports, creates a hidden plan, then edits and publishes it | [Desktop](after-plans-form-desktop.png) · [Mobile](after-plans-form-mobile.png) | Verified with fixtures |

Screenshots were opened and inspected. The repository browser sweep passed 93 tests with one intentional skip before the last activation correction. The final activation, shared sign-in, standard invitation signup and MFA browser regression passed eight checks. Separate desktop and mobile menu checks verified the badge spacing and both switch directions.

The repository test sweep passed 136 Vitest tests. Rerunning the three affected database test files after the activation correction passed all 20 tests. The standards, production build, 144 contrast-pair checks and Deno type checks passed. Hosted account activation, confirmation email for self-signup, storage writes and deployment require validation with the live stack.
