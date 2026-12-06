# ADR 0003: One get-signed-media function for lessons and trade charts

**Status:** accepted (2026-12-06)

- **Decision:** rename `get-lesson-playback` to `get-signed-media(kind, id)`. The function calls `authorize_media` **as the caller**, so RLS and entitlement rules apply. Only after that succeeds does it sign the URL with the service role. The TTL is clamped to 30–3600 s.
- **Consequences:** one audited path for all private media, and one function fewer.
