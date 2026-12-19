import { validateEmail } from '@drienova/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ConfigNotice } from '@/app/guards';
import { Button } from '@/components/ui/button';
import { TextArea, TextField } from '@/components/ui/field';
import { Notice } from '@/components/ui/misc';
import { Container } from '@/layouts/Layouts';
import { db, isConfigured } from '@/lib/supabase';

const messages: Record<string, string> = {
  rate_limited: 'We are receiving a lot of requests right now. Please try again in an hour.',
  name_invalid: 'Enter your name (2 to 80 characters).',
  email_invalid: 'Enter an email address in the format you@example.com.',
  about_too_long: 'Keep the note under 1,000 characters.',
};

/** Public page: ask for an invitation to DrieNova. Admins review each request by hand. */
export function RequestInvitationPage() {
  const [form, setForm] = useState({ name: '', email: '', about: '' });
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const name = form.name.trim();
    const next = {
      name: name.length < 2 || name.length > 80 ? messages.name_invalid! : null,
      email: validateEmail(form.email),
      about: form.about.length > 1000 ? messages.about_too_long! : null,
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) {
      const formEl = e.currentTarget;
      requestAnimationFrame(() => {
        formEl.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }
    setBusy(true);
    setServerError(null);
    const { error } = await db().rpc('request_invitation', { p_full_name: name, p_email: form.email.trim(), p_about: form.about.trim() });
    setBusy(false);
    if (error) {
      const code = Object.keys(messages).find((k) => error.message.includes(k));
      return setServerError(code ? messages[code]! : 'Your request could not be sent. Please try again.');
    }
    setSent(true);
  }

  return (
    <Container className="grid max-w-5xl gap-12 py-14 md:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
      <div>
        <p className="text-[13px] font-medium text-accent-text">By invitation</p>
        <h1 className="font-display mt-3 text-4xl font-semibold leading-[1.05] sm:text-5xl">Request an invitation</h1>
        <p className="mt-5 max-w-md text-[17px] leading-relaxed text-muted">
          DrieNova teaches trading through recorded video tutorials. We read every request ourselves, so every member
          starts with the same approach: learning first, risk first, no shortcuts.
        </p>
        <ol className="mt-8 max-w-md space-y-4 border-l border-line pl-5 text-[15px]">
          <li><span className="font-medium">Tell us about yourself.</span> <span className="text-muted">Your experience and what you want to learn.</span></li>
          <li><span className="font-medium">We reply by email.</span> <span className="text-muted">Usually within a few days.</span></li>
          <li><span className="font-medium">Join with your invitation link.</span> <span className="text-muted">Then choose a course or membership.</span></li>
        </ol>
      </div>

      <div className="rounded-xl border border-line bg-surface p-6 shadow-xl shadow-shade/[0.06]">
        <ConfigNotice />
        {sent ? (
          <Notice kind="success" title="Request received">
            Thank you. If your request is accepted, we will email your invitation link to {form.email.trim()}.
          </Notice>
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            <TextField label="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errors.name}
              name="name" autoComplete="name" maxLength={80} enterKeyHint="next" required />
            <TextField label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email}
              name="email" autoComplete="email" spellCheck={false} maxLength={254} enterKeyHint="next" required />
            <TextArea label="About you" value={form.about} onChange={(e) => setForm({ ...form, about: e.target.value })} error={errors.about}
              name="about" maxLength={1000} rows={4} hint="Optional. Your trading experience, and what you want to learn." />
            {serverError && <Notice kind="error">{serverError}</Notice>}
            <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!isConfigured}>Request invitation</Button>
            <p className="text-xs text-muted">
              We use these details only to review your request. See the <Link to="/legal/privacy" className="underline">privacy policy</Link>.
            </p>
          </form>
        )}
      </div>
    </Container>
  );
}
