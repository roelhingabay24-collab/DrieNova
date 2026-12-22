import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { env } from './http.ts';

/** Service-role client. Bypasses RLS: use only after the caller has been authorized. */
let service: SupabaseClient | undefined; // holds no per-request state, so warm instances reuse it
export function serviceClient(): SupabaseClient {
  return service ??= createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Client acting as the caller (anon or signed-in user), so RLS and auth.uid() apply. */
export function callerClient(req: Request): SupabaseClient {
  const authorization = req.headers.get('Authorization');
  return createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: authorization ? { Authorization: authorization } : {} },
  });
}

/** Returns the authenticated user id from the bearer token, or null. */
export async function requireUser(req: Request): Promise<string | null> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await serviceClient().auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}
