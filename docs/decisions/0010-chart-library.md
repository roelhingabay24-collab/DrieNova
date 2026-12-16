# ADR 0010: Chart library inside the Journal, admin-only, watermarked in the browser

Date: 2026-12-14
Status: Accepted

## Context

The owner wanted members to study and download annotated charts, and asked about live charts and live sessions. In two design rounds the owner accepted: learning-focused, members-only, free tools only, no live "enter now" calls; build a chart image library first, live sessions second, an optional live chart widget third.

## Decision

1. **Placement:** a "Chart library" tab inside the Journal (`/trades?view=charts`), not a new navigation item. The mobile bottom bar already has five items.
2. **Who adds charts:** only admins with an `aal2` session. This is enforced by RLS on `public.chart_library` and by storage policies on the private `chart-library` bucket.
3. **Fields:** image, title, symbol, timeframe, setup type (support & resistance, breakout, trend, range, reversal), a "what to notice" note, publish date, and optional links to a lesson and a journal entry. The database check constraints match the shared constants. A DB test inserts every value the app offers.
4. **Access:** every active account sees published charts listed. Only an active membership (any plan) can open the image, via `authorize_media('library_chart', id)` and `get-signed-media` (short-lived signed URL). Other accounts see the entry locked with "Upgrade to view". The computed column `can_view_chart` drives the lock in the UI; the database decides.
5. **Downloads and watermark:** members can view full-screen and download. The admin's browser resizes images to at most 2000 px, stamps "DrieNova · Education only" in the corner, and encodes WebP (JPEG fallback) under the bucket's 2 MB cap. This needs no server processing, so it stays on the free tier.

## Consequences

- One new migration (`20261214002200_chart_library.sql`) and a redeploy of `get-signed-media`, which gains the `library_chart` kind.
- The watermark is applied before upload, so the stored file is the watermarked one; there is no unwatermarked copy to leak.
- The watermark is not tamper-proof: anyone can crop it out. It marks the source; it is not DRM.
- Live sessions and the live chart widget are separate, later decisions.
