import { safeRedirectPath, validateDisplayName, validateEmail, validatePassword } from '@drienova/shared';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ConfigNotice } from '@/app/guards';
import { Logo } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { Checkbox, TextField } from '@/components/ui/field';
import { Notice } from '@/components/ui/misc';
import { isStaff, useAuth } from '@/lib/auth';
import { DEMO_MFA_CODE } from '@/lib/demo/accounts';
import { db, isConfigured, isDemo } from '@/lib/supabase';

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
    <div className="relative isolate flex min-h-[calc(100dvh-3.5rem-1px)] items-center justify-center overflow-hidden bg-gradient-to-b from-bg to-surface-2/50 px-4 py-10 sm:py-14">
      <AuthBackdrop />
      <div className="relative w-full max-w-[460px] rounded-2xl border border-line/80 bg-surface/90 p-6 shadow-2xl shadow-accent/10 backdrop-blur-xl sm:p-10">
        <Logo />
        <h1 className="mt-7 text-2xl font-semibold tracking-tight sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1.5 text-muted">{subtitle}</p>}
        <ConfigNotice />
        <div className="mt-6">{children}</div>
        {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
        <p className="mt-8 flex items-center justify-center gap-1.5 text-xs text-muted">
          <Lock aria-hidden className="size-3.5" /> Secure, members-only access
        </p>
        <nav aria-label="Policies" className="mt-2 flex justify-center gap-4 text-xs">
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

function PasswordField({ label, value, onChange, error, autoComplete, hint, enterKeyHint = 'done' }: {
  label: string; value: string; onChange: (v: string) => void; error?: string | null;
  autoComplete: 'current-password' | 'new-password'; hint?: string; enterKeyHint?: 'done' | 'next' | 'go';
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <TextField label={label} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
        error={error} autoComplete={autoComplete} hint={hint} required
        // Stable name/id lets password managers save and fill; padding keeps text clear of the toggle.
        name={autoComplete} enterKeyHint={enterKeyHint} style={{ paddingRight: '3rem' }} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute right-1 top-[30px] inline-flex size-10 cursor-pointer items-center justify-center rounded-md text-muted hover:text-ink">
        {show ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
      </button>
    </div>
  );
}

/** Email and password sign-in, shared by the member and the admin login. */
function SignInForm({ onSignedIn }: { onSignedIn: (uid: string) => Promise<string | null> }) {
  const { refresh } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const emailError = validateEmail(email);
    if (emailError) return setError(emailError);
    setBusy(true);
    setError(null);
    const { data, error: err } = await db().auth.signInWithPassword({ email: email.trim(), password });
    if (err || !data.user) {
      setBusy(false);
      return setError(err?.message === 'Invalid login credentials' ? 'That email and password do not match an account.' : (err?.message ?? 'Sign-in failed. Try again.'));
    }
    const refused = await onSignedIn(data.user.id);
    if (refused) {
      await db().auth.signOut();
      setBusy(false);
      return setError(refused);
    }
    await refresh();
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <TextField label="Email" type="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username"
        spellCheck={false} enterKeyHint="next" required />
      <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
      <p className="-mt-1 text-right text-sm"><Link to="/forgot-password" className="font-medium text-accent-text underline-offset-4 hover:underline">Forgot your password?</Link></p>
      {error && <Notice kind="error">{error}</Notice>}
      <Button type="submit" className="w-full" size="lg" loading={busy} disabled={!isConfigured}>Sign in</Button>
    </form>
  );
}

export function LoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { userId } = useAuth();
  const next = safeRedirectPath(params.get('next'));
  useEffect(() => { if (userId) navigate(next, { replace: true }); }, [userId, next, navigate]);

  return (
    <AuthShell title="Sign in to your account" subtitle="Access your courses, the journal and the community."
      footer={<>
        <Divider>New to DrieNova?</Divider>
        <Link to="/apply" className="mt-3 inline-block font-medium text-accent-text underline-offset-4 hover:underline">Request an invitation</Link>
        <span className="mt-2 block">Have an invitation? <Link to={`/signup?next=${encodeURIComponent(next)}`} className="font-medium text-accent-text underline-offset-4 hover:underline">Create your account</Link></span>
      </>}>
      <SignInForm onSignedIn={async () => null} />
    </AuthShell>
  );
}

/**
 * Staff sign-in, separate from the member login. Accounts without an admin role are signed out again
 * here; the portal itself is still guarded by RequireAdmin and, in the database, by is_admin() (MFA).
 */
export function AdminLoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { userId, roles, loading } = useAuth();
  const nextParam = safeRedirectPath(params.get('next'));
  const next = nextParam.startsWith('/admin') ? nextParam : '/admin';
  useEffect(() => { if (!loading && userId && isStaff(roles)) navigate(next, { replace: true }); }, [loading, userId, roles, next, navigate]);

  async function checkStaff(uid: string) {
    const { data, error } = await db().from('user_roles').select('role').eq('user_id', uid);
    if (error) return 'Could not check your access. Try again.';
    return (data ?? []).some((r) => r.role === 'admin' || r.role === 'owner') ? null : 'This account does not have admin access. Members sign in on the main sign-in page.';
  }

  return (
    <AuthShell title="Admin sign in" subtitle="For DrieNova staff. Two-step verification is required after sign-in.">
      <SignInForm onSignedIn={checkStaff} />
      {isDemo && <p className="mt-4 text-center text-xs text-muted">Demo mode: see the README for the demo owner account.</p>}
    </AuthShell>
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
    if (Object.values(next_).some(Boolean)) return;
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
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const err = validateEmail(email);
    if (err) return setError(err);
    setBusy(true);
    await db().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    setSent(true); // Same message whether or not the account exists.
  }
  return (
    <AuthShell title="Reset your password">
      {sent ? <Notice kind="success">If an account exists for {email}, a reset link is on its way.</Notice> : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <TextField label="Email" type="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error}
            autoComplete="username" spellCheck={false} enterKeyHint="send" required />
          <Button type="submit" className="w-full" loading={busy} disabled={!isConfigured}>Send reset link</Button>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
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
    navigate('/dashboard', { replace: true });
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
    (async () => {
      const { data } = await db().auth.mfa.listFactors();
      const verified = data?.totp.find((f) => f.status === 'verified');
      if (verified) return setFactorId(verified.id);
      const { data: enrolled, error: enrollError } = await db().auth.mfa.enroll({ factorType: 'totp', friendlyName: `DrieNova ${new Date().toISOString().slice(0, 10)}` });
      if (enrollError) return setError(enrollError.message);
      setFactorId(enrolled.id);
      setQr(enrolled.totp.qr_code);
      setSecret(enrolled.totp.secret);
    })();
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
        {isDemo && <Notice kind="info">Demo mode: the code is <code className="font-mono font-medium">{DEMO_MFA_CODE}</code>.</Notice>}
        <TextField label="6-digit code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          name="one-time-code" inputMode="numeric" autoComplete="one-time-code" enterKeyHint="done" spellCheck={false} error={error} required />
        <Button type="submit" className="w-full" loading={busy} disabled={!factorId}>Verify</Button>
      </form>
    </AuthShell>
  );
}
