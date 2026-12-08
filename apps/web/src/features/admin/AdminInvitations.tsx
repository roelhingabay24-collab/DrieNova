import { formatDate, formatDateTime, validateDisplayName, validateEmail } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Mail } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { useConfirm, useToast } from '@/components/ui/feedback';
import { Checkbox, SelectField, TextField } from '@/components/ui/field';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { ADMIN_PAGE_SIZE, EditorDialog, ListPages, ReasonAction, Section, Table } from './shared';

interface RequestRow {
  id: string; full_name: string; email: string; about: string; status: 'pending' | 'invited' | 'declined';
  review_note: string | null; reviewed_at: string | null; created_at: string;
}
interface InvitationRow {
  id: string; code?: string; email: string | null; note: string; expires_at: string;
  used_at: string | null; revoked_at: string | null; role?: 'admin' | null; requires_password_setup?: boolean;
}
type Issued = { code: string; email: string | null; expires_at: string; role?: string };

type AccountSetup = { setup_id: string; email: string; display_name: string; role: string; expires_at: string; temporary_password: string };
const setupUpdate = 'Account setup needs a database update';
const roleUpdate = 'Admin invitations need a database update. You can create a member invitation.';
const invitationColumns = 'id,email,note,expires_at,used_at,revoked_at';

function invitationLoadError(error: { code: string }) {
  return new Error(error.code === '42501' || error.code === 'PGRST301'
    ? 'Sign in again with your staff account to load invitations.'
    : 'Check your connection and try loading invitations again.');
}

function AccountSetupDialog({ isOwner, replacement, onDismiss, onPrepared }: { isOwner: boolean; replacement: InvitationRow | null; onDismiss: () => void; onPrepared: () => void }) {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [role, setRole] = useState('member');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<AccountSetup | null>(null);
  const name = displayName ?? (email.includes('@') ? email.split('@')[0]!.replace(/[._+-]+/g, ' ').slice(0, 40) : '');

  return (
    <EditorDialog title={prepared ? 'Account setup ready' : replacement ? 'Replace account setup' : 'Set up an account'} onDismiss={onDismiss} busy={busy}>
      {prepared ? <div className="space-y-4">
        <p className="text-sm text-muted">Share these details directly with {prepared.display_name}. The temporary password is shown once and expires {formatDate(prepared.expires_at)}.</p>
        <dl className="grid gap-2 rounded-lg border border-line bg-surface-2 p-4 text-sm">
          <dt className="text-muted">Sign-in email</dt><dd className="wrap-anywhere font-medium">{prepared.email}</dd>
          <dt className="text-muted">Role</dt><dd className="capitalize">{prepared.role}</dd>
          <dt className="text-muted">Temporary password</dt><dd className="font-mono wrap-anywhere">{prepared.temporary_password}</dd>
        </dl>
        <div className="flex flex-wrap gap-2">
          <CopyButton value={`Activate your DrieNova account: ${window.location.origin}/activate-account?setup=${prepared.setup_id}\nEmail: ${prepared.email}\nTemporary password: ${prepared.temporary_password}`} label="Copy setup details" text="Copy setup details" />
          <Button size="sm" variant="ghost" onClick={onDismiss}>Done</Button>
        </div>
      </div> : (
        <form className="space-y-4" onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const invalid = replacement ? null : validateEmail(email) ?? validateDisplayName(name) ?? (verified ? null : 'Verify the recipient’s email before setting up the account.');
          if (invalid) { setError(invalid); return; }
          setError(null); setBusy(true);
          try {
            const result = replacement
              ? await db().rpc('admin_replace_account_setup', { p_setup_id: replacement.id })
              : await db().rpc('admin_prepare_account', { p_email: email.trim(), p_display_name: name.trim(), p_email_verified: verified, p_role: role });
            if (result.error?.code === 'PGRST202' || result.error?.code === '42883') {
              setError(`${setupUpdate}. Use New invite to send a signup link.`);
              return;
            }
            if (result.error) throw new Error(result.error.message);
            setPrepared(result.data as AccountSetup);
            onPrepared();
          } catch (err) {
            const message = err instanceof Error ? err.message : '';
            setError(message.includes('account_setup_exists') ? 'There is already an active setup for this email. Revoke it before creating another.'
              : message.includes('account_exists') ? 'An account already exists for this email.'
              : message.includes('setup_not_replaceable') ? 'This setup cannot be replaced. Refresh the list to check its status.'
              : 'Could not prepare the account. Check your access and try again.');
          } finally { setBusy(false); }
        }}>
          {replacement ? <p className="text-sm text-muted wrap-anywhere">Generate a new setup link and temporary password for <strong>{replacement.email}</strong>. The existing role is carried over.</p> : <>
          <TextField label="Sign-in email" type="email" maxLength={254} value={email} onChange={(event) => { setEmail(event.target.value); setVerified(false); }} required />
          <TextField label="Display name" maxLength={40} value={name} onChange={(event) => setDisplayName(event.target.value)} required />
          {isOwner && <SelectField label="Role" value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="member">Member</option><option value="admin">Admin</option>
          </SelectField>}
          <Checkbox label="I’ve verified that this email belongs to the recipient" checked={verified} onChange={(event) => setVerified(event.target.checked)} required
            hint="The recipient will use the setup link and temporary password to set their password." />
          </>}
          {error && <Notice kind="error">{error}</Notice>}
          <Button type="submit" loading={busy}>Generate temporary password</Button>
        </form>
      )}
    </EditorDialog>
  );
}

const messages: Record<string, string> = {
  forbidden: 'You do not have permission for that. Only the owner can invite admins.',
  role_invalid: 'Choose Member or Admin.',
  already_reviewed: 'Another admin already reviewed this request. Refresh the list.',
  request_not_found: 'That request was not found. Refresh the list.',
  invitation_not_open: 'That invitation was already used or revoked.',
  email_invalid: 'Enter a valid email address, or leave it empty.',
  invitation_days_invalid: 'Choose a validity of 1 to 90 days.',
};
const friendly = (raw: string) => messages[Object.keys(messages).find((k) => raw.includes(k)) ?? ''] ?? (raw || 'Something went wrong. Try again.');

export const inviteLink = (code: string) => `${window.location.origin}/signup?invite=${code}`;

function inviteMail(i: Issued) {
  const body = [
    'Hello,',
    '',
    'Your invitation to DrieNova is ready. Create your account with this link:',
    inviteLink(i.code),
    '',
    `Invitation code: ${i.code} (valid until ${formatDate(i.expires_at)}).`,
    'Use this email address when you sign up.',
  ].join('\n');
  return `mailto:${encodeURIComponent(i.email ?? '')}?subject=${encodeURIComponent('Your DrieNova invitation')}&body=${encodeURIComponent(body)}`;
}

function CopyButton({ value, label, text }: { value: string; label: string; text?: string }) {
  const [feedback, setFeedback] = useState('');
  const done = feedback === 'Copied';
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback('Copied');
    } catch {
      setFeedback('Could not copy. Try again.');
    }
  }
  return (
    <>
      <Button size="sm" variant={text ? 'secondary' : 'ghost'} aria-label={label} title={label} onClick={() => void copy()}>
        {done ? <Check aria-hidden className="size-4 text-long" /> : <Copy aria-hidden className="size-4" />}
        {text && (done ? 'Copied' : text)}
      </Button>
      <span className={feedback && !done ? 'block text-xs text-short' : 'sr-only'} role="status">{feedback}</span>
    </>
  );
}

/** Shown after a code is issued: the link to send, with copy and email shortcuts. */
function IssuedNotice({ issued, onClose }: { issued: Issued; onClose: () => void }) {
  return (
    <Notice kind="success" title="Invitation ready" className="mb-4">
      <p>
        Send this link{issued.email ? <> to <span className="font-medium">{issued.email}</span></> : null}. It works once, until {formatDate(issued.expires_at)}.
        {issued.role === 'admin' && <> The account created with it <span className="font-medium">becomes an admin</span>.</>}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="break-all rounded bg-surface-2 px-2 py-1 font-mono text-xs">{inviteLink(issued.code)}</code>
        <CopyButton value={inviteLink(issued.code)} label="Copy invitation link" />
        {issued.email && (
          <a href={inviteMail(issued)} className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-accent-text hover:underline">
            <Mail aria-hidden className="size-4" /> Email it
          </a>
        )}
        <Button size="sm" variant="ghost" onClick={onClose}>Done</Button>
      </div>
    </Notice>
  );
}

function invitationState(i: InvitationRow) {
  if (i.used_at) return { label: i.requires_password_setup ? 'Activated' : 'Used', tone: 'long' as const };
  if (i.requires_password_setup && i.note === 'Setup replaced') return { label: 'Replaced', tone: 'neutral' as const };
  if (i.revoked_at) return { label: 'Revoked', tone: 'neutral' as const };
  if (new Date(i.expires_at).getTime() <= Date.now()) return { label: 'Expired', tone: 'neutral' as const };
  return { label: 'Open', tone: 'accent' as const };
}

const views = { requests: 'Requests', invitations: 'Invitations', expiring: 'Expiring setups', history: 'Reviewed requests' } as const;
type View = keyof typeof views;

export function AdminInvitationsPage() {
  const qc = useQueryClient();
  const [issued, setIssued] = useState<Issued | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [editor, setEditor] = useState<'invite' | 'setup' | null>(null);
  const [replacement, setReplacement] = useState<InvitationRow | null>(null);
  const [selected, setSelected] = useState<RequestRow | null>(null);
  const [params, setParams] = useSearchParams();
  const requested = params.get('view');
  const view: View = requested && Object.hasOwn(views, requested) ? requested as View : 'requests';
  const offset = Number(params.get('page') ?? 0);
  const page = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
  const requestView = view === 'requests' || view === 'history';
  const first = page * ADMIN_PAGE_SIZE;
  function navigate(next: View, nextPage = 0) {
    setParams({ view: next, ...(nextPage ? { page: String(nextPage) } : {}) });
  }
  const [f, setF] = useState({ email: '', note: '', days: '14', role: 'member' });
  // Shown to the owner only; the database refuses admin invitations from anyone else.
  const { roles, userId } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const isOwner = roles.includes('owner');

  const requests = useQuery({
    queryKey: ['admin-invitation-requests', userId, view, page],
    enabled: requestView,
    queryFn: async () => {
      const query = db().from('invitation_requests').select('id,full_name,email,about,status,review_note,reviewed_at,created_at')
        .order('created_at', { ascending: view === 'requests' }).order('id').range(first, first + ADMIN_PAGE_SIZE);
      const { data, error } = await (view === 'requests' ? query.eq('status', 'pending') : query.neq('status', 'pending'));
      if (error) throw invitationLoadError(error);
      return data as RequestRow[];
    },
  });
  const invitations = useQuery({
    queryKey: ['admin-invitations', userId, view, page],
    enabled: !requestView,
    queryFn: async () => {
      const expiring = view === 'expiring';
      const projection = `${invitationColumns},role,requires_password_setup`;
      let query = db().from('invitations').select(expiring ? projection : `${projection},code`)
        .order(expiring ? 'expires_at' : 'created_at', { ascending: expiring }).order('id')
        .range(first, first + ADMIN_PAGE_SIZE);
      if (expiring) {
        const now = Date.now();
        query = query.eq('requires_password_setup', true).is('used_at', null).is('revoked_at', null)
          .gt('expires_at', new Date(now).toISOString()).lte('expires_at', new Date(now + 86_400_000).toISOString());
      }
      const { data, error } = await query;
      if (!error) return { rows: data as unknown as InvitationRow[], accountSetup: true, roleInvitations: true };
      const missingColumn = error.code === '42703' || error.code === 'PGRST204';
      const missingRole = missingColumn && /\brole\b/.test(error.message);
      const missingSetup = missingColumn && /\brequires_password_setup\b/.test(error.message);
      if (!missingRole && !missingSetup) throw invitationLoadError(error);
      // PostgREST can report the setup filter before the missing role in its projection.
      if (expiring) return { rows: [], accountSetup: false, roleInvitations: missingRole ? false : undefined };
      let roleInvitations = !missingRole;
      const legacyList = (withRole: boolean) => db().from('invitations')
        .select(withRole ? `${invitationColumns},role,code` : `${invitationColumns},code`)
        .order('created_at', { ascending: false }).order('id').range(first, first + ADMIN_PAGE_SIZE);
      let legacy = await legacyList(roleInvitations);
      if (roleInvitations && legacy.error && (legacy.error.code === '42703' || legacy.error.code === 'PGRST204') && /\brole\b/.test(legacy.error.message)) {
        roleInvitations = false;
        legacy = await legacyList(false);
      }
      if (legacy.error) throw invitationLoadError(legacy.error);
      return { rows: legacy.data as unknown as InvitationRow[], accountSetup: false, roleInvitations };
    },
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin-invitation-requests'] });
    void qc.invalidateQueries({ queryKey: ['admin-invitations'] });
    void qc.invalidateQueries({ queryKey: ['admin-overview'] });
  };

  const review = useMutation({
    mutationFn: async ({ id, approve, note }: { id: string; approve: boolean; note?: string }) => {
      const { data, error } = await db().rpc('admin_review_invitation_request', { p_request_id: id, p_approve: approve, p_note: note ?? null });
      if (error) throw new Error(friendly(error.message));
      return data as { outcome: string } & Partial<Issued>;
    },
    onSuccess: (r) => { setSelected(null); setMsg(null); if (r.code) setIssued({ code: r.code, email: r.email ?? null, expires_at: r.expires_at! }); refresh(); },
    onError: (e) => setMsg((e as Error).message),
  });
  const create = useMutation({
    mutationFn: async () => {
      const args = { p_email: f.email.trim() || null, p_note: f.note.trim(), p_days: Number(f.days) };
      const role = isOwner ? f.role : 'member';
      const legacy = invitations.data?.roleInvitations === false;
      if (legacy && role === 'admin') throw new Error(roleUpdate);
      let result = await db().rpc('admin_create_invitation', legacy ? args : { ...args, p_role: role });
      if (!legacy && result.error?.code === 'PGRST202') {
        if (role === 'admin') throw new Error(roleUpdate);
        result = await db().rpc('admin_create_invitation', args);
      }
      if (result.error) throw new Error(friendly(result.error.message));
      return result.data as { code: string; expires_at: string; role?: string };
    },
    onSuccess: (r) => { setEditor(null); setMsg(null); setIssued({ code: r.code, email: f.email.trim() || null, expires_at: r.expires_at, role: r.role }); navigate('invitations'); refresh(); },
  });
  const revoke = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db().rpc('admin_revoke_invitation', { p_invitation_id: id });
      if (error) throw new Error(friendly(error.message));
    },
    onSuccess: () => { setMsg(null); refresh(); },
    onError: (e) => setMsg((e as Error).message),
  });

  const requestRows = requests.data?.slice(0, ADMIN_PAGE_SIZE) ?? [];
  const invitationRows = invitations.data?.rows ?? [];
  const setupUnavailable = invitations.data?.accountSetup === false;
  function newInvite() {
    create.reset();
    setF({ email: '', note: '', days: '14', role: 'member' });
    setEditor('invite');
  }

  return (
    <>
      <PageHeader title="Invitations" actions={<>
        <Button size="sm" variant={setupUnavailable ? 'primary' : 'secondary'} onClick={newInvite}>New invite</Button>
        <Button size="sm" variant={setupUnavailable ? 'secondary' : 'primary'} disabled={setupUnavailable}
          onClick={() => { setReplacement(null); setEditor('setup'); }}>Set up account</Button>
      </>}>
        Review requests, send signup links, or prepare accounts with a temporary password.
      </PageHeader>
      {issued && <IssuedNotice issued={issued} onClose={() => setIssued(null)} />}
      {msg && !selected && <Notice kind="error" className="mb-4">{msg}</Notice>}
      <nav aria-label="Invitation views" className="mb-4 flex flex-wrap gap-1 border-b border-line">
        {(Object.keys(views) as View[]).map((item) => <Button key={item} size="sm" variant={view === item ? 'secondary' : 'ghost'} aria-current={view === item ? 'page' : undefined}
          onClick={() => navigate(item)}>{views[item]}</Button>)}
      </nav>

        <div className="space-y-6">
          {view === 'requests' && <Section title="Requests to review">
            {requests.isPending ? <LoadingBlock /> : requests.isError ? <ErrorNotice error={requests.error} onRetry={() => requests.refetch()} /> :
             requestRows.length === 0 ? <EmptyState title="No requests waiting">New requests from the invitation page appear here.</EmptyState> : (
              <Table caption="Requests to review" head={['Applicant', 'Received', '']}>
                {requestRows.map((r) => <tr key={r.id}>
                  <td className="px-3 py-3 wrap-anywhere"><p className="font-medium">{r.full_name}</p><p className="text-xs text-muted">{r.email}</p></td>
                  <td className="px-3 py-3 text-sm text-muted">{formatDate(r.created_at)}</td>
                  <td className="px-3 py-3 text-right"><Button size="sm" variant="secondary" aria-label={`Review request from ${r.full_name}`} onClick={() => { setMsg(null); setSelected(r); }}>Review</Button></td>
                </tr>)}
              </Table>
            )}
          </Section>}

          {!requestView && <Section title={view === 'expiring' ? 'Setups expiring in 24 hours' : 'Issued invitations'}>
            {invitations.isPending ? <LoadingBlock /> : invitations.isError ? <ErrorNotice error={invitations.error} onRetry={() => invitations.refetch()} /> :
             <>
              {setupUnavailable && <Notice kind="warn" title={setupUpdate} className="mb-4"
                action={<Button size="sm" variant="secondary" loading={invitations.isFetching}
                  onClick={() => void invitations.refetch()}>Check again</Button>}>
                {invitations.data?.roleInvitations === false ? 'Member signup links still work. The update enables admin invitations and temporary passwords.'
                  : 'You can still issue and manage signup links. Temporary passwords and expiring setups become available after the update.'}
              </Notice>}
              {invitationRows.length === 0 ? (
                view === 'expiring'
                  ? !setupUnavailable && <EmptyState title="No setups expiring in 24 hours" />
                  : <EmptyState title={page ? 'No invitations on this page' : 'No invitations yet'}
                      action={!page && <Button size="sm" variant="secondary" onClick={newInvite}>Create an invitation</Button>}>
                      {!page && 'Create a signup link to invite someone to DrieNova.'}
                    </EmptyState>
              ) : <Table caption="Invitations" head={['Recipient', 'Status', '']}>
                {invitationRows.slice(0, ADMIN_PAGE_SIZE).map((i) => {
                  const st = invitationState(i);
                  return (
                    <tr key={i.id}>
                      <td className="px-2 py-3 wrap-anywhere sm:px-3">
                        <p className="font-medium">{i.email ?? 'Anyone with the link'}</p>
                        <p className="text-xs text-muted">{i.requires_password_setup ? 'Account setup' : 'Signup link'}{i.role === 'admin' ? ' · Admin' : ''}</p>
                        {i.note && st.label !== 'Replaced' && <p className="text-xs text-muted">{i.note}</p>}
                      </td>
                      <td className="px-1 py-3 sm:px-3"><Badge tone={st.tone}>{i.requires_password_setup && st.label === 'Open' ? 'Awaiting activation' : st.label}</Badge>
                        <p className="mt-1 text-xs text-muted">{i.used_at ? `${st.label} ${formatDate(i.used_at)}`
                          : i.revoked_at ? formatDate(i.revoked_at)
                          : st.label === 'Open' ? `Expires ${formatDate(i.expires_at)}` : formatDate(i.expires_at)}</p>
                      </td>
                      <td className="px-1 py-3 text-right sm:px-3">
                        {st.label === 'Open' && (
                          <>
                            {!i.requires_password_setup && i.code && <CopyButton value={inviteLink(i.code)} label={`Copy invitation link for ${i.email ?? 'anyone with the link'}`} />}
                            <Button size="sm" variant="ghost" loading={revoke.isPending && revoke.variables === i.id}
                              onClick={async () => {
                                if (await confirm({
                                  title: 'Revoke invitation?',
                                  description: 'The invitation link will stop working immediately and cannot be reused.',
                                  confirmLabel: 'Revoke',
                                  tone: 'danger',
                                })) {
                                  revoke.mutate(i.id, { onSuccess: () => toast.success('Invitation revoked') });
                                }
                              }}>Revoke</Button>
                          </>
                        )}
                        {i.requires_password_setup && (st.label === 'Expired' || st.label === 'Revoked') && (!i.role || isOwner) &&
                          <Button size="sm" variant="secondary" onClick={() => { setReplacement(i); setEditor('setup'); }}>Replace setup</Button>}
                      </td>
                    </tr>
                  );
                })}
              </Table>}
            </>}
            {invitations.data && !(setupUnavailable && view === 'expiring') &&
              <ListPages page={page} hasNext={invitationRows.length > ADMIN_PAGE_SIZE} onPage={(next) => navigate(view, next)} />}
          </Section>}

          {view === 'history' && (
            <Section title="Reviewed requests">
              {requests.isPending ? <LoadingBlock /> : requests.isError ? <ErrorNotice error={requests.error} onRetry={() => requests.refetch()} /> :
              requestRows.length === 0 ? <EmptyState title="No reviewed requests on this page" /> :
              <Table caption="Reviewed requests" head={['Name', 'Email', 'Outcome', 'Reviewed']}>
                {requestRows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2.5">{r.full_name}</td>
                    <td className="px-3 py-2.5 text-muted">{r.email}</td>
                    <td className="px-3 py-2.5"><Badge tone={r.status === 'invited' ? 'long' : 'neutral'}>{r.status === 'invited' ? 'Invited' : 'Declined'}</Badge>{r.review_note && <span className="block text-xs text-muted">{r.review_note}</span>}</td>
                    <td className="px-3 py-2.5 text-xs text-muted">{r.reviewed_at ? formatDate(r.reviewed_at) : ''}</td>
                  </tr>
                ))}
              </Table>}
            </Section>
          )}
          {requestView && requests.data && <ListPages page={page} hasNext={requests.data.length > ADMIN_PAGE_SIZE} onPage={(next) => navigate(view, next)} />}
        </div>

        {selected && <EditorDialog title="Review invitation request" onDismiss={() => { setSelected(null); setMsg(null); }} busy={review.isPending}>
          <div className="space-y-4">
            <div className="wrap-anywhere"><p className="font-semibold">{selected.full_name}</p><p className="text-sm text-muted">{selected.email} · {formatDateTime(selected.created_at)}</p></div>
            {selected.about && <p className="whitespace-pre-line wrap-anywhere text-sm">{selected.about}</p>}
            {msg && <Notice kind="error">{msg}</Notice>}
            <div className="flex flex-wrap gap-2">
              <Button loading={review.isPending && review.variables?.approve} disabled={review.isPending} onClick={() => review.mutate({ id: selected.id, approve: true })}>Approve and issue invitation</Button>
              <ReasonAction label="Decline" variant="secondary" busy={review.isPending}
                onConfirm={(note) => review.mutate({ id: selected.id, approve: false, note })} />
            </div>
          </div>
        </EditorDialog>}
        {editor === 'setup' && <AccountSetupDialog isOwner={isOwner} replacement={replacement} onDismiss={() => setEditor(null)}
          onPrepared={() => { navigate('invitations'); refresh(); }} />}
        {editor === 'invite' && <EditorDialog title="Issue an invitation" onDismiss={() => setEditor(null)} busy={create.isPending}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <TextField label="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} spellCheck={false}
              autoComplete="off" hint="Optional. If set, only this email can use the code." />
            {isOwner && invitations.data?.roleInvitations !== false && (
              <SelectField label="Role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}
                hint={f.role === 'admin' ? 'The new account gets the admin portal. Lock it to an email for safety.' : 'A regular member account.'}>
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </SelectField>
            )}
            <TextField label="Note" value={f.note} maxLength={200} onChange={(e) => setF({ ...f, note: e.target.value })} hint="Optional. Who it is for, for your records." />
            <SelectField label="Valid for" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })}>
              {['3', '7', '14', '30', '60'].map((d) => <option key={d} value={d}>{d} days</option>)}
            </SelectField>
            {create.isError && <Notice kind="error">{create.error.message}</Notice>}
            <Button type="submit" loading={create.isPending}>Issue invitation</Button>
          </form>
        </EditorDialog>}
    </>
  );
}
