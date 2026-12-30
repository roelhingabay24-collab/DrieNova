import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/misc';
import { isConfigured } from '@/lib/supabase';
import { COULD_NOT_FINISH, startGoogleSignIn } from './google';

/** Google's own mark; its brand rules keep the colours and the white ground. */
function GoogleMark() {
  return (
    <span aria-hidden className="grid size-7 place-items-center rounded-md bg-white">
      <svg viewBox="0 0 48 48" className="size-4.5">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
    </span>
  );
}

/** The only way into DrieNova (ADR 0015). The same button signs in and, the first time, creates the account. */
export function GoogleSignIn({ next, problem = null }: { next: string | null; problem?: string | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(problem);

  // Pressing Back on Google's page can restore this one as it was left, still busy.
  useEffect(() => {
    const restore = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  async function start() {
    setBusy(true);
    setError(null);
    const failed = await startGoogleSignIn(next).catch(() => COULD_NOT_FINISH);
    if (!failed) return; // The browser is on its way to Google.
    setBusy(false);
    setError(failed);
  }

  return (
    <div className="space-y-4">
      {error && <Notice kind="error">{error}</Notice>}
      <Button type="button" size="lg" className="w-full" loading={busy} disabled={!isConfigured} onClick={() => void start()}>
        <GoogleMark />Continue with Google
      </Button>
      <p className="text-xs leading-relaxed text-muted">
        Trading carries a risk of loss. DrieNova is education, not financial advice. By continuing you agree to the <Link to="/legal/terms" className="underline">terms</Link>, <Link to="/legal/membership" className="underline">membership and access policy</Link> and <Link to="/legal/privacy" className="underline">privacy policy</Link>, and confirm you have read the <Link to="/legal/risk" className="underline">risk disclosure</Link> and <Link to="/legal/disclaimer" className="underline">educational disclaimer</Link>.
      </p>
    </div>
  );
}
