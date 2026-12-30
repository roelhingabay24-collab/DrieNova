import { db } from '@/lib/supabase';

/**
 * Public: Google shows it in the address of every sign-in. It must match the client in Supabase's Google provider.
 * The client secret stays in Supabase and is never needed here.
 */
const CLIENT_ID = '1093996360031-brgvbvoer8bjv41df9te0rnb2t13lft2.apps.googleusercontent.com';
const PENDING_KEY = 'drienova-google-sign-in';

/** What this tab remembers while the visitor is at Google. */
interface Pending { state: string; nonce: string; next: string | null }

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));

export const COULD_NOT_FINISH = 'Google sign-in did not finish. Try again.';

/**
 * Leaves for Google's account chooser. Google returns to this site rather than to Supabase, so its page names
 * this site's address (ADR 0015). Rejects only if that could not start.
 */
export async function startGoogleSignIn(next: string | null): Promise<void> {
  const pending: Pending = { state: random(), nonce: random(), next };
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  // Google puts the hash inside the signed token; Supabase checks it against the original, so a token taken
  // from anywhere else is refused.
  const hashed = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.nonce))));
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: CLIENT_ID, redirect_uri: `${window.location.origin}/auth/callback`, response_type: 'id_token',
    scope: 'openid email profile', state: pending.state, nonce: hashed, prompt: 'select_account',
  }).toString();
  window.location.assign(url);
}

/** The page asked for before sign-in. Untrusted, like any stored text: the caller checks it before use. */
export function readReturnPath(): string | null {
  return readPending()?.next ?? null;
}

function readPending(): Pending | null {
  try { return JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as Pending | null; } catch { return null; }
}

export const hasGoogleToken = (hash: string) => new URLSearchParams(hash.replace(/^#/, '')).has('id_token');

/** Exchanges Google's signed answer for a DrieNova session. Returns false if it was not asked for by this tab. */
export async function finishGoogleSignIn(hash: string): Promise<boolean> {
  const answer = new URLSearchParams(hash.replace(/^#/, ''));
  const token = answer.get('id_token');
  const pending = readPending();
  try { sessionStorage.removeItem(PENDING_KEY); } catch { /* nothing was stored */ }
  window.history.replaceState(window.history.state, '', window.location.pathname); // Keep the token out of the address bar.
  if (!token || !pending || answer.get('state') !== pending.state) return false;
  const { error } = await db().auth.signInWithIdToken({ provider: 'google', token, nonce: pending.nonce });
  return !error;
}

/** Why Google sent the visitor back without a session. Reported in the query or after the "#". */
export function callbackProblem(search: string, hash: string): string | null {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ''));
  const read = (key: string) => query.get(key) ?? fragment.get(key);
  const code = read('error_code');
  if (code === 'signup_disabled') return 'New accounts are closed right now. Contact DrieNova for access.';
  if (code === 'user_banned') return 'This account cannot sign in. Contact DrieNova.';
  if (read('error') === 'access_denied') return 'Google sign-in was cancelled. Try again when you are ready.';
  // A plain visit to this address is not an error.
  return read('error') || code || fragment.has('id_token') ? COULD_NOT_FINISH : null;
}
