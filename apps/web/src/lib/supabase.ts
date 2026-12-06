import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Only the public anon key belongs in the browser. Never put the service-role key in a VITE_ variable.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const hasBackend = Boolean(url && anonKey);

/**
 * Demo mode: with no backend configured, the app runs against an in-browser sample backend so it can be
 * explored straight away. Allowed in development, or in a build made with VITE_DEMO_MODE=true. A production
 * build without that flag never falls back to sample data; it shows the setup notice instead.
 */
const DEMO_ALLOWED = import.meta.env.DEV || import.meta.env.VITE_DEMO_MODE === 'true'; // fixed at build time
export const isDemo = DEMO_ALLOWED && !hasBackend;

export const isConfigured = hasBackend || isDemo;

function createDemoClient() {
  // The sample backend is loaded on first use, so it never weighs on a real deployment's bundle.
  const demoFetch: typeof fetch = async (input, init) => (await import('./demo/backend')).demoFetch(input, init);
  return createClient('https://demo.drienova.invalid', 'demo-anon-key', {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'drienova-demo-auth' },
    global: { fetch: demoFetch },
  });
}

export const supabase: SupabaseClient | null = hasBackend
  ? createClient(url!, anonKey!, { auth: { persistSession: true, autoRefreshToken: true, flowType: 'pkce' } })
  : DEMO_ALLOWED ? createDemoClient() : null;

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
export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke<T>(name, { body });
  if (error) {
    let message = 'Something went wrong. Try again.';
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const payload = (await ctx.json()) as { message?: string };
        if (payload.message) message = payload.message;
      } catch {
        /* keep default */
      }
    }
    throw new Error(message);
  }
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
