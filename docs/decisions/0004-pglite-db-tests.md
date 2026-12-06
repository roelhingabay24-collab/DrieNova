# ADR 0004: Database tests on PGlite, with no Docker

**Status:** accepted (2026-12-06). The owner requires no Docker.

- **Context:** the usual approach, `supabase start`, needs Docker.
- **Decision:** run the real migrations in PGlite (Postgres compiled to WASM) behind a small shim. The shim provides roles, `auth.uid()` and `auth.jwt()`, `auth.users` and the storage tables. Tests switch actor with `set local role` and JWT claims.
- **Limits:**
  - One connection, so true concurrency is not tested.
  - The platform's own objects are imitated, not real.
  - PostgREST is not involved.

  The hosted-project checks in the evidence ledger close these gaps.
