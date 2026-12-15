import { createClient, FunctionsFetchError, type SupabaseClient } from '@supabase/supabase-js';

// Only the public anon key belongs in the browser. Never put the service-role key in a VITE_ variable.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** With no Supabase project configured, the app shows a setup notice instead of working. */
export const isConfigured = Boolean(url && anonKey);

export const supabase: SupabaseClient | null = isConfigured
  ? createClient(url!, anonKey!, { auth: { persistSession: true, autoRefreshToken: true, flowType: 'pkce' } })
  : null;

export class NotConfiguredError extends Error {
  constructor() {
    super('The app is not connected to a backend yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }
}

export function db(): SupabaseClient {
  if (!supabase) throw new NotConfiguredError();
  return supabase;
}

/** Calls an edge function and surfaces its JSON error message, if any. */
export const FUNCTION_UNREACHABLE = 'The server could not be reached. Check your connection and try again.';
export const FUNCTION_NOT_DEPLOYED = 'This feature is not set up on the server yet. Please contact support.';

/**
 * Plain text for a failed Edge Function call. The function's own message wins; two platform cases get
 * their own text because "try again" cannot fix them: a function that was never deployed (the gateway's
 * 404 NOT_FOUND) and a request that never got a response (offline, or refused by CORS / ALLOWED_ORIGINS).
 */
export async function functionErrorMessage(error: unknown): Promise<string> {
  if (error instanceof FunctionsFetchError) return FUNCTION_UNREACHABLE;
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const payload = (await ctx.json()) as { message?: string; code?: string; error?: string };
      if (ctx.status === 404 && payload.code === 'NOT_FOUND' && !payload.error) return FUNCTION_NOT_DEPLOYED;
      if (payload.message) return payload.message;
    } catch {
      /* not JSON: fall through */
    }
  }
  return 'Something went wrong. Try again.';
}

export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke<T>(name, { body });
  if (error) throw new Error(await functionErrorMessage(error));
  return data as T;
}

/** Maps database error codes to plain explanations. */
export function friendlyError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  if (/rate_limited|Posting limit/.test(msg)) return 'You are posting too quickly. Try again later.';
  if (/row-level security|permission denied|forbidden/.test(msg)) return 'You do not have permission to do that.';
  if (/reason_required/.test(msg)) return 'Add a reason of at least 5 characters for the audit log.';
  if (/immutable/.test(msg)) return 'Published trades cannot be edited. Add a correction instead.';
  if (/duplicate key/.test(msg)) return 'That already exists. Use a different value.';
  return msg || 'Something went wrong. Try again.';
}
