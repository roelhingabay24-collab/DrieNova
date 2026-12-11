import { safeRedirectPath, validateDisplayName, validateEmail, validatePassword } from '@drienova/shared';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { ConfigNotice } from '@/app/guards';
import { Button } from '@/components/ui/button';
import { Checkbox, TextField } from '@/components/ui/field';
import { LoadingBlock, Notice } from '@/components/ui/misc';
import { signInEmail, validateUsername } from '@/lib/account-login';
import { homeForRole, isStaff, useAuth } from '@/lib/auth';
import { callFunction, db, isConfigured } from '@/lib/supabase';

/**
 * Decorative backdrop for the sign-in pages: soft accent light, a faint grid and a quiet rising line.
 * Pure CSS/SVG in theme colours, so it works in light and dark and costs no image download.
 */
function AuthBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -left-40 -top-40 size-[640px] rounded-full bg-accent/10 blur-3xl" />
      <div className="absolute -bottom-56 -right-40 size-[720px] rounded-full bg-accent/15 blur-3xl" />
      <div className="absolute inset-0 opacity-[0.35] [background-image:linear-gradient(to_right,var(--line)_1px,transparent_1px),linear-gradient(to_bottom,var(--line)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_80%_30%,black,transparent_60%)]" />
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full text-accent">
        <path d="M-50 700 C 250 560, 450 760, 760 640 S 1250 420, 1650 520" fill="none" stroke="currentColor" strokeOpacity="0.10" strokeWidth="1.5" />
        <path d="M-50 760 C 300 620, 520 820, 820 700 S 1300 500, 1650 600" fill="none" stroke="currentColor" strokeOpacity="0.07" strokeWidth="1.5" />
        <path d="M-50 820 C 320 690, 560 870, 880 760 S 1340 580, 1650 680" fill="none" stroke="currentColor" strokeOpacity="0.05" strokeWidth="1.5" />
        <polyline points="1180,420 1260,360 1330,380 1410,300 1480,320 1560,230" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1.5" />
        {[[1180, 420], [1260, 360], [1330, 380], [1410, 300], [1480, 320], [1560, 230]].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="4" fill="currentColor" fillOpacity="0.25" />
        ))}
      </svg>
    </div>
  );
}

function AuthShell({ title, subtitle, children, footer }: {
  title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <div className="relative isolate flex min-h-[calc(100dvh-3.5rem)] items-start justify-center overflow-hidden bg-gradient-to-b from-bg to-surface-2/50 px-4 py-10 md:items-center md:py-14">
      <AuthBackdrop />
      <div className="relative w-full max-w-[460px] rounded-2xl border border-line bg-surface p-6 shadow-2xl shadow-accent/10 sm:p-10">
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
    </div>
  );
}

/** "New to DrieNova?" style divider with a label. */
function Divider({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-sm text-muted">
      <span className="h-px flex-1 bg-line" /> {children} <span className="h-px flex-1 bg-line" />
    </div>
  );
}

function focusFirstInvalid(form: Element) {
  requestAnimationFrame(() => {
    form.querySelector<HTMLElement>('[aria-invalid="true"], input:invalid, textarea:invalid, select:invalid')?.focus();
  });
}

function PasswordField({ label, value, onChange, error, autoComplete, hint, enterKeyHint = 'done' }: {
  label: string; value: string; onChange: (v: string) => void; error?: string | null;
  autoComplete: 'current-password' | 'new-password'; hint?: string; enterKeyHint?: 'done' | 'next' | 'go';
}) {
  const [show, setShow] = useState(false);
  return (
    <TextField label={label} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
      error={error} autoComplete={autoComplete} hint={hint} required
      // Stable name lets password managers save and fill; trailing slot keeps toggle vertically centered.
      name={autoComplete} enterKeyHint={enterKeyHint}
      trailing={
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={`${show ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted hover:text-ink pointer-coarse:size-10">
          {show ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
        </button>
      } />
  );
}

type FirstSignIn = { login_email: string; current_password: string };

function SignInForm({ initialEmail = '', onFirstSignIn }: { initialEmail?: string; onFirstSignIn: (setup: FirstSignIn) => void }) {
  const { refresh } = useAuth();
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const loginError = email.includes('@') ? validateEmail(email) : validateUsername(email);
    if (loginError) return setError(loginError);
    setBusy(true);
    setError(null);
    const address = signInEmail(email);
    try {
      let setupUnavailable = false;
      if (/^Aa1![a-f0-9]{32}$/.test(password)) {
        const setup = { login_email: address, current_password: password };
        const { data: setupResult, error: setupError } = await db().functions.invoke<{ ready: boolean }>('activate-account', {
          body: { ...setup, check_only: true },
        });
        if (setupResult?.ready) {
          onFirstSignIn(setup);
          return;
        }
        setupUnavailable = Boolean(setupError && !(setupError instanceof FunctionsHttpError && setupError.context.status === 400));
      }
      const { data, error: err } = await db().auth.signInWithPassword({ email: address, password });
      if (err || !data.user) {
        const credentialRejected = err?.code === 'invalid_credentials' || err?.message === 'Invalid login credentials';
        if (credentialRejected) {
          setError(setupUnavailable ? 'Temporary password setup is unavailable. Try again or contact your administrator.'
            : 'Those sign-in details do not match an account.');
        } else {
          setError(err?.message ?? 'Sign-in failed. Try again.');
        }
        return;
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <TextField label="Email or username" name="username" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username"
        autoCapitalize="none" spellCheck={false} enterKeyHint="next" required />
      <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
      <p className="-mt-1 text-right text-sm"><Link to="/forgot-password" className="font-medium text-accent-text underline-offset-4 hover:underline">Forgot your password?</Link></p>
      {error && <Notice kind="error">{error}</Notice>}
      <Button type="submit" className="w-full" size="lg" loading={busy} disabled={!isConfigured}>Sign in</Button>
    </form>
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
  const { state } = useLocation();
  const { loading, userId, roles } = useAuth();
  const [setup, setSetup] = useState<FirstSignIn | null>(null);
  const requestedPath = signInReturnPath(params.get('next'));
  const staff = isStaff(roles);
  const next = roleSafeNext(requestedPath, staff) ?? homeForRole(roles);
  if (isConfigured && loading) {
    return <AuthShell title="Sign in to DrieNova"><LoadingBlock label="Checking your session" /></AuthShell>;
  }
  if (userId) return <Navigate to={next} replace />;
  if (setup) return (
    <AuthShell title="Choose your password" subtitle="Set a new password before opening your account.">
      <PasswordSetupForm credential={setup} onCancel={() => setSetup(null)} />
    </AuthShell>
  );
  const signup = requestedPath ? `/signup?next=${encodeURIComponent(requestedPath)}` : '/signup';

  return (
    <AuthShell title="Sign in to DrieNova"
      footer={<>
        <Divider>New to DrieNova?</Divider>
        <Link to="/apply" className="mt-3 inline-block font-medium text-accent-text underline-offset-4 hover:underline">Request an invitation</Link>
        <span className="mt-2 block">Have an invitation? <Link to={signup} className="font-medium text-accent-text underline-offset-4 hover:underline">Create your account</Link></span>
        <span className="mt-2 block">First sign-in? Use your temporary password here.</span>
      </>}>
      <SignInForm initialEmail={typeof state?.email === 'string' ? state.email : undefined} onFirstSignIn={setSetup} />
    </AuthShell>
  );
}

export function LegacyAdminLogin() {
  const [params] = useSearchParams();
  const next = signInReturnPath(params.get('next')) ?? '/admin';
  return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
}

export function ActivateAccountPage() {
  const [params] = useSearchParams();
  const setup = params.get('setup');
  const hasSetupLink = setup && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(setup);
  return (
    <AuthShell title="Activate your account" subtitle={hasSetupLink ? 'Use the temporary password you received, then choose your own password.' : undefined}>
      {hasSetupLink ? <PasswordSetupForm credential={{ setup_id: setup }} /> :
        <Notice kind="error">Open the full setup link from your administrator.</Notice>}
    </AuthShell>
  );
}

function PasswordSetupForm({ credential, onCancel }: { credential: FirstSignIn | { setup_id: string }; onCancel?: () => void }) {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activatedEmail, setActivatedEmail] = useState<string | null>(null);
  const temporaryPassword = 'current_password' in credential ? credential.current_password : current;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const message = validatePassword(password)
      ?? (password !== confirmation ? 'The new passwords do not match.' : null)
      ?? (password === temporaryPassword ? 'Choose a password different from the temporary one.' : null);
    if (message) { setError(message); return; }
    setBusy(true);
    setError(null);
    try {
      const result = await callFunction<{ email: string }>('activate-account', {
        ...credential, current_password: temporaryPassword, new_password: password, confirm_password: confirmation,
      });
      setActivatedEmail(result.email);
      setCurrent(''); setPassword(''); setConfirmation('');
      const signIn = await db().auth.signInWithPassword({ email: result.email, password });
      if (signIn.data.session) {
        await refresh();
        navigate('/login', { replace: true });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Account setup failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (activatedEmail) return <>
    <Notice kind="success" title="Password set">{busy ? 'Signing you in…' : 'Sign in with your new password to continue.'}</Notice>
    {!busy && (onCancel ? <Button className="mt-4" variant="secondary" onClick={onCancel}>Go to sign in</Button> :
      <Link className="mt-4 inline-block text-sm font-semibold text-accent-text hover:underline" to="/login" state={{ email: activatedEmail }}>Go to sign in</Link>)}
  </>;

  return (
      <form className="space-y-4" onSubmit={submit}>
        {'setup_id' in credential && <PasswordField label="Current temporary password" value={current} onChange={setCurrent} autoComplete="current-password" />}
        <PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" hint="Use at least 10 characters." />
        <PasswordField label="Confirm new password" value={confirmation} onChange={setConfirmation} autoComplete="new-password" />
        {error && <Notice kind="error">{error}</Notice>}
        <Button type="submit" size="lg" loading={busy} disabled={!isConfigured} className="w-full">Set password</Button>
        {onCancel && <Button className="w-full" variant="ghost" disabled={busy} onClick={onCancel}>Back to sign in</Button>}
      </form>
  );
}

/** Codes are 12 hex characters; accept pasted spaces, dashes and lower case. */
const normalizeInvite = (v: string) => v.toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 12);

export function SignupPage() {
  const [params] = useSearchParams();
  const next = safeRedirectPath(params.get('next'));
  const [form, setForm] = useState({ invite: normalizeInvite(params.get('invite') ?? ''), name: '', email: '', password: '', risk: false });
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next_ = {
      invite: /^[A-F0-9]{12}$/.test(form.invite) ? null : 'Enter the 12-character code from your invitation.',
      name: validateDisplayName(form.name),
      email: validateEmail(form.email),
      password: validatePassword(form.password),
      risk: form.risk ? null : 'Confirm you have read the risk disclosure to continue.',
    };
    setErrors(next_);
    if (Object.values(next_).some(Boolean)) {
      focusFirstInvalid(e.currentTarget);
      return;
    }
    setBusy(true);
    setServerError(null);
    // A friendly early answer; the database checks the code again (and any email lock) when the account is created.
    const check = await db().rpc('check_invitation', { p_code: form.invite });
    if (check.error || check.data !== true) {
      setBusy(false);
      return setErrors({ ...next_, invite: 'That invitation code is not valid. It may have expired or already been used.' });
    }
    const { error } = await db().auth.signUp({
      email: form.email.trim(),
      password: form.password,
      options: {
        data: { display_name: form.name.trim(), invite_code: form.invite },
        emailRedirectTo: `${window.location.origin}/login?next=${encodeURIComponent(next)}`,
      },
    });
    setBusy(false);
    if (error) {
      return setServerError(/database error|invitation_required/i.test(error.message)
        ? 'This invitation was issued for a different email address. Sign up with the email your invitation was sent to.'
        : error.message);
    }
    setSent(true);
  }

  if (sent) {
    return (
      <AuthShell title="Check your email">
        <Notice kind="success" title="Confirmation sent">We sent a link to {form.email}. Open it to confirm your account, then sign in.</Notice>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Create your account" subtitle="DrieNova is a private community. You need an invitation to join."
      footer={<>No invitation yet? <Link to="/apply" className="font-medium text-accent-text underline-offset-4 hover:underline">Request one</Link>
        <span className="mt-1 block">Already a member? <Link to="/login" className="font-medium text-accent-text underline-offset-4 hover:underline">Sign in</Link></span></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <TextField label="Invitation code" value={form.invite} onChange={(e) => setForm({ ...form, invite: normalizeInvite(e.target.value) })} error={errors.invite}
          name="invite" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={14} enterKeyHint="next"
          hint="12 characters, from your invitation link or email." required />
        <TextField label="Display name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errors.name}
          name="nickname" autoComplete="nickname" enterKeyHint="next" hint="Shown on your community posts." required />
        <TextField label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email}
          name="email" autoComplete="username" spellCheck={false} enterKeyHint="next" required />
        <PasswordField label="Password" value={form.password} onChange={(v) => setForm({ ...form, password: v })} error={errors.password}
          autoComplete="new-password" hint="At least 10 characters." />
        <Checkbox label="I understand trading carries a risk of loss" hint="DrieNova is education, not financial advice." checked={form.risk}
          onChange={(e) => setForm({ ...form, risk: e.target.checked })} />
        {errors.risk && <p role="alert" className="text-sm text-short">{errors.risk}</p>}
        {serverError && <Notice kind="error">{serverError}</Notice>}
        <Button type="submit" className="w-full" size="lg" loading={busy} disabled={!isConfigured}>Create account</Button>
        <p className="text-xs text-muted">By creating an account you agree to the <Link to="/legal/terms" className="underline">terms</Link>, <Link to="/legal/community" className="underline">community guidelines</Link> and <Link to="/legal/privacy" className="underline">privacy policy</Link>, and confirm you have read the <Link to="/legal/risk" className="underline">risk disclosure</Link>.</p>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const { email: signedInEmail, loading } = useAuth();
  const [draft, setEmail] = useState('');
  const email = signedInEmail ?? draft;
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const err = validateEmail(email);
    if (err) return setError(err);
    setBusy(true);
    const result = await db().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    if (result.error) {
      setError('Could not send the reset link. Wait a moment and try again.');
      return;
    }
    setSent(true); // Same message whether or not the account exists.
  }
  return (
    <AuthShell title="Reset your password">
      {loading ? <LoadingBlock /> : sent ? <Notice kind="success">If an account exists for {email}, a reset link is on its way.</Notice> : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {signedInEmail ? <p className="text-sm text-muted wrap-anywhere">Send a password reset link to <strong>{signedInEmail}</strong>.</p> :
            <TextField label="Email" type="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error}
              autoComplete="username" spellCheck={false} enterKeyHint="send" required />}
          {signedInEmail && error && <Notice kind="error">{error}</Notice>}
          <Button type="submit" className="w-full" loading={busy} disabled={!isConfigured}>Send reset link</Button>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const { roles } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const err = validatePassword(password);
    if (err) return setError(err);
    setBusy(true);
    const { error: updateError } = await db().auth.updateUser({ password });
    setBusy(false);
    if (updateError) return setError(updateError.message);
    navigate(homeForRole(roles), { replace: true });
  }
  return (
    <AuthShell title="Choose a new password">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <PasswordField label="New password" value={password} onChange={setPassword} error={error} autoComplete="new-password" hint="At least 10 characters." />
        <Button type="submit" className="w-full" loading={busy}>Save password</Button>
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
