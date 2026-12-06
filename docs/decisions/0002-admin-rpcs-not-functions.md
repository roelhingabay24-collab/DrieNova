# ADR 0002: Admin operations as audited Postgres RPCs, not edge functions

**Status:** accepted (2026-12-06)

- **Context:** The document proposed `admin-*` edge functions holding the service-role key. That approach means more invocations against the Free quota, more places holding a privileged key, and authorisation checks that are separate from the write.
- **Decision:** admin actions are SECURITY DEFINER RPCs (`admin_*`, `owner_set_role`). Each one calls `private.require_admin`, which checks role, `aal2` and an active profile, and requires a reason of at least 5 characters. The reason is set in a GUC that the audit trigger records in the same transaction. Helpers use `search_path=''`. There is no FORCE RLS: the definer helpers rely on owner bypass, and the grants are narrow.
- **Consequences:** the authorisation check and the change are atomic, and every change is audited. Admin logic lives in SQL and is covered by the PGlite tests.
