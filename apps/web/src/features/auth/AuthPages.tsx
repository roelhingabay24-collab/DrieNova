import { safeRedirectPath } from '@drienova/shared';
import { Check, KeyRound, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { ConfigNotice } from '@/app/guards';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { LoadingBlock } from '@/components/ui/misc';
import { homeForRole, isStaff, useAuth } from '@/lib/auth';
import { db, isConfigured } from '@/lib/supabase';
import { callbackProblem, finishGoogleSignIn, hasGoogleToken, readReturnPath } from './google';
import { GoogleSignIn } from './GoogleSignIn';

function AuthShell({ title, subtitle, children, footer }: {
  title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <div className="atmosphere mx-auto grid min-h-[calc(100svh-3.5rem)] w-full max-w-6xl items-start justify-items-center gap-16 px-4 py-10 md:items-center md:py-14 lg:content-center lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:justify-items-stretch">
      {/* The form stays the only interactive thing. On wide screens an example trading-plan page sits beside it:
          what members sign in for, shown rather than described. */}
      <div className="motion-rise w-full max-w-[460px] rounded-2xl border border-line bg-surface p-6 shadow-xl shadow-shade/10 sm:p-10 lg:flex lg:min-h-[min(40rem,calc(100svh-14rem))] lg:flex-col lg:justify-center lg:self-start">
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight sm:text-[34px]">{title}</h1>
        {subtitle && <p className="mt-2 leading-relaxed text-muted">{subtitle}</p>}
        <ConfigNotice />
        <div className="mt-6">{children}</div>
        {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
        <nav aria-label="Policies" className="mt-6 flex justify-center gap-4 text-sm">
          <Link to="/legal/terms" className="text-muted underline-offset-4 hover:text-ink hover:underline">Terms</Link>
          <Link to="/legal/privacy" className="text-muted underline-offset-4 hover:text-ink hover:underline">Privacy</Link>
        </nav>
      </div>
      <figure className="motion-rise hidden lg:block" style={{ ['--i' as string]: 2 }}>
        <div aria-hidden className="journal-plate h-[min(40rem,calc(100svh-14rem))] rounded-2xl border border-line shadow-2xl shadow-shade/30" />
        <figcaption className="mt-4 max-w-md text-sm leading-relaxed text-muted">
          Every trading plan starts with one question: where is the idea wrong? <span className="text-ink">Example notes, for illustration.</span>
        </figcaption>
      </figure>
    </div>
  );
}

function signInReturnPath(value: string | null) {
  const path = safeRedirectPath(value, '');
  if (!path) return null;
  try {
    const url = new URL(path, window.location.origin);
    const pathname = decodeURI(url.pathname);
    if (url.origin !== window.location.origin || /^\/(admin\/)?login\/*$/i.test(pathname)) return null;
    return safeRedirectPath(`${url.pathname}${url.search}${url.hash}`, '') || null;
  } catch {
    return null;
  }
}

function roleSafeNext(path: string | null, staff: boolean) {
  if (!path) return null;
  const adminRoute = /^\/admin(\/|\?|#|$)/.test(path);
  if (staff) return adminRoute ? path : null;
  return adminRoute ? null : path;
}

export function LoginPage() {
  const [params] = useSearchParams();
  const { loading, userId, roles } = useAuth();
  const requestedPath = signInReturnPath(params.get('next'));
  if (isConfigured && loading) {
    return <AuthShell title="Sign in to DrieNova"><LoadingBlock label="Checking your session" /></AuthShell>;
  }
  if (userId) return <Navigate to={roleSafeNext(requestedPath, isStaff(roles)) ?? homeForRole(roles)} replace />;
  return (
    <AuthShell title="Sign in to DrieNova" subtitle="New here? Your account is created the first time you continue."
      footer={<>Trouble signing in? <Link to="/contact" className="font-medium text-accent-text underline-offset-4 hover:underline">Contact us</Link></>}>
      <GoogleSignIn next={requestedPath} />
    </AuthShell>
  );
}

/** Google returns here with a signed token after the "#", which Supabase exchanges for a session. */
export function AuthCallbackPage() {
  const { loading, userId, roles, refresh } = useAuth();
  const [next] = useState(() => signInReturnPath(readReturnPath()));
  // The router keeps the address Google returned to, even after the address bar has been cleaned.
  const { search, hash } = useLocation();
  const [finishing, setFinishing] = useState(() => isConfigured && hasGoogleToken(hash));
  const started = useRef(false); // The token works once; never send it twice.
  useEffect(() => {
    if (!finishing || started.current) return;
    started.current = true;
    void finishGoogleSignIn(hash).then((ok) => (ok ? refresh() : undefined)).catch(() => undefined).finally(() => setFinishing(false));
  }, [finishing, hash, refresh]);
  if (finishing || (isConfigured && loading)) return <AuthShell title="Signing you in"><LoadingBlock label="Opening DrieNova" /></AuthShell>;
  if (userId) return <Navigate to={roleSafeNext(next, isStaff(roles)) ?? homeForRole(roles)} replace />;
  return (
    <AuthShell title="Sign in to DrieNova">
      <GoogleSignIn next={next} problem={callbackProblem(search, hash)} />
    </AuthShell>
  );
}

export function LegacyAdminLogin() {
  const [params] = useSearchParams();
  const next = signInReturnPath(params.get('next')) ?? '/admin';
  return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
}

/** Codes are 12 hex characters; accept pasted spaces, dashes and lower case. */
const normalizeInvite = (v: string) => v.toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 12);
/** Codes are shown in groups of four (ABCD-EF12-3456) so they are easy to read and compare. */
const groupInvite = (code: string) => code.match(/.{1,4}/g)?.join('-') ?? '';
type InviteStatus = 'idle' | 'checking' | 'valid' | 'invalid';

/**
 * Checks the code as soon as all 12 characters are in. This is only an early answer: the database checks
 * it again, with the email it may be locked to, when the code is redeemed.
 */
function useInviteStatus(code: string): InviteStatus {
  const [result, setResult] = useState<{ code: string; ok: boolean } | null>(null);
  const complete = code.length === 12;
  useEffect(() => {
    if (!complete || !isConfigured) return;
    let live = true;
    const t = window.setTimeout(async () => {
      const { data, error } = await db().rpc('check_invitation', { p_code: code });
      if (live) setResult({ code, ok: !error && data === true });
    }, 250);
    return () => { live = false; window.clearTimeout(t); };
  }, [code, complete]);
  if (!complete) return 'idle';
  if (result?.code !== code) return 'checking';
  return result.ok ? 'valid' : 'invalid';
}

const INVALID_INVITE = 'That invitation code is not valid. It may have expired or already been used.';
const WRONG_EMAIL_INVITE = 'This invitation was sent to a different email address. Sign in with that address, or ask for a new invitation.';

/** Existing accounts without access can still redeem their invitation. */
export function InvitationPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { invited, roles, email, refresh, signOut } = useAuth();
  const next = safeRedirectPath(params.get('next'), homeForRole(roles));
  const [code, setCode] = useState(normalizeInvite(params.get('invite') ?? ''));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const status = useInviteStatus(code);

  if (invited && !busy) return <Navigate to={next} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (code.length !== 12) return setError('Enter the 12-character code from your invitation.');
    if (status === 'invalid') return setError(INVALID_INVITE);
    setBusy(true);
    setError(null);
    const { error: err } = await db().rpc('redeem_invitation', { p_code: code });
    if (err && !/invitation_already_redeemed/.test(err.message)) {
      setBusy(false);
      return setError(/invitation_email_mismatch/.test(err.message) ? WRONG_EMAIL_INVITE
        : /invitation_invalid/.test(err.message) ? INVALID_INVITE
        : 'Could not apply the code. Try again.');
    }
    await refresh();
    navigate(next, { replace: true });
  }

  async function leave() {
    await signOut();
    navigate('/login', { replace: true });
  }

  const hint = status === 'checking' ? 'Checking the code…'
    : status === 'valid' ? 'Code found.'
    : 'Ask your administrator for the 12-character code if you have not received one.';

  return (
    <AuthShell title="Enter your invitation code"
      subtitle={<>Your account{email ? <> for <span className="text-ink wrap-anywhere">{email}</span></> : null} is waiting for an invitation code.</>}
      footer={<>No code? <Link to="/contact" className="font-medium text-accent-text underline-offset-4 hover:underline">Contact us</Link>
        <button type="button" onClick={leave} className="mx-auto mt-2 block font-medium text-accent-text underline-offset-4 hover:underline">Sign out</button></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <TextField label="Invitation code" value={groupInvite(code)}
          onChange={(e) => { setCode(normalizeInvite(e.target.value)); setError(null); }}
          error={error ?? (status === 'invalid' ? INVALID_INVITE : null)}
          name="invite" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={14} enterKeyHint="go"
          style={{ fontFamily: 'var(--font-mono)', letterSpacing: '0.06em' }} hint={hint} required autoFocus />
        <Button type="submit" className="w-full" size="lg" loading={busy} disabled={!isConfigured}>
          {status === 'valid' && <Check aria-hidden className="size-4" />}Join DrieNova
        </Button>
      </form>
    </AuthShell>
  );
}

/** Admins must enrol and verify a TOTP factor; the database grants admin power only to aal2 sessions. */
export function MfaPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { userId, refresh } = useAuth();
  const next = safeRedirectPath(params.get('next'), '/admin');
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isConfigured || !userId) return;
    let active = true;
    async function prepareFactor() {
      try {
        const { data, error: listError } = await db().auth.mfa.listFactors();
        if (!active) return;
        if (listError) { setError(listError.message); return; }
        const verified = data?.totp.find((factor) => factor.status === 'verified');
        if (verified) { setFactorId(verified.id); return; }
        const { data: enrolled, error: enrollError } = await db().auth.mfa.enroll({ factorType: 'totp', friendlyName: `DrieNova ${new Date().toISOString().slice(0, 10)}` });
        if (!active) return;
        if (!enrolled?.id || !enrolled.totp?.qr_code) {
          setError(enrollError?.message ?? 'Could not start two-step verification. Reload to try again.');
          return;
        }
        setFactorId(enrolled.id);
        setQr(enrolled.totp.qr_code);
        setSecret(enrolled.totp.secret);
      } catch {
        if (active) setError('Could not start two-step verification. Reload to try again.');
      }
    }
    void prepareFactor();
    return () => { active = false; };
  }, [userId]);

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    if (!/^\d{6}$/.test(code)) return setError('Enter the 6-digit code from your authenticator app.');
    setBusy(true);
    setError(null);
    const { error: verifyError } = await db().auth.mfa.challengeAndVerify({ factorId, code });
    setBusy(false);
    if (verifyError) return setError('That code did not work. Check the time on your device and try the newest code.');
    await refresh();
    navigate(next, { replace: true });
  }

  return (
    <AuthShell title="Two-step verification" subtitle="Required for the admin portal.">
      <form onSubmit={verify} className="space-y-4" noValidate>
        {qr ? (
          <div className="space-y-3 text-sm">
            <p className="flex items-center gap-2 font-medium"><ShieldCheck aria-hidden className="size-4 text-accent-text" /> Scan with an authenticator app</p>
            <img src={qr} alt="QR code for your authenticator app" width={176} height={176} className="rounded-lg bg-white p-2" />
            {secret && <p className="text-muted">Or enter this key: <code className="break-all font-mono text-ink">{secret}</code></p>}
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted"><KeyRound aria-hidden className="size-4" /> Enter the code from your authenticator app.</p>
        )}
        <TextField label="6-digit code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          name="one-time-code" inputMode="numeric" autoComplete="one-time-code" enterKeyHint="done" spellCheck={false} error={error} required />
        <Button type="submit" className="w-full" loading={busy} disabled={!factorId}>Verify</Button>
      </form>
    </AuthShell>
  );
}
