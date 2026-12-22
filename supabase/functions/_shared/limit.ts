import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { env, log } from './http.ts';

/** User id from the bearer token. The gateway has already checked the signature (verify_jwt = true). */
function tokenUser(req: Request): string | null {
  try {
    const part = (req.headers.get('Authorization') ?? '').split('.')[1] ?? '';
    const { sub } = JSON.parse(atob(part.replaceAll('-', '+').replaceAll('_', '/')));
    return typeof sub === 'string' ? sub : null;
  } catch {
    return null;
  }
}

function clientIp(req: Request): string {
  return req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
}

/** Keyed hash, so the counter table never holds an address or a user id. */
async function bucket(scope: string, who: string): Promise<string> {
  const text = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', text.encode(env('SUPABASE_SERVICE_ROLE_KEY')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, text.encode(`${scope}:${who}`)));
  return `${scope}:${[...mac.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Counts this request against the signed-in user, or the address when nobody is signed in.
 * If the counter itself is unavailable the request goes through: a limit must not lock members out,
 * and access is still decided by the database.
 */
export async function withinLimit(db: SupabaseClient, req: Request, scope: string, limit: number, windowSeconds: number): Promise<boolean> {
  const user = tokenUser(req);
  const { data, error } = await db.rpc('take_rate_limit', {
    p_bucket: await bucket(scope, user ? `user:${user}` : `ip:${clientIp(req)}`), p_limit: limit, p_window_seconds: windowSeconds,
  });
  if (error) log('rate_limit_unavailable', { scope, code: error.code });
  return error ? true : data !== false;
}
