import { validatePassword } from '@drienova/shared';
import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { CAPTCHA_RETRY, isCaptchaError, useCaptcha } from '@/components/ui/captcha';
import { useToast } from '@/components/ui/feedback';
import { Notice } from '@/components/ui/misc';
import { PasswordField } from '@/components/ui/password-field';
import { useAuth } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { EditorDialog } from '@/features/admin/shared';

export type PasswordChange = { current: string; next: string; confirm: string };
export type PasswordChangeErrors = Partial<Record<keyof PasswordChange, string>>;

/** Checks the form before anything is sent. The server still verifies the current password. */
export function validatePasswordChange({ current, next, confirm }: PasswordChange): PasswordChangeErrors {
  const errors: PasswordChangeErrors = {};
  if (!current) errors.current = 'Enter your current password.';
  const weak = validatePassword(next);
  if (weak) errors.next = weak;
  else if (current && next === current) errors.next = 'Choose a password different from your current one.';
  if (!confirm) errors.confirm = 'Enter the new password again.';
  else if (!errors.next && confirm !== next) errors.confirm = 'The passwords do not match.';
  return errors;
}

const empty: PasswordChange = { current: '', next: '', confirm: '' };

/** "Change password" button; the form opens in a dialog so the fields stay hidden until asked for. */
export function ChangePasswordButton({ offerReset }: { offerReset: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Change password</Button>
    {open && <ChangePasswordDialog offerReset={offerReset} onClose={() => setOpen(false)} />}
  </>;
}

/**
 * Changes the signed-in member's password. Supabase Auth checks the current password by signing in
 * with it (rate-limited on the server) before the new one is saved, so a session left open on a shared
 * device cannot be used to take over the account.
 */
function ChangePasswordDialog({ offerReset, onClose }: { offerReset: boolean; onClose: () => void }) {
  const { email, refresh } = useAuth();
  const toast = useToast();
  const formId = useId();
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<PasswordChangeErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const captcha = useCaptcha();
  const set = (key: keyof PasswordChange) => (value: string) => { setForm((f) => ({ ...f, [key]: value })); setErrors((e) => ({ ...e, [key]: undefined })); setServerError(null); };
  const dirty = Boolean(form.current || form.next || form.confirm);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found = validatePasswordChange(form);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length || !email) return;
    if (captcha.pending) return setServerError(captcha.pending);
    setBusy(true);
    try {
      const check = await db().auth.signInWithPassword({ email, password: form.current, options: { captchaToken: captcha.token } });
      captcha.reset();
      if (check.error) {
        if (isCaptchaError(check.error.message)) setServerError(CAPTCHA_RETRY);
        else if (check.error.status === 429) setServerError('Too many attempts. Wait a few minutes and try again.');
        else if (check.error.code === 'invalid_credentials' || check.error.status === 400) setErrors({ current: 'Your current password is incorrect.' });
        else setServerError('Could not check your current password. Try again.');
        return;
      }
      const update = await db().auth.updateUser({ password: form.next });
      if (update.error) {
        if (update.error.code === 'same_password') setErrors({ next: 'Choose a password different from your current one.' });
        else if (update.error.code === 'weak_password') setErrors({ next: update.error.message });
        else setServerError('Could not update your password. Try again.');
        return;
      }
      toast.success('Password updated');
      setBusy(false);
      onClose();
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorDialog title="Change password" narrow busy={busy} dirty={dirty} onDismiss={onClose}
      footer={<>
        <Button type="submit" form={formId} loading={busy}>Update password</Button>
        <Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
      </>}>
      <form id={formId} onSubmit={submit} className="grid gap-4" noValidate>
        {/* Hidden username lets password managers attach the new password to the right account. */}
        <input type="text" name="username" autoComplete="username" value={email ?? ''} readOnly hidden />
        <div>
          <PasswordField label="Current password" value={form.current} onChange={set('current')} error={errors.current}
            autoComplete="current-password" enterKeyHint="next" />
          {offerReset && <p className="mt-1.5 text-xs text-muted">Forgot it? <Link to="/forgot-password" className="font-medium text-accent-text underline-offset-4 hover:underline">Email me a reset link</Link></p>}
        </div>
        <PasswordField label="New password" value={form.next} onChange={set('next')} error={errors.next}
          autoComplete="new-password" name="new-password" hint="At least 10 characters." enterKeyHint="next" />
        <PasswordField label="Confirm new password" value={form.confirm} onChange={set('confirm')} error={errors.confirm}
          autoComplete="new-password" name="confirm-password" />
        {captcha.widget}
        {serverError && <Notice kind="error">{serverError}</Notice>}
      </form>
    </EditorDialog>
  );
}
