# ADR 0014: Open sign-up, activated by email confirmation

**Status:** superseded by ADR 0015 the same day. Its migration (`20261230000100`) was applied to hosted Supabase by the owner; the email link and its pages were never deployed.

- **Context:** the owner wants visitors to create an account, open the link in their email and land on the dashboard. Accounts needed an invitation code after sign-up, so people who confirmed their email were stuck. Earlier the same day public sign-up was switched off and staff created every account.
- **Decision:** confirming the email activates the account, through a trigger on `auth.users.email_confirmed_at`. Staff can still create accounts with a temporary password, and invitation codes still work.
- **Enforced in Postgres:** `private.is_active_user` is unchanged. An unconfirmed account gets nothing, and the browser cannot activate itself.
- **What it opens:** content for "any active account", including videos set to "all members", is available to anyone with a working email address. Memberships and paid courses are unaffected.
- **The email link** goes to `/confirm` with a one-time token (`supabase/templates/confirmation.html`), so it works in any browser or phone. Supabase's default link signs people in only in the browser where they signed up; elsewhere `/confirm` sends them to sign in.
- **Turning it off:** switch off "Allow new users to sign up" in Supabase. Staff-created accounts keep working.
- **Needs:** custom SMTP, because Supabase's built-in sender allows only a few emails an hour, and captcha is recommended (docs/deployment.md, section 8a).
