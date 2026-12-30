import { db } from '@/lib/supabase';

const RETURN_KEY = 'drienova-return-path';

/** The page to open after sign-in. Kept in this tab, so the address given to Google and Supabase stays the same. */
function saveReturnPath(path: string | null) {
  try {
    if (path) sessionStorage.setItem(RETURN_KEY, path);
    else sessionStorage.removeItem(RETURN_KEY);
  } catch { /* Storage is blocked: the visitor simply lands on their home page. */ }
}

/** Untrusted, like any stored text: the caller checks it before use. */
export function readReturnPath(): string | null {
  try { return sessionStorage.getItem(RETURN_KEY); } catch { return null; }
}

export const COULD_NOT_FINISH = 'Google sign-in did not finish. Try again.';

/** Leaves for Google's account chooser. Returns a message only if that could not start. */
export async function startGoogleSignIn(next: string | null): Promise<string | null> {
  saveReturnPath(next);
  const { error } = await db().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}/auth/callback`, queryParams: { prompt: 'select_account' } },
  });
  return error ? COULD_NOT_FINISH : null;
}

/** Why Google or Supabase sent the visitor back without a session. Reported in the query or after the "#". */
export function callbackProblem(search: string, hash: string): string | null {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ''));
  const read = (key: string) => query.get(key) ?? fragment.get(key);
  const code = read('error_code');
  if (code === 'signup_disabled') return 'New accounts are closed right now. Contact DrieNova for access.';
  if (code === 'user_banned') return 'This account cannot sign in. Contact DrieNova.';
  if (read('error') === 'access_denied') return 'Google sign-in was cancelled. Try again when you are ready.';
  // A plain visit to this address is not an error.
  return read('error') || code || query.has('code') ? COULD_NOT_FINISH : null;
}
