import { formatDate, formatDateTime } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Mail } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/field';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { ReasonAction, Section, Table } from './shared';

interface RequestRow {
  id: string; full_name: string; email: string; about: string; status: 'pending' | 'invited' | 'declined';
  review_note: string | null; reviewed_at: string | null; created_at: string;
}
interface InvitationRow {
  id: string; code: string; email: string | null; note: string; expires_at: string; created_at: string;
  used_at: string | null; revoked_at: string | null; role: 'admin' | null;
}
type Issued = { code: string; email: string | null; expires_at: string; role?: string };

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

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button size="sm" variant="ghost" aria-label={label}
      onClick={() => void navigator.clipboard?.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>
      {done ? <Check aria-hidden className="size-4 text-long" /> : <Copy aria-hidden className="size-4" />}
      <span className="sr-only" role="status">{done ? 'Copied' : ''}</span>
    </Button>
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
  if (i.used_at) return { label: 'Used', tone: 'long' as const };
  if (i.revoked_at) return { label: 'Revoked', tone: 'neutral' as const };
  if (new Date(i.expires_at).getTime() <= Date.now()) return { label: 'Expired', tone: 'neutral' as const };
  return { label: 'Open', tone: 'accent' as const };
}

export function AdminInvitationsPage() {
  const qc = useQueryClient();
  const [issued, setIssued] = useState<Issued | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [f, setF] = useState({ email: '', note: '', days: '14', role: 'member' });
  // Shown to the owner only; the database refuses admin invitations from anyone else.
  const isOwner = useAuth().roles.includes('owner');

  const requests = useQuery({
    queryKey: ['admin-invitation-requests'],
    queryFn: async () => {
      const { data, error } = await db().from('invitation_requests').select('*').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return data as RequestRow[];
    },
  });
  const invitations = useQuery({
    queryKey: ['admin-invitations'],
    queryFn: async () => {
      const { data, error } = await db().from('invitations').select('id, code, email, note, expires_at, created_at, used_at, revoked_at, role').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return data as InvitationRow[];
    },
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin-invitation-requests'] });
    void qc.invalidateQueries({ queryKey: ['admin-invitations'] });
  };

  const review = useMutation({
    mutationFn: async ({ id, approve, note }: { id: string; approve: boolean; note?: string }) => {
      const { data, error } = await db().rpc('admin_review_invitation_request', { p_request_id: id, p_approve: approve, p_note: note ?? null });
      if (error) throw new Error(friendly(error.message));
      return data as { outcome: string } & Partial<Issued>;
    },
    onSuccess: (r) => { setMsg(null); if (r.code) setIssued({ code: r.code, email: r.email ?? null, expires_at: r.expires_at! }); refresh(); },
    onError: (e) => setMsg((e as Error).message),
  });
  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await db().rpc('admin_create_invitation', {
        p_email: f.email.trim() || null, p_note: f.note.trim(), p_days: Number(f.days), p_role: isOwner ? f.role : 'member',
      });
      if (error) throw new Error(friendly(error.message));
      return data as { code: string; expires_at: string; role?: string };
    },
    onSuccess: (r) => { setMsg(null); setIssued({ code: r.code, email: f.email.trim() || null, expires_at: r.expires_at, role: r.role }); setF({ email: '', note: '', days: '14', role: 'member' }); refresh(); },
    onError: (e) => setMsg((e as Error).message),
  });
  const revoke = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db().rpc('admin_revoke_invitation', { p_invitation_id: id });
      if (error) throw new Error(friendly(error.message));
    },
    onSuccess: () => { setMsg(null); refresh(); },
    onError: (e) => setMsg((e as Error).message),
  });

  const pending = requests.data?.filter((r) => r.status === 'pending') ?? [];
  const reviewed = requests.data?.filter((r) => r.status !== 'pending') ?? [];

  return (
    <>
      <PageHeader title="Invitations">
        Membership is by invitation. Review requests, or issue a code yourself. Nothing is emailed automatically: send the link from your own email.
      </PageHeader>
      {issued && <IssuedNotice issued={issued} onClose={() => setIssued(null)} />}
      {msg && <Notice kind="error" className="mb-4">{msg}</Notice>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Section title={`Requests to review${pending.length ? ` (${pending.length})` : ''}`}>
            {requests.isPending ? <LoadingBlock /> : requests.isError ? <ErrorNotice error={requests.error} onRetry={() => requests.refetch()} /> :
             pending.length === 0 ? <EmptyState title="No requests waiting">New requests from the invitation page appear here.</EmptyState> : (
              <ul className="divide-y divide-line">
                {pending.map((r) => (
                  <li key={r.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-medium">{r.full_name} <span className="font-normal text-muted">· {r.email}</span></p>
                      <span className="text-xs text-muted">{formatDateTime(r.created_at)}</span>
                    </div>
                    {r.about ? <p className="mt-1.5 whitespace-pre-line text-sm text-muted">{r.about}</p> : <p className="mt-1.5 text-sm italic text-muted">No note.</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" loading={review.isPending && review.variables?.id === r.id && review.variables.approve}
                        onClick={() => review.mutate({ id: r.id, approve: true })}>Approve and issue invitation</Button>
                      <ReasonAction label="Decline" variant="secondary" busy={review.isPending}
                        onConfirm={(note) => review.mutate({ id: r.id, approve: false, note })} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Invitation codes">
            {invitations.isPending ? <LoadingBlock /> : invitations.isError ? <ErrorNotice error={invitations.error} onRetry={() => invitations.refetch()} /> :
             invitations.data.length === 0 ? <EmptyState title="No invitations yet">Codes you issue or approve appear here.</EmptyState> : (
              <Table caption="Invitation codes" head={['Code', 'For', 'Status', 'Expires', '']}>
                {invitations.data.map((i) => {
                  const st = invitationState(i);
                  return (
                    <tr key={i.id}>
                      <td className="px-3 py-2.5 font-mono text-xs">{i.code}</td>
                      <td className="px-3 py-2.5"><span className="block">{i.email ?? 'Anyone with the code'}{i.role === 'admin' && <> <Badge tone="accent">Admin</Badge></>}</span>{i.note && <span className="block text-xs text-muted">{i.note}</span>}</td>
                      <td className="px-3 py-2.5"><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted">{i.used_at ? `Used ${formatDate(i.used_at)}` : formatDate(i.expires_at)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        {st.label === 'Open' && (
                          <>
                            <CopyButton value={inviteLink(i.code)} label={`Copy invitation link ${i.code}`} />
                            <Button size="sm" variant="ghost" loading={revoke.isPending && revoke.variables === i.id}
                              onClick={() => { if (window.confirm('Revoke this invitation? The link stops working.')) revoke.mutate(i.id); }}>Revoke</Button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </Table>
            )}
          </Section>

          {reviewed.length > 0 && (
            <Section title="Reviewed requests">
              <Table caption="Reviewed requests" head={['Name', 'Email', 'Outcome', 'Reviewed']}>
                {reviewed.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2.5">{r.full_name}</td>
                    <td className="px-3 py-2.5 text-muted">{r.email}</td>
                    <td className="px-3 py-2.5"><Badge tone={r.status === 'invited' ? 'long' : 'neutral'}>{r.status === 'invited' ? 'Invited' : 'Declined'}</Badge>{r.review_note && <span className="block text-xs text-muted">{r.review_note}</span>}</td>
                    <td className="px-3 py-2.5 text-xs text-muted">{r.reviewed_at ? formatDate(r.reviewed_at) : ''}</td>
                  </tr>
                ))}
              </Table>
            </Section>
          )}
        </div>

        <Section title="Issue an invitation">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <TextField label="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} spellCheck={false}
              autoComplete="off" hint="Optional. If set, only this email can use the code." />
            {isOwner && (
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
            <Button type="submit" loading={create.isPending}>Issue invitation</Button>
          </form>
        </Section>
      </div>
    </>
  );
}
