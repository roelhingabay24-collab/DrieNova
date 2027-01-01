# Deployment guide (serverless, free tier, no Docker)

Record each completed step and its result in `docs/evidence-ledger.md`.

**Do not deploy anything paid without the owner's written authorisation.** Payments are direct bank or e-wallet transfers verified by an admin; no payment gateway is used (owner decision, 2026-12-06).

## 0. You need

- A Supabase account with **one Free project**. Choose a region near Manila (for example Singapore).
- A Cloudflare account (Workers Free).
- The Supabase CLI, run without installing it: `npx supabase@latest …`. Node 24.

Docker is not needed. `db push` connects directly to the hosted database, and `functions deploy --use-api` bundles on Supabase's side.

**Development project (ADR 0011).** Do not point a local `npm run dev` at production. Every sign-up, upload and payment made while testing would land in live data.
1. Create a second Free project, for example `drienova-dev`.
2. Apply the migrations to it: `npx supabase db push --db-url <dev-db-url>`.
3. Put its URL and public key in the root `.env`.

Keep the production values only in the Cloudflare build variables and in `data/backup.env`.

## 1. Link the project

```bash
npx supabase login
npx supabase link --project-ref YOUR-PROJECT-REF
```

## 2. Apply the migrations

```bash
npx supabase db push --linked   # applies supabase/migrations/* in order; --linked never falls back to a local (Docker) database
```

**No CLI login or database password?** Run `npm run db:bundle`. It writes `supabase/bundle.sql` (git-ignored): every migration in one transaction, recording each version the same way `db push` does. Paste the whole file into Dashboard → SQL Editor → New query and click Run. If the dashboard warns about destructive operations, it means the `drop function` that replaces the old `submit_payment_proof`; confirm. For later migrations only, use `node scripts/bundle-migrations.mjs --from <version>`. A version that is already applied stops the bundle with an error, and nothing changes.

Do **not** run `supabase/seed.sql` against production. It is synthetic demo content.

In the Table Editor, confirm RLS is enabled on every public table, including `notification_preferences` and `lesson_practice`. Check the Security Advisor for RLS findings.

**Member home release (ADR 0020):** apply `20270102000100` and `20270102000200` before the web app goes live. No edge function or setting changes.

## 3. Auth settings (Dashboard → Authentication)

- **URL configuration.** Set the Site URL to `https://app.drienova.workers.dev`. Redirect URLs: `https://app.drienova.workers.dev/**`, and `http://localhost:5174/**` while testing locally. 
- **MFA.** Enable TOTP (`supabase/config.toml` has it on; `npx supabase config push` can apply it, or set it in the dashboard).
- **Passwords.** Minimum length 10, matching the client validation.
- **Email.** The built-in sender is rate-limited on Free. Fine for testing; configure custom SMTP before launch (an owner decision; free SMTP tiers exist).
- **Google sign-in (ADR 0015).** Google Cloud → OAuth client (Web application) with the redirect URIs `https://app.drienova.workers.dev/auth/callback` and, for local work, `http://localhost:5174/auth/callback`. Its client ID is also in `apps/web/src/features/auth/google.ts`; change both together. Put its client ID and secret in Authentication → Sign In / Providers → Google. Never store the secret anywhere else. Keep **Allow new users to sign up** on, or first sign-ins are refused.
- **Email provider: switch off last.** First deploy the web build, then check that the owner and a new member can sign in with Google, and list the accounts that cannot use Google: `select email from auth.users where email like '%@accounts.drienova.invalid' or id not in (select user_id from auth.identities where provider = 'google');`. Sections 5, 6 and 8a below describe the earlier password sign-in and apply only if it is switched back on.
- **Captcha (Bot and Abuse Protection).** Turn this on only after the site key is live; see section 8a.

## 4. Function secrets and deploy

Create `supabase/functions/.env` for the browser origins allowed to use media signing and account activation. The file is git-ignored.

```
ALLOWED_ORIGINS=https://app.drienova.workers.dev
```

```bash
npx supabase secrets set --project-ref YOUR-PROJECT-REF --env-file supabase/functions/.env
npx supabase functions deploy get-signed-media --project-ref YOUR-PROJECT-REF --use-api
npx supabase functions deploy activate-account --project-ref YOUR-PROJECT-REF --use-api
```

Replace `YOUR-PROJECT-REF` with the intended project in every command. `ALLOWED_ORIGINS` must contain the exact browser origin (scheme, hostname and port when present), without a path or trailing slash; comma-separate multiple origins.

Confirm both functions use `verify_jwt = true` as configured in `config.toml`. Include `http://localhost:5173` in `ALLOWED_ORIGINS` only on the project used for local testing.

Apply migrations through `20261214002200` and redeploy `activate-account` and `get-signed-media` before publishing the web build. `20261214002200` adds the chart library (ADR 0010); without the `get-signed-media` redeploy, members' **View chart** fails with `invalid_request`. The journal and Home read `trade_updates.chart_path` from `20261208002100`; without it every journal read fails with HTTP 400 (`column trade_updates.chart_path does not exist`). Apply migrations before the Cloudflare build goes live, because the web build expects the latest schema.

In **Admin → Members → Create account**, enter a username or a verified email. For an email, provide a display name and confirm ownership. Generate a temporary password and use **Copy setup details** to share the credentials privately. No confirmation email or invitation code is required. The member enters them on the live **Sign in** page and chooses a new password before Auth issues a session. Username accounts use an internal sign-in address with no inbox. An authenticated username user can change their password from **Account**.

`20261223000100` adds the request limits (ADR 0012) and faster read policies. Apply it, then redeploy both functions. The order is not critical: a function without its counter still answers and logs `rate_limit_unavailable`.

Use [live DrieNova sign-in](https://app.drienova.workers.dev/login) for invitations created in production. A local preview that points to production can render the sign-in form, but its browser origin cannot reach account activation. To test first sign-in on localhost, point the preview to a test Supabase project and allow that exact localhost origin on the test project.

Existing email-based setups can finish through their original setup link or enter their email and temporary password on **Sign in** after the update. Older invitation links take existing users through sign-in to redeem their code. If Invitations shows **Account setup needs a database update**, apply the pending migrations in order, redeploy `activate-account`, and refresh the page.

Redeploy a function whenever its implementation changes. Smoke-test Video Library playback and activate an account with a disposable test email before using either flow with members.

## 5. Receiving accounts and the checkout minimum

1. After step 6, sign in as the owner and open **Admin → Payments → Payment setup**. Add each bank or e-wallet account members should pay into, and mark it "Shown to buyers". Buyers cannot pay until at least one account is shown.
2. Check `settings.checkout_min_total_minor` in Admin → Settings. The default is 2000 centavos (₱20.00), an owner decision.
3. **Release gate:** buy one item with a real small transfer, submit the proof, approve it in Admin → Payments, and confirm that the order is `paid` and access opened.

## 6. Bootstrap the first owner

For a new deployment, bootstrap the first owner while keeping public registration closed.

1. In Dashboard → SQL Editor, create one invitation and copy the code it returns:

```sql
insert into public.invitations (code, note) values (private.new_invitation_code(), 'Owner bootstrap') returning code;
```

2. After verifying ownership of the email address, create the first owner in Dashboard → Authentication → Users → Add user. Sign in at `/login`, redeem the code at `/invitation`, then enrol TOTP at `/mfa`.
3. In Dashboard → SQL Editor, run this once:

```sql
insert into public.user_roles (user_id, role)
select id, 'owner' from auth.users where email = 'OWNER-EMAIL' -- replace
on conflict do nothing;
```

4. Sign out and sign in again at **`/login`**. Staff open the Admin console by default. Complete two-step verification when the site's policy requires it. Manage existing account roles through **Admin → Members**. Those changes use `owner_set_role` and are audited.
5. To add another administrator, the owner selects an active account in **Admin → Members → Make admin**.

**Admin MFA switch (pre-release).** Migration `20261206001200` adds `private.security_config`. It ships with the admin MFA requirement **off** (owner decision, 2026-12-06, before release). **Release gate:** turn it on before real members join:

```sql
update private.security_config set enabled = true where key = 'admin_mfa_required';
```

The web app reads the same switch, so no redeploy is needed.

## 7. Schedule order expiry

Pending orders, and the promotion uses they reserve, should be closed when they expire. Orders with a payment proof under review are kept. Access never depends on this job: a pending order grants nothing. Enable `pg_cron` under Dashboard → Database → Extensions, then run in the SQL Editor:

```sql
select cron.schedule('drienova-expire-orders', '*/15 * * * *', $$ select public.expire_stale_orders(); $$);
```

This runs inside the database, so it needs no edge function, secret or edge-function invocations.

## 8. Cloudflare Workers

1. In [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), open the `app` Worker. Its Git build runs from the repository root, with `npm run build` as the build command and `npx wrangler deploy` as the deploy command. `wrangler.jsonc` points to `apps/web/dist` and enables SPA routes such as `/login`.
2. In **Settings → Build → Build variables and secrets**, set `NODE_VERSION` to `24` and add both variables below. Vite embeds them into the browser bundle at build time. Use the same names in Preview settings if preview builds are enabled.

   | Build variable | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | `https://ttjnhjytdtgvjigudwom.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | The public `anon` key from the same Supabase project's **Settings → API Keys** |

   Only the public key belongs in the browser bundle. Keep the `service_role` key and Supabase secret keys in server-side environments. Leave `VITE_DESIGN_LAB` unset in production.
3. Confirm the Supabase URL matches the host allowed in `apps/web/public/_headers`. If the project changes, update the CSP before deploying.
4. In **Deployments → View Build History**, retry the latest production build so it picks up the saved variables. If `/login` shows **Backend not connected**, check both names and values in **Settings → Build** and confirm the new build deployed successfully. See the [Cloudflare build configuration guide](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#build-variables-and-secrets).
5. After the deploy:
   - Open `/login`, confirm **Sign in** is enabled, and check the browser console for CSP violations.
   - Sign in with an administrator-provided account, open a preview lesson, and make a test checkout.
   - Run `npm run smoke -- https://app.drienova.workers.dev --supabase-url https://ttjnhjytdtgvjigudwom.supabase.co` to check routes, assets, security headers and both function preflights. Use the matching site and project for staging. Omitting `--supabase-url` runs site checks only.

## 8a. Captcha on sign-in and password reset (Cloudflare Turnstile)

Public registration is disabled. Captcha protects sign-in and password resets. Existing accounts awaiting a code can still redeem it on `/invitation`.

Do the steps in this order. Turning captcha on in Supabase before the site sends tokens refuses every sign-in, including yours.

1. **Create the widget.** Cloudflare dashboard → **Turnstile** → **Add widget**. Name it `DrieNova`, add the hostname `app.drienova.workers.dev` (and `localhost` if you want it in development), and choose **Managed** mode. Cloudflare shows a **site key** (public) and a **secret key** (private).
2. **Give the site key to the build.** In the `app` Worker, **Settings → Build → Build variables and secrets**, add `VITE_TURNSTILE_SITE_KEY` with the site key. It is public, like the anon key. Never put the secret key in a `VITE_` variable.
3. **Deploy** (retry the latest build, or merge to `main`). Open `/login` and `/forgot-password`: forms work as before, and the check runs invisibly or shows a small box when Cloudflare wants an interaction. The browser console must show no CSP violations (`_headers` allows `https://challenges.cloudflare.com` for scripts and frames).
4. **Turn it on in Supabase.** Dashboard → **Authentication → Attack Protection** (Bot and Abuse Protection) → enable **Captcha protection**, provider **Turnstile by Cloudflare**, paste the **secret key**, save.
5. **Check.** Sign out and sign in again; activate a staff-prepared test account; request a password reset. Each must work. If sign-in fails with a captcha message, switch captcha off in Supabase first, then look for the missing build variable.

To turn it off: disable it in Supabase first, then remove the build variable. Without `VITE_TURNSTILE_SITE_KEY` the app sends no tokens and shows no widget.

Known limits: the "change password" dialog and the automatic sign-in after a temporary-password activation also go through Supabase sign-in. The dialog shows the widget; the activation screen falls back to "Sign in with your new password".

The function smoke checks require HTTP 204, the exact requesting origin, POST/OPTIONS, authorization/apikey/content-type/x-client-info headers and `Vary: Origin`. Function redirects fail. Requests time out after ten seconds. Exit codes are 0 for success, 1 for failed checks and 2 for invalid arguments. A passing preflight proves reachability and CORS only; it does not prove the deployed revision, gateway JWT enforcement, migrations, activation, authorization, signing or playback. No keys or credentials are needed.

## 9. Verify account setup, checkout and playback

Use a staging project with disposable staff and member accounts. Apply the migrations and deploy both functions before deploying the web build. Record the deployment version and result in the evidence ledger, without storing temporary passwords, signed URLs, or receipt files.

| Workflow | Pass condition |
|---|---|
| Invitation and activation | Public registration is blocked. Members can sign in with a staff-issued username or verified email and temporary password. Existing setup links still open the password form. A replaced setup stops working, and the new credential activates only once. |
| Staff routes | An owner reaches Overview and the queues. A member is routed to their dashboard and cannot call staff operations. Verify the configured MFA policy with the test staff account. |
| Payment review | Submit an authorized test transfer and open its receipt from the review dialog. Check that rejecting it shows the reason to the member and that approving the resubmitted proof opens the purchased item. |
| Refund | After a full test refund is sent, record it once. Review the order status and audit entry. Confirm that access from that order ends and another order still works. |
| Course and video playback | A signed-out visitor can open a preview. A member can play and resume an included lesson or library video. A member without access cannot obtain a signed URL for the paid asset. |

## 10. Rollback

- **Web:** in the Cloudflare Worker's **Deployments** tab, roll back to a known-good version.
- **Functions:** restore the known-good source for each affected function and deploy it explicitly to the intended project: `npx supabase functions deploy get-signed-media --project-ref YOUR-PROJECT-REF --use-api` and/or `npx supabase functions deploy activate-account --project-ref YOUR-PROJECT-REF --use-api`. Keep function/RPC compatibility, rerun both preflights and repeat the affected staging workflow.
- **Database:** migrations are forward-only. Write a new corrective migration. Before any risky migration, take a manual backup, because **Free does not include point-in-time recovery**.

  Do **not** use `supabase db dump` for this: it runs `pg_dump` inside a Docker container. Install the PostgreSQL 17 *client tools* instead, which need no Docker or server install. Use the session-pooler connection string from Dashboard → Connect:

  Then run `npm run backup && npm run backup:verify`. It dumps the app schemas, the member accounts (`auth`, data only) and every storage file into the git-ignored `data/backups/` (setup: `data/README.md`). A dump of only `public` and `private` is not enough, because it loses every login.

  Practise the restore in a scratch Supabase project (`operations.md` §2).
- **Payments:** while a fix is prepared, pause new checkouts by disabling the plans (`plans.enabled = false` in Admin) and hiding the receiving accounts. Proofs already submitted can still be reviewed.
