# Deployment guide (serverless, free tier, no Docker)

Version 0.1 (2026-12-06). These steps have **not yet been run against real accounts.** They follow the Supabase CLI and Cloudflare Pages documentation. Record each completed step and its result in `docs/evidence-ledger.md`.

**Do not deploy anything paid without the owner's written authorisation.** Payments are direct bank or e-wallet transfers verified by an admin; no payment gateway is used (owner decision, 2026-12-06).

## 0. You need

- A Supabase account with **one Free project**. Choose a region near Manila (for example Singapore).
- A Cloudflare account (Pages Free).
- The Supabase CLI, run without installing it: `npx supabase@latest …`. Node 24.

Docker is not needed. `db push` connects directly to the hosted database, and `functions deploy --use-api` bundles on Supabase's side.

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

## 3. Auth settings (Dashboard → Authentication)

- **URL configuration.** Set the Site URL to `https://YOUR-SITE.pages.dev`. Add redirect URLs for the same origin, plus `http://localhost:5173` for development.
- **MFA.** Enable TOTP (`supabase/config.toml` has it on; `npx supabase config push` can apply it, or set it in the dashboard).
- **Passwords.** Minimum length 10, matching the client validation.
- **Email.** The built-in sender is rate-limited on Free. Fine for testing; configure custom SMTP before launch (an owner decision; free SMTP tiers exist).

## 4. Function secrets and deploy

Create `supabase/functions/.env` for the browser origins allowed to use media signing and account activation. The file is git-ignored.

```
ALLOWED_ORIGINS=https://YOUR-SITE.pages.dev
```

```bash
npx supabase secrets set --env-file supabase/functions/.env
npx supabase functions deploy get-signed-media --use-api
npx supabase functions deploy activate-account --use-api
```

Confirm both functions use `verify_jwt = true` as configured in `config.toml`. Apply migration `20261206001500` before using **Invitations → Set up account**. Staff must verify the recipient’s address before issuing the setup link. Account setup uses that verified email, and regular sign-up follows the configured Auth email-confirmation policy. Include `http://localhost:5173` in `ALLOWED_ORIGINS` only on the project used for local testing.

If Invitations shows **Account setup needs a database update**, existing signup links still work. Apply the pending migrations in order, deploy `activate-account`, then use **Check again** in Invitations.

Redeploy a function whenever its implementation changes. Smoke-test Video Library playback and activate an account with a disposable test email before using either flow with members.

## 5. Receiving accounts and the checkout minimum

1. After step 6, sign in as the owner and open **Admin → Payments → Payment setup**. Add each bank or e-wallet account members should pay into, and mark it "Shown to buyers". Buyers cannot pay until at least one account is shown.
2. Check `settings.checkout_min_total_minor` in Admin → Settings. The default is 2000 centavos (₱20.00), an owner decision.
3. **Release gate:** buy one item with a real small transfer, submit the proof, approve it in Admin → Payments, and confirm that the order is `paid` and access opened.

## 6. Bootstrap the first owner

Sign-up is invitation-only (migration `20261206000800_invitations.sql`), so the first account needs a code made by hand.

1. In Dashboard → SQL Editor, create one invitation and copy the code it returns:

```sql
insert into public.invitations (code, note) values (private.new_invitation_code(), 'Owner bootstrap') returning code;
```

2. Sign up at `https://YOUR-SITE/signup?invite=CODE`, then enrol TOTP at `/mfa`.
3. In Dashboard → SQL Editor, run this once:

```sql
insert into public.user_roles (user_id, role)
select id, 'owner' from auth.users where email = 'OWNER-EMAIL' -- replace
on conflict do nothing;
```

4. Sign out and sign in again at **`/login`**. Staff open the Admin console by default. Complete two-step verification when the site's policy requires it. Manage existing account roles through **Admin → Members**. Those changes use `owner_set_role` and are audited.
5. **More admins:** the owner issues an invitation with Role = Admin in **Admin → Invitations**; the account created with it gets the admin role at sign-up (audited). Existing accounts: **Admin → Members → Make admin**.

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

## 8. Cloudflare Pages

1. Go to Workers & Pages → Create → Pages → Connect to Git, and choose this repository.
2. Build settings:
   - Framework preset: *None*
   - Build command: `npm run build`
   - Output directory: `apps/web/dist`
   - Environment variables:
     - `NODE_VERSION=24`
     - `VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co`
     - `VITE_SUPABASE_ANON_KEY=<anon key>`
3. **Before the first deploy**, replace every `YOUR-PROJECT-REF` in `apps/web/public/_headers` with the real project ref. Otherwise the CSP blocks every Supabase call.
4. SPA routing needs no configuration. With no top-level `404.html`, Pages serves `index.html` for unknown paths.
5. Do **not** set `VITE_DESIGN_LAB` in production.
6. After the deploy:
   - Open the site and check the browser console for CSP violations.
   - Sign up, sign in, open a preview lesson, and make a test checkout.
   - Run `curl -I https://YOUR-SITE.pages.dev`, and confirm the security headers are present.

## 9. Verify account setup, checkout and playback

Use a staging project with disposable staff and member accounts. Apply the migrations and deploy both functions before deploying the web build. Record the deployment version and result in the evidence ledger, without storing temporary passwords, signed URLs, or receipt files.

| Workflow | Pass condition |
|---|---|
| Invitation and activation | A member can sign up with a regular invitation. A prepared account uses the setup link, temporary password and new password fields. A replaced setup stops working, and the new credential activates only once. |
| Staff routes | An owner reaches Overview and the queues. A member is routed to their dashboard and cannot call staff operations. Verify the configured MFA policy with the test staff account. |
| Payment review | Submit an authorized test transfer and open its receipt from the review dialog. Check that rejecting it shows the reason to the member and that approving the resubmitted proof opens the purchased item. |
| Refund | After a full test refund is sent, record it once. Review the order status and audit entry. Confirm that access from that order ends and another order still works. |
| Course and video playback | A signed-out visitor can open a preview. A member can play and resume an included lesson or library video. A member without access cannot obtain a signed URL for the paid asset. |

## 10. Rollback

- **Web:** in Cloudflare Pages → Deployments, use "Rollback" on the previous deployment. Rollbacks are instant.
- **Functions:** check out the previous commit and run `functions deploy get-signed-media --use-api` again.
- **Database:** migrations are forward-only. Write a new corrective migration. Before any risky migration, take a manual backup, because **Free does not include point-in-time recovery**.

  Do **not** use `supabase db dump` for this: it runs `pg_dump` inside a Docker container. Install the PostgreSQL 17 *client tools* instead, which need no Docker or server install. Use the session-pooler connection string from Dashboard → Connect:

  ```bash
  pg_dump "$SUPABASE_DB_URL" --schema=public --schema=private --no-owner --no-privileges -Fc -f drienova-YYYYMMDD.dump
  ```

  Restore into a scratch Supabase project with `pg_restore` to test the backup; see `operations.md`. Keep dump files out of git, since they contain personal data. `auth` and `storage` objects are platform-managed and not included; storage files need a separate export.
- **Payments:** while a fix is prepared, pause new checkouts by disabling the plans (`plans.enabled = false` in Admin) and hiding the receiving accounts. Proofs already submitted can still be reviewed.
