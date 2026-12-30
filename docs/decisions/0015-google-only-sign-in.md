# ADR 0015: Google is the only way to sign in

**Status:** proposed; built locally (2026-12-30), not deployed. Replaces the email step of ADR 0014.

- **Context:** confirmation emails need a sender domain the owner does not have, and temporary passwords mean manual work for every member. The owner asked for Google sign-in only.
- **Decision:** `/login` has one button, "Continue with Google". The first sign-in creates the account and profile. Password sign-in, sign-up, password reset, temporary-password setup and "Create account" in the admin portal are removed from the app; their old addresses lead to `/login`.
- **Flow:** Google → `/auth/callback` with a signed ID token → `signInWithIdToken` → Supabase checks the token's signature, audience and nonce. Google returns to DrieNova's own address, because its page shows that address; through Supabase it showed the project's. The page checks `state`, then opens the page first asked for, `/admin` for staff, or `/dashboard`.
- **Enforced on the server, in two places:**
  - Supabase's **Email** provider is switched off, which refuses password sign-in and sign-up through the API. Do this last, after the checks in deployment.md.
  - `private.activate_confirmed_account` activates only accounts that have a Google identity, so a password account made through the API gets no access.
- **Unchanged:** roles, two-step verification for staff, memberships, purchases, suspensions, invitations and `private.is_active_user`.
- **Existing accounts:** Supabase links a Google sign-in to an existing account when the address is the same **and verified on both sides**. The person keeps their user id and everything attached to it. Hosted Supabase has no switch for this. DrieNova adds no matching of its own.
- **Who loses access:** an account whose address is not a Google Account, and every username account (`@accounts.drienova.invalid`). List them before the Email provider is switched off, and move them by hand if there are any.
- **Making an admin:** the person signs in once, then the owner uses Members → Make admin. Admin invitation codes only work for accounts still waiting for a code.
- **Left in place:** the `activate-account` function and its database functions, so this can be reversed. Remove them in a later change.
- **Going back:** switch the Email provider on and deploy the previous web build. The database change is compatible with both.
