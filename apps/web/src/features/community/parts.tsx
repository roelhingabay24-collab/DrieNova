import { formatDateTime, limits, validateBody, type CommunityComment, type CommunityMedia, type CommunityPost } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag, ImageOff, Maximize2, MessageCircle, Pencil, Pin, Reply, Trash2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { ChartLightbox } from '@/components/ui/chart-lightbox';
import { useToast } from '@/components/ui/feedback';
import { TextArea } from '@/components/ui/field';
import { Badge, LoadingBlock } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, friendlyError } from '@/lib/supabase';
import { ReasonAction } from '../admin/shared';

export const POST_COLUMNS = 'id, author_id, title, body, kind, media, comments_enabled, moderation_status, published_at, pinned_at, edited_at, created_at';
export const KIND_LABEL: Record<CommunityPost['kind'], string> = { discussion: 'Discussion', announcement: 'Announcement', education: 'Education' };

export type Named<T> = T & { author: string; staff: boolean };

/** Adds display names, and whether each author is staff (posts are always staff; comments may be either). */
export async function withAuthors<T extends { author_id: string }>(rows: T[], staffIds?: Set<string>): Promise<Named<T>[]> {
  const ids = [...new Set(rows.map((r) => r.author_id))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data } = await db().from('profiles').select('id, display_name').in('id', ids);
    (data ?? []).forEach((p) => names.set(p.id as string, p.display_name as string));
  }
  return rows.map((r) => ({ ...r, author: names.get(r.author_id) ?? 'Member', staff: staffIds?.has(r.author_id) ?? false }));
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

export function Avatar({ name, staff = false, size = 'md' }: { name: string; staff?: boolean; size?: 'md' | 'sm' }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-semibold ${size === 'md' ? 'size-9 text-xs' : 'size-7 text-[11px]'} ${staff ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-muted'}`}>
      {initials(name)}
    </span>
  );
}

/** Private bucket: each item is shown through a short-lived signed URL. */
function MediaItem({ item }: { item: CommunityMedia }) {
  const [expanded, setExpanded] = useState(false);
  const url = useQuery({
    queryKey: ['community-media', item.path],
    staleTime: 50 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db().storage.from('community-media').createSignedUrl(item.path, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
  if (url.isPending) return <div className="aspect-video motion-safe:animate-pulse rounded-lg bg-surface-2" />;
  if (url.isError) {
    return (
      <div className="flex aspect-video items-center justify-center gap-2 rounded-lg border border-line bg-surface-2/50 text-sm text-muted">
        <ImageOff aria-hidden className="size-4" /> Media unavailable
      </div>
    );
  }
  if (item.type === 'video') {
    return <video src={url.data} controls preload="metadata" playsInline className="aspect-video w-full rounded-lg bg-black" aria-label={item.alt || 'Video'} />;
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setExpanded(true)}
        aria-label={`Inspect ${item.alt || 'image'} in lightbox`}
        className="group relative block w-full cursor-pointer overflow-hidden rounded-lg border border-line bg-surface-2/30 text-left transition-colors hover:border-accent/60"
      >
        <img src={url.data} alt={item.alt ?? ''} loading="lazy" decoding="async" className="w-full object-contain" />
        <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md border border-line bg-surface/90 px-2 py-0.5 text-[11px] font-medium text-ink opacity-90 shadow-xs transition-opacity group-hover:opacity-100">
          <Maximize2 aria-hidden className="size-3 text-accent-text" />
          Zoom
        </span>
      </button>
      {expanded && (
        <ChartLightbox
          title="Attached chart / image"
          ariaLabel="Community image"
          src={url.data}
          alt={item.alt ?? 'Community attachment'}
          onClose={() => setExpanded(false)}
        />
      )}
    </>
  );
}

export function MediaGallery({ media }: { media: CommunityMedia[] }) {
  if (!media.length) return null;
  return (
    <div className={`mt-3 grid gap-2 ${media.length > 1 ? 'sm:grid-cols-2' : ''}`}>
      {media.map((m) => <MediaItem key={m.path} item={m} />)}
    </div>
  );
}

/** The post itself: author line, title, body and media. Plain text only, never rendered as HTML. */
export function PostContent({ post, author }: { post: CommunityPost; author: string }) {
  return (
    <>
      {post.pinned_at && (
        <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted"><Pin aria-hidden className="size-3.5" /> Pinned</p>
      )}
      <div className="flex items-center gap-3">
        <Avatar name={author} staff />
        <p className="min-w-0 text-[13px] leading-tight">
          <span className="font-medium">{author}</span> <Badge tone="accent" className="ml-1 align-middle">Mentor</Badge>
          <span className="block text-muted">
            {post.published_at ? formatDateTime(post.published_at) : 'Not published'}{post.edited_at ? ' · edited' : ''}
            {post.kind !== 'discussion' && <> · {KIND_LABEL[post.kind]}</>}
          </span>
        </p>
      </div>
      {post.title && <h2 className="mt-3 text-base font-semibold">{post.title}</h2>}
      <p className="mt-1.5 whitespace-pre-line break-words text-sm leading-relaxed">{post.body}</p>
      <MediaGallery media={post.media ?? []} />
    </>
  );
}

function CommentForm({ label, initial = '', submitLabel, onSubmit, onCancel, busy }: {
  label: string; initial?: string; submitLabel: string; onSubmit: (body: string) => void; onCancel?: () => void; busy: boolean;
}) {
  const [body, setBody] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  function submit(e: FormEvent) {
    e.preventDefault();
    const v = validateBody(body, limits.commentBody.max);
    setError(v);
    if (!v) { onSubmit(body.trim()); if (!initial) setBody(''); }
  }
  return (
    <form onSubmit={submit} className="space-y-2">
      <TextArea label={label} value={body} onChange={(e) => setBody(e.target.value)} error={error} maxLength={limits.commentBody.max} rows={2} />
      <div className="flex justify-end gap-2">
        {onCancel && <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" variant="secondary" size="sm" loading={busy}>{submitLabel}</Button>
      </div>
    </form>
  );
}

function ConfirmDeleteDialog({ onCancel, onConfirm, busy }: { onCancel: () => void; onConfirm: () => void; busy: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); if (!busy) onCancel(); }}
      onClick={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}
      className="motion-pop m-auto w-[min(420px,92vw)] overflow-hidden rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl shadow-shade/40 backdrop:bg-black/55">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h3 id={titleId} className="text-base font-semibold">Delete comment</h3>
        <button type="button" aria-label="Close dialog" disabled={busy} onClick={onCancel}
          className="grid size-9 cursor-pointer place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-ink pointer-coarse:size-11">
          <X aria-hidden className="size-4" />
        </button>
      </div>
      <div className="p-5 text-sm text-muted">Delete this comment? Any replies to it will also be deleted.</div>
      <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>Cancel</Button>
        <Button type="button" variant="danger" size="sm" loading={busy} onClick={onConfirm}>Delete</Button>
      </div>
    </dialog>
  );
}

function ReportCommentDialog({ onCancel, onSubmit, busy }: { onCancel: () => void; onSubmit: (reason: string) => void; busy: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 3) { setError('Describe the issue in at least 3 characters.'); return; }
    onSubmit(trimmed.slice(0, 1000));
  }
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); if (!busy) onCancel(); }}
      onClick={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}
      className="motion-pop m-auto w-[min(480px,92vw)] overflow-hidden rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl shadow-shade/40 backdrop:bg-black/55">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h3 id={titleId} className="text-base font-semibold">Report comment</h3>
        <button type="button" aria-label="Close dialog" disabled={busy} onClick={onCancel}
          className="grid size-9 cursor-pointer place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-ink pointer-coarse:size-11">
          <X aria-hidden className="size-4" />
        </button>
      </div>
      <form onSubmit={submit} className="space-y-4 p-5" noValidate>
        <TextArea label="What is wrong with this comment?" value={reason} onChange={(e) => { setReason(e.target.value); setError(null); }}
          error={error} maxLength={1000} rows={3} hint="3–1,000 characters. Sent privately to the mentor for review." required autoFocus />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant="primary" size="sm" loading={busy}>Submit report</Button>
        </div>
      </form>
    </dialog>
  );
}

const linkBtn = 'inline-flex min-h-7 cursor-pointer items-center gap-1 rounded px-1 text-xs text-muted hover:text-ink pointer-coarse:min-h-10';

/**
 * Comments and one level of replies. Members comment, reply, edit or delete their own, and report others.
 * With `moderate`, admins also hide or remove any comment (recorded with a reason in the audit log).
 */
export function CommentThread({ post, staffIds, moderate = false }: { post: CommunityPost; staffIds: Set<string>; moderate?: boolean }) {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const key = ['comments', post.id];

  const comments = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await db().from('comments').select('id, post_id, parent_id, author_id, body, moderation_status, edited_at, created_at')
        .eq('post_id', post.id).order('created_at').limit(300);
      if (error) throw error;
      return withAuthors(data as CommunityComment[], staffIds);
    },
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: key });
  const fail = (e: unknown) => setNotice(friendlyError(e));

  const add = useMutation({
    mutationFn: async ({ body, parent }: { body: string; parent: string | null }) => {
      const { error } = await db().from('comments').insert({ post_id: post.id, author_id: userId, body, parent_id: parent });
      if (error) throw error;
    },
    onSuccess: () => { setReplyTo(null); setNotice(null); refresh(); },
    onError: fail,
  });
  const edit = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: string }) => {
      const { error } = await db().from('comments').update({ body }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => { setEditing(null); refresh(); },
    onError: fail,
  });
  const moderateMut = useMutation({
    mutationFn: async ({ id, status, reason }: { id: string; status: 'hidden' | 'removed' | 'visible'; reason: string }) => {
      const { error } = await db().rpc('admin_moderate', { p_target_type: 'comment', p_target_id: id, p_status: status, p_reason: reason });
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: fail,
  });

  const removeMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db().from('comments').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => { setDeletingId(null); toast.success('Comment deleted'); refresh(); },
    onError: (e) => { setDeletingId(null); fail(e); },
  });
  const reportMut = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { error } = await db().from('reports').insert({ reporter_id: userId, target_type: 'comment', target_id: id, reason });
      if (error) throw error;
    },
    onSuccess: () => { setReportingId(null); setNotice('Reported. The mentor will review it.'); toast.success('Comment reported'); },
    onError: (e) => { setReportingId(null); fail(e); },
  });

  const all = comments.data ?? [];
  const top = all.filter((c) => !c.parent_id);
  const repliesOf = (id: string) => all.filter((c) => c.parent_id === id);

  function item(c: Named<CommunityComment>, depth: 0 | 1) {
    const mine = c.author_id === userId;
    return (
      <li key={c.id} className={depth ? 'mt-3' : ''}>
        <div className="flex gap-2.5">
          <Avatar name={c.author} staff={c.staff} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px]">
              <span className="font-medium">{c.author}</span>
              {c.staff && <span className="ml-1.5 text-xs text-accent-text">Mentor</span>}
              <span className="ml-1.5 text-xs text-muted">{formatDateTime(c.created_at)}{c.edited_at ? ' · edited' : ''}</span>
              {c.moderation_status !== 'visible' && <Badge tone="warn" className="ml-1.5">{c.moderation_status === 'hidden' ? 'Hidden' : 'Removed'}</Badge>}
            </p>
            {editing === c.id ? (
              <div className="mt-1.5">
                <CommentForm label="Edit comment" initial={c.body} submitLabel="Save" busy={edit.isPending}
                  onSubmit={(body) => edit.mutate({ id: c.id, body })} onCancel={() => setEditing(null)} />
              </div>
            ) : (
              <p className="mt-0.5 whitespace-pre-line break-words text-sm">{c.body}</p>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-2">
              {depth === 0 && post.comments_enabled && (
                <button type="button" className={linkBtn} onClick={() => setReplyTo(replyTo === c.id ? null : c.id)} aria-expanded={replyTo === c.id}>
                  <Reply aria-hidden className="size-3" /> Reply
                </button>
              )}
              {mine && editing !== c.id && c.moderation_status !== 'removed' && (
                <button type="button" className={linkBtn} onClick={() => setEditing(c.id)}><Pencil aria-hidden className="size-3" /> Edit</button>
              )}
              {(mine || moderate) && (
                <button type="button" className={linkBtn} onClick={() => setDeletingId(c.id)}><Trash2 aria-hidden className="size-3" /> Delete</button>
              )}
              {!mine && !moderate && (
                <button type="button" className={linkBtn} onClick={() => setReportingId(c.id)}><Flag aria-hidden className="size-3" /> Report</button>
              )}
              {moderate && !mine && (c.moderation_status === 'visible'
                ? <ReasonAction label="Hide" busy={moderateMut.isPending} onConfirm={(reason) => moderateMut.mutate({ id: c.id, status: 'hidden', reason })} />
                : <ReasonAction label="Restore" busy={moderateMut.isPending} onConfirm={(reason) => moderateMut.mutate({ id: c.id, status: 'visible', reason })} />)}
            </div>
            {depth === 0 && (
              <>
                {repliesOf(c.id).length > 0 && (
                  <ul className="mt-1 border-l border-line pl-4">
                    {repliesOf(c.id).map((r) => item(r, 1))}
                  </ul>
                )}
                {replyTo === c.id && (
                  <div className="mt-2 pl-4">
                    <CommentForm label={`Reply to ${c.author}`} submitLabel="Reply" busy={add.isPending}
                      onSubmit={(body) => add.mutate({ body, parent: c.id })} onCancel={() => setReplyTo(null)} />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </li>
    );
  }

  return (
    <div className="mt-4 border-t border-line pt-4">
      {comments.isPending ? <LoadingBlock label="Loading comments" /> : comments.isError ? (
        <p className="text-sm text-muted">Comments could not be loaded. {friendlyError(comments.error)}</p>
      ) : top.length === 0 ? (
        (post.comments_enabled || moderate) ? <p className="text-sm text-muted">No comments yet.</p> : null
      ) : (
        <ul className="space-y-4" aria-label="Comments">
          {top.map((c) => item(c, 0))}
        </ul>
      )}
      {notice && <p role="status" className="mt-3 text-sm text-muted">{notice}</p>}
      <div className={top.length === 0 && !post.comments_enabled && !moderate ? '' : 'mt-4'}>
        {post.comments_enabled || moderate
          ? <CommentForm label="Write a comment" submitLabel="Comment" busy={add.isPending && !replyTo} onSubmit={(body) => add.mutate({ body, parent: null })} />
          : <p className="flex items-center gap-1.5 text-sm text-muted"><MessageCircle aria-hidden className="size-4" /> Comments are turned off for this post.</p>}
      </div>
      {deletingId && <ConfirmDeleteDialog busy={removeMut.isPending} onCancel={() => setDeletingId(null)} onConfirm={() => removeMut.mutate(deletingId)} />}
      {reportingId && <ReportCommentDialog busy={reportMut.isPending} onCancel={() => setReportingId(null)} onSubmit={(reason) => reportMut.mutate({ id: reportingId, reason })} />}
    </div>
  );
}

/** Ids of staff accounts, to label mentor comments. Readable to members through the public staff view. */
export function useStaffIds(enabled = true) {
  return useQuery({
    queryKey: ['community-staff'],
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data } = await db().rpc('community_staff_ids');
      return new Set(((data as string[] | null) ?? []));
    },
  });
}
