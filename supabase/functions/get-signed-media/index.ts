// POST /functions/v1/get-signed-media  { kind: 'lesson' | 'trade_chart' | 'trade_update_chart' | 'video' | 'library_chart', id: uuid }
// Authorization is decided by public.authorize_media() running as the caller (RLS + auth.uid()).
// Only then does the service role sign a short-lived URL. Signed URLs are not DRM: anyone holding
// the link can use it until it expires, so the TTL is kept short (settings.signed_url_ttl_seconds).
import { json, log, preflight, readJson, UUID_RE } from '../_shared/http.ts';
import { withinLimit } from '../_shared/limit.ts';
import { r2ReadUrl } from '../_shared/r2.ts';
import { callerClient, serviceClient } from '../_shared/supabase.ts';

const MEDIA_KINDS = new Set(['lesson', 'trade_chart', 'trade_update_chart', 'video', 'library_chart']);

// The link lifetime rarely changes: read it at most once a minute per warm instance.
let ttlCache = { seconds: 300, until: 0 };
async function linkSeconds(): Promise<number> {
  if (Date.now() < ttlCache.until) return ttlCache.seconds;
  const { data } = await serviceClient().from('settings').select('value').eq('key', 'signed_url_ttl_seconds').maybeSingle();
  ttlCache = { seconds: Math.min(Math.max(Number(data?.value ?? 300), 30), 3600), until: Date.now() + 60_000 };
  return ttlCache.seconds;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json(req, 405, { error: 'method_not_allowed' });

  let body: Record<string, unknown>;
  try {
    body = await readJson(req, 1024);
  } catch {
    return json(req, 400, { error: 'invalid_request' });
  }
  const { kind, id } = body;
  if (typeof kind !== 'string' || !MEDIA_KINDS.has(kind) || typeof id !== 'string' || !UUID_RE.test(id)) {
    return json(req, 400, { error: 'invalid_request' });
  }

  const db = serviceClient();
  const [allowed, { data, error }, ttl] = await Promise.all([
    withinLimit(db, req, 'media', 60, 60),
    callerClient(req).rpc('authorize_media', { p_kind: kind, p_id: id }),
    linkSeconds(),
  ]);
  if (!allowed) return json(req, 429, { error: 'rate_limited', message: 'Too many videos or charts opened at once. Wait a minute, then try again.' }, { 'Retry-After': '60' });
  if (error) {
    log('media_authorize_error', { code: error.code });
    return json(req, 500, { error: 'authorization_failed' });
  }
  const target = (data as Array<{ bucket: string; object_path: string; media_type: string }> | null)?.[0];
  if (!target) {
    // Same response for "does not exist" and "not allowed" so ids cannot be probed.
    return json(req, 403, { error: 'not_entitled', message: 'You do not have access to this content.' });
  }

  if (target.bucket === 'r2') {
    try {
      return json(req, 200, { url: await r2ReadUrl(target.object_path, ttl), mediaType: target.media_type, expiresIn: ttl });
    } catch {
      log('media_sign_failed', { kind: kind as string });
      return json(req, 404, { error: 'media_missing', message: 'This media file is not available yet.' });
    }
  }

  const { data: signed, error: signError } = await db.storage.from(target.bucket).createSignedUrl(target.object_path, ttl);
  if (signError || !signed) {
    log('media_sign_failed', { kind: kind as string });
    return json(req, 404, { error: 'media_missing', message: 'This media file is not available yet.' });
  }
  return json(req, 200, { url: signed.signedUrl, mediaType: target.media_type, expiresIn: ttl });
});
