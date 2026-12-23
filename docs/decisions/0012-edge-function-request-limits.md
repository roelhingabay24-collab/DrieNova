# ADR 0012: Request limits for the Edge Functions

**Status:** accepted locally (2026-12-23); needs the migration and both function deploys

- **Context:** `get-signed-media` and `activate-account` had no limit. One script could use up the monthly function quota or collect media links in bulk.
- **Decision:** both functions count requests with `take_rate_limit` (a fixed-window counter in Postgres, service role only). Media: 60 a minute. Account setup: 30 in 10 minutes. The counter follows the signed-in user, or the address when nobody is signed in. Over the limit the answer is HTTP 429 with `Retry-After`.
- **Privacy:** the table holds a keyed hash, never an address or user id, and rows older than a day are cleared.
- **If the counter fails, the request goes through** and `rate_limit_unavailable` is logged. The limit protects quota; access is still decided by `authorize_media` and the setup checks.
- **Not added:** a load balancer. Cloudflare already serves the site from its nearest location, and there is one Supabase database, so there is nothing to balance between. Redis or another cache server was not added either (free tier first, no new runtime service).
- **Elsewhere:** sign-in, sign-up and password reset use Supabase Auth's own limits (Dashboard → Authentication → Rate Limits). Checkout uses ADR 0006. Direct table reads through PostgREST have no per-user limit; RLS and `max_rows` bound them.
