# 0018. Video files on Cloudflare R2

Date: 2026-12-30. Status: accepted (owner). The first part of ADR 0011 option C, for files only: the database, sign-in and access rules stay on Supabase.

## Why

Supabase Free allows 1 GB of files, 50 MB per file and 5 GB of downloads a month. R2 includes 10 GB and does not charge for downloads (checked on Cloudflare's pricing page on 2026-12-30).

## Decision

- New videos go to a private R2 bucket when `videos_on_r2` is on. It is off by default. Existing videos are not moved. PDFs, receipts, charts and images stay in Supabase.
- `bucket = 'r2'` on `videos` and `lesson_assets` says where a file is. `authorize_media` still decides who may open it, and `get-signed-media` signs a short-lived R2 link.
- Staff upload straight from the browser to R2 with a link from the `video-storage` function. The database first checks the admin role, two-step verification and the total size. The link is signed for one path, size and type, and must be used within ten minutes.
- New uploads stop at `r2_limit_gb` (9 GB). Cloudflare only offers alerts for R2, not a hard limit. The largest file is 1 GB.
- Uploads that were never saved, and replaced files, are deleted after a day, a few at a time, when staff delete a video or storage is full.

## Setup

1. Private bucket `drienova-videos`. No public access.
2. CORS on the bucket: origins `https://app.drienova.workers.dev`, method `PUT`, header `content-type`.
3. An R2 API token with Object Read & Write on that bucket only.
4. Edge Function secrets: `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`. Never store them anywhere else.
5. Apply migration `20270101000100`, deploy `video-storage` and `get-signed-media`, deploy the web app, then turn `videos_on_r2` on.

Turning the setting off sends new videos to Supabase again. Videos on R2 keep playing as long as the secrets and the R2 subscription exist.

## Consequences

- The Content-Security-Policy lists the account's R2 address. It must change if the Cloudflare account changes.
- `npm run backup` does not copy R2 files. Keep the original of every video.
- Someone with a link can use it until it expires, as before.
