import { formatDate, formatDateTime } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Mail } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { AsyncContent } from '@/components/ui/async-content';
import { Button } from '@/components/ui/button';
import { useConfirm, useToast } from '@/components/ui/feedback';
import { SelectField, TextField } from '@/components/ui/field';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { accountUsername } from '@/lib/account-login';
import { db } from '@/lib/supabase';
import { readPage } from '@/components/ui/pages';
import { ADMIN_PAGE_SIZE, ADMIN_PAGE_SIZES, EditorDialog, ListPages, ReasonAction, Section, Table } from './shared';

interface RequestRow {
  id: string; full_name: string; email: string; about: string; status: 'pending' | 'invited' | 'declined';
  review_note: string | null; reviewed_at: string | null; created_at: string;
}
interface InvitationRow {
  id: string; code?: string; email: string | null; note: string; expires_at: string;
  used_at: string | null; revoked_at: string | null; role?: 'admin' | null; requires_password_setup?: boolean;
}
type Issued = { code: string; email: string | null; expires_at: string; role?: string };

const roleUpdate = 'Admin invitations need a database update. You can create a member invitation.';
const invitationColumns = 'id,email,note,expires_at,used_at,revoked_at';
const staffSessionMessage = 'Sign in again with your staff account to load invitations.';
const invitationLoadMessage = 'Check your connection and try loading invitations again.';

function invitationLoadError(error: { code: string }) {
  return new Error(error.code === '42501' || error.code === 'PGRST301' ? staffSessionMessage : invitationLoadMessage);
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

export const inviteLink = (code: string) => `${window.location.origin}/invitation?invite=${code}`;

function inviteMail(i: Issued) {
  const body = [
    'Hello,',
    '',
    'Sign in to your existing DrieNova account and enter your invitation code:',
    inviteLink(i.code),
    '',
    `Invitation code: ${i.code} (valid until ${formatDate(i.expires_at)}).`,
    'Sign in with the email address this invitation was sent to.',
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
        {issued.role === 'admin' && <> The account that redeems it <span className="font-medium">becomes an admin</span>.</>}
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

const views = { requests: 'Requests', invitations: 'Invitations', history: 'Reviewed requests' } as const;
type View = keyof typeof views;

export function AdminInvitationsPage() {
  const qc = useQueryClient();
  const [issued, setIssued] = useState<Issued | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [editor, setEditor] = useState<'invite' | null>(null);
  const [selected, setSelected] = useState<RequestRow | null>(null);
  const [params, setParams] = useSearchParams();
  const requested = params.get('view');
  const view: View = requested && Object.hasOwn(views, requested) ? requested as View : 'requests';
  const offset = Number(params.get('page') ?? 0);
  const page = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
  const requestView = view === 'requests' || view === 'history';
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const first = page * size;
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
    queryKey: ['admin-invitation-requests', userId, view, page, size],
    enabled: requestView,
    queryFn: async () => {
      const query = db().from('invitation_requests').select('id,full_name,email,about,status,review_note,reviewed_at,created_at', { count: 'exact' })
        .order('created_at', { ascending: view === 'requests' }).order('id').range(first, first + size);
      const result = await (view === 'requests' ? query.eq('status', 'pending') : query.neq('status', 'pending'));
      if (result.error && result.error.code !== 'PGRST103') throw invitationLoadError(result.error);
      return readPage<RequestRow>(result);
    },
  });
  const invitations = useQuery({
    queryKey: ['admin-invitations', userId, view, page, size],
    enabled: !requestView,
    queryFn: async () => {
      const projection = `${invitationColumns},role,requires_password_setup`;
      const { data, error, count } = await db().from('invitations').select(`${projection},code`, { count: 'exact' })
        .order('created_at', { ascending: false }).order('id')
        .range(first, first + size);
      if (!error || error.code === 'PGRST103') return { rows: readPage<InvitationRow>({ data, error, count }), total: error ? null : count, roleInvitations: true };
      const missingColumn = error.code === '42703' || error.code === 'PGRST204';
      const missingRole = missingColumn && /\brole\b/.test(error.message);
      const missingSetup = missingColumn && /\brequires_password_setup\b/.test(error.message);
      if (!missingRole && !missingSetup) throw invitationLoadError(error);
      let roleInvitations = !missingRole;
      const legacyList = (withRole: boolean) => db().from('invitations')
        .select(withRole ? `${invitationColumns},role,code` : `${invitationColumns},code`)
        .order('created_at', { ascending: false }).order('id').range(first, first + size);
      let legacy = await legacyList(roleInvitations);
      if (roleInvitations && legacy.error && (legacy.error.code === '42703' || legacy.error.code === 'PGRST204') && /\brole\b/.test(legacy.error.message)) {
        roleInvitations = false;
        legacy = await legacyList(false);
      }
      if (legacy.error) throw invitationLoadError(legacy.error);
      return { rows: legacy.data as unknown as InvitationRow[], total: null, roleInvitations };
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

  const requestRows = requests.data?.slice(0, size) ?? [];
  const invitationRows = invitations.data?.rows ?? [];
  function newInvite() {
    create.reset();
    setF({ email: '', note: '', days: '14', role: 'member' });
    setEditor('invite');
  }

  return (
    <>
      <PageHeader title="Invitations" actions={<Button size="sm" onClick={newInvite}>New invite</Button>}>
        New members sign in with Google and need no invitation. Use New invite only for an existing account that is still waiting for a code.
      </PageHeader>
      {issued && <IssuedNotice issued={issued} onClose={() => setIssued(null)} />}
      {msg && !selected && <Notice kind="error" className="mb-4">{msg}</Notice>}
      <nav aria-label="Invitation views" className="mb-4 flex flex-wrap gap-1 border-b border-line">
        {(Object.keys(views) as View[]).map((item) => <Button key={item} size="sm" variant={view === item ? 'secondary' : 'ghost'} aria-current={view === item ? 'page' : undefined}
          onClick={() => navigate(item)}>{views[item]}</Button>)}
      </nav>

        <div className="space-y-6">
          {view === 'requests' && <Section title="Requests to review">
            <AsyncContent query={requests} loadingLabel="Loading invitation requests" onRetry={() => requests.refetch()}
              errorMessage={requests.error?.message === staffSessionMessage ? staffSessionMessage : invitationLoadMessage}
              empty={(rows) => rows.length === 0 ? <EmptyState title="No requests waiting">The public request form is closed. Send an invitation from the Invitations tab.</EmptyState> : null}>
              {(rows) => (
                <Table caption="Requests to review" head={['Applicant', 'Received', '']}>
                  {rows.slice(0, size).map((r) => <tr key={r.id}>
                    <td className="px-3 py-3 wrap-anywhere"><p className="font-medium">{r.full_name}</p><p className="text-xs text-muted">{r.email}</p></td>
                    <td className="px-3 py-3 text-sm text-muted">{formatDate(r.created_at)}</td>
                    <td className="px-3 py-3 text-right"><Button size="sm" variant="secondary" aria-label={`Review request from ${r.full_name}`} onClick={() => { setMsg(null); setSelected(r); }}>Review</Button></td>
                  </tr>)}
                </Table>
              )}
            </AsyncContent>
          </Section>}

          {!requestView && <Section title="Issued invitations">
            {invitations.isPending ? <LoadingBlock /> : invitations.isError ? <ErrorNotice error={invitations.error} onRetry={() => invitations.refetch()} /> :
             <>
              {invitations.data.roleInvitations === false && <Notice kind="warn" title="Invitations need a database update" className="mb-4"
                action={<Button size="sm" variant="secondary" loading={invitations.isFetching}
                  onClick={() => void invitations.refetch()}>Check again</Button>}>
                Member invitation links still work. The update enables admin invitations.
              </Notice>}
              {invitationRows.length === 0 ? (
                <EmptyState title={page ? 'No invitations on this page' : 'No invitations yet'}
                      action={!page && <Button size="sm" variant="secondary" onClick={newInvite}>Create an invitation</Button>}>
                      {!page && 'Issue a code for an existing account.'}
                    </EmptyState>
              ) : <Table caption="Invitations" head={['Recipient', 'Status', '']}>
                {invitationRows.slice(0, size).map((i) => {
                  const st = invitationState(i);
                  const recipient = accountUsername(i.email) ?? i.email;
                  return (
                    <tr key={i.id}>
                      <td className="px-2 py-3 wrap-anywhere sm:px-3">
                        <p className="font-medium">{recipient ?? 'Anyone with the link'}</p>
                        <p className="text-xs text-muted">{i.requires_password_setup ? 'Account setup' : 'Invitation link'}{i.role === 'admin' ? ' · Admin' : ''}</p>
                        {i.note && st.label !== 'Replaced' && <p className="text-xs text-muted">{i.note}</p>}
                      </td>
                      <td className="px-1 py-3 sm:px-3"><Badge tone={st.tone}>{i.requires_password_setup && st.label === 'Open' ? 'Awaiting activation' : st.label}</Badge>
                        <p className="mt-1 text-xs text-muted">{i.used_at ? `${st.label} ${formatDate(i.used_at)}`
                          : i.revoked_at ? formatDate(i.revoked_at)
                          : st.label === 'Open' ? `Expires ${formatDate(i.expires_at)}` : formatDate(i.expires_at)}</p>
                      </td>
                      <td className="px-1 py-3 text-right sm:px-3">
                        <div className="flex flex-wrap justify-end gap-1">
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
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </Table>}
            </>}
            {invitations.data &&
              <ListPages page={page} hasNext={invitationRows.length > size} total={invitations.data.total} size={size} noun="invitations" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={(next) => navigate(view, next)} />}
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
          {requestView && requests.data && <ListPages page={page} hasNext={requests.data.length > size} total={requests.data.total} size={size} noun="requests" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={(next) => navigate(view, next)} />}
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
        {editor === 'invite' && <EditorDialog title="Issue an invitation" description="Issue a code for an existing account that is waiting for one."
          onDismiss={() => setEditor(null)} busy={create.isPending}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <TextField label="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} spellCheck={false}
              autoComplete="off" hint="Optional. If set, only this email can use the code." />
            {isOwner && invitations.data?.roleInvitations !== false && (
              <SelectField label="Role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}
                hint={f.role === 'admin' ? 'Works only for an account still waiting for a code. For anyone already active, open Members and choose Make admin.' : 'A regular member account.'}>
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
