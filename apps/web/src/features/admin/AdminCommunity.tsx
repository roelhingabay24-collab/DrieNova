import { limits, validateBody, type CommunityMedia, type CommunityPost } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox, SelectField, TextArea, TextField } from '@/components/ui/field';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, friendlyError } from '@/lib/supabase';
import { CommentThread, KIND_LABEL, POST_COLUMNS, PostContent, useStaffIds, withAuthors } from '../community/parts';
import { Section } from './shared';

const MAX_MEDIA = 6;
const MAX_IMAGE = 10 * 1024 * 1024;
const MAX_VIDEO = 100 * 1024 * 1024;
const ACCEPT = 'image/png,image/jpeg,image/webp,video/mp4,video/webm';

type Draft = { id: string | null; title: string; body: string; kind: CommunityPost['kind']; comments: boolean; media: CommunityMedia[] };
const empty: Draft = { id: null, title: '', body: '', kind: 'discussion', comments: true, media: [] };

function status(p: CommunityPost) {
  if (p.moderation_status !== 'visible') return { label: 'Hidden', tone: 'warn' as const };
  if (!p.published_at) return { label: 'Draft', tone: 'neutral' as const };
  return { label: 'Published', tone: 'long' as const };
}

export function AdminCommunityPage() {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const staff = useStaffIds();
  const [d, setD] = useState<Draft>(empty);
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<{ body?: string | null; files?: string | null }>({});
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [openComments, setOpenComments] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const posts = useQuery({
    queryKey: ['admin-community'],
    queryFn: async () => {
      const { data, error } = await db().from('community_posts').select(POST_COLUMNS)
        .order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      const rows = await withAuthors(data as unknown as CommunityPost[]);
      // Same order members see: pinned first, then published newest first; drafts at the top for the admin.
      const rank = (p: CommunityPost) => (!p.published_at ? 0 : p.pinned_at ? 1 : 2);
      return [...rows].sort((a, b) => rank(a) - rank(b)
        || String(b.pinned_at ?? '').localeCompare(String(a.pinned_at ?? ''))
        || String(b.published_at ?? b.created_at).localeCompare(String(a.published_at ?? a.created_at)));
    },
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin-community'] });
    void qc.invalidateQueries({ queryKey: ['community'] });
  };

  function pickFiles(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    const bad = chosen.find((f) => !ACCEPT.split(',').includes(f.type) || f.size > (f.type.startsWith('video/') ? MAX_VIDEO : MAX_IMAGE));
    if (bad) return setErrors((e) => ({ ...e, files: `${bad.name}: use PNG, JPEG or WebP images up to 10 MB, or MP4/WebM videos up to 100 MB.` }));
    if (chosen.length + d.media.length > MAX_MEDIA) return setErrors((e) => ({ ...e, files: `Up to ${MAX_MEDIA} images or videos per post.` }));
    setErrors((e) => ({ ...e, files: null }));
    setFiles(chosen);
  }

  const save = useMutation({
    mutationFn: async (publish: boolean) => {
      const uploaded: CommunityMedia[] = [];
      for (const f of files) {
        const ext = f.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
        const path = `posts/${crypto.randomUUID()}.${ext}`;
        const { error } = await db().storage.from('community-media').upload(path, f, { contentType: f.type, upsert: false });
        if (error) throw new Error(`Upload failed for ${f.name}: ${error.message}`);
        uploaded.push({ type: f.type.startsWith('video/') ? 'video' : 'image', path, alt: '' });
      }
      const row = { title: d.title.trim(), body: d.body.trim(), kind: d.kind, comments_enabled: d.comments, media: [...d.media, ...uploaded] };
      if (d.id) {
        const patch = publish ? { ...row, published_at: new Date().toISOString() } : row;
        const { error } = await db().from('community_posts').update(patch).eq('id', d.id);
        if (error) throw error;
      } else {
        const { error } = await db().from('community_posts').insert({ ...row, author_id: userId, published_at: publish ? new Date().toISOString() : null });
        if (error) throw error;
      }
      return publish;
    },
    onSuccess: (published) => {
      setMsg({ kind: 'success', text: d.id ? 'Post updated.' : published ? 'Post published. It is now at the top of the community feed (below any pinned posts).' : 'Draft saved. Members cannot see it yet.' });
      setD(empty); setFiles([]); refresh();
    },
    onError: (e) => setMsg({ kind: 'error', text: friendlyError(e) }),
  });

  const patch = useMutation({
    mutationFn: async ({ id, values }: { id: string; values: Partial<CommunityPost> }) => {
      const { error } = await db().from('community_posts').update(values).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => { setMsg(null); refresh(); },
    onError: (e) => setMsg({ kind: 'error', text: friendlyError(e) }),
  });

  async function remove(p: CommunityPost) {
    if (!window.confirm('Delete this post and all its comments? This cannot be undone.')) return;
    const { error } = await db().from('community_posts').delete().eq('id', p.id);
    if (error) return setMsg({ kind: 'error', text: friendlyError(error) });
    if (p.media.length) await db().storage.from('community-media').remove(p.media.map((m) => m.path));
    if (d.id === p.id) setD(empty);
    refresh();
  }

  function submit(publish: boolean) {
    return (e?: FormEvent) => {
      e?.preventDefault();
      const v = validateBody(d.body, limits.postBody.max);
      setErrors((x) => ({ ...x, body: v }));
      if (!v) save.mutate(publish);
    };
  }

  function startEdit(p: CommunityPost) {
    setD({ id: p.id, title: p.title, body: p.body, kind: p.kind, comments: p.comments_enabled, media: p.media ?? [] });
    setFiles([]);
    setMsg(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    formRef.current?.querySelector('input')?.focus({ preventScroll: true });
  }

  const editingPublished = Boolean(d.id && posts.data?.find((p) => p.id === d.id)?.published_at);

  return (
    <>
      <PageHeader title="Community">
        Only you and other admins post here. Members read, comment and reply. Pinned posts stay on top; everything else is newest first. New comments never move a post.
      </PageHeader>
      {msg && <Notice kind={msg.kind} className="mb-4">{msg.text}</Notice>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="order-2 space-y-4 xl:order-1">
          {posts.isPending ? <LoadingBlock label="Loading posts" /> : posts.isError ? <ErrorNotice error={posts.error} onRetry={() => posts.refetch()} /> :
           posts.data.length === 0 ? <EmptyState icon={<MessageCircle className="size-7" />} title="No posts yet">Write the first post. Members see it as soon as you publish.</EmptyState> : (
            <ul className="rounded-lg border border-line [&>*+*]:border-t [&>*+*]:border-line" aria-label="Community posts">
              {posts.data.map((p) => {
                const st = status(p);
                const busy = patch.isPending && patch.variables?.id === p.id;
                return (
                  <li key={p.id} className="px-4 py-5 sm:px-6">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <Badge tone={st.tone}>{st.label}</Badge>
                      {!p.comments_enabled && <Badge>Comments off</Badge>}
                    </div>
                    <PostContent post={p} author={p.author} />
                    <div className="mt-4 flex flex-wrap gap-2">
                      {p.published_at ? (
                        <>
                          <Button size="sm" variant="secondary" loading={busy && 'pinned_at' in (patch.variables?.values ?? {})}
                            onClick={() => patch.mutate({ id: p.id, values: { pinned_at: p.pinned_at ? null : new Date().toISOString() } })}>
                            {p.pinned_at ? 'Unpin' : 'Pin to top'}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => patch.mutate({ id: p.id, values: { published_at: null, pinned_at: null } })}>Unpublish</Button>
                        </>
                      ) : (
                        <Button size="sm" onClick={() => patch.mutate({ id: p.id, values: { published_at: new Date().toISOString() } })}>Publish</Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => patch.mutate({ id: p.id, values: { comments_enabled: !p.comments_enabled } })}>
                        {p.comments_enabled ? 'Turn off comments' : 'Turn on comments'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => startEdit(p)}>Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => setOpenComments(openComments === p.id ? null : p.id)} aria-expanded={openComments === p.id}>
                        {openComments === p.id ? 'Hide comments' : 'Comments'}
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => remove(p)}>Delete</Button>
                    </div>
                    {openComments === p.id && <CommentThread post={p} staffIds={staff.data ?? new Set()} moderate />}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="order-1 xl:order-2">
          <Section title={d.id ? 'Edit post' : 'New post'}>
            <form ref={formRef} className="space-y-3" onSubmit={submit(!d.id)}>
              <TextField label="Title" value={d.title} maxLength={160} onChange={(e) => setD({ ...d, title: e.target.value })} hint="Optional, up to 160 characters." />
              <SelectField label="Type" value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as Draft['kind'] })}>
                {Object.entries(KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </SelectField>
              <TextArea label="Post" value={d.body} rows={7} maxLength={limits.postBody.max} error={errors.body} required
                onChange={(e) => setD({ ...d, body: e.target.value })} hint={`${d.body.trim().length}/${limits.postBody.max} characters. Plain text. Education only: no signals, no promised returns.`} />
              {d.media.length > 0 && (
                <ul className="space-y-1 text-sm">
                  {d.media.map((m) => (
                    <li key={m.path} className="flex items-center justify-between gap-2 rounded-md border border-line px-2.5 py-1.5">
                      <span className="truncate text-muted">{m.type === 'video' ? 'Video' : 'Image'} · {m.path.split('/').pop()}</span>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setD({ ...d, media: d.media.filter((x) => x.path !== m.path) })}>Remove</Button>
                    </li>
                  ))}
                </ul>
              )}
              <TextField label="Images or videos" type="file" accept={ACCEPT} multiple onChange={(e) => pickFiles(e.target.files)} error={errors.files}
                hint={`Chart screenshots, images (10 MB) or short videos (100 MB). Up to ${MAX_MEDIA} per post.`} />
              <Checkbox label="Allow comments" checked={d.comments} onChange={(e) => setD({ ...d, comments: e.target.checked })} />
              <div className="flex flex-wrap gap-2 pt-1">
                {d.id ? (
                  <>
                    <Button type="submit" loading={save.isPending}>Save changes</Button>
                    {!editingPublished && <Button type="button" variant="secondary" onClick={() => submit(true)()}>Save and publish</Button>}
                    <Button type="button" variant="ghost" onClick={() => { setD(empty); setFiles([]); }}>Cancel</Button>
                  </>
                ) : (
                  <>
                    <Button type="submit" loading={save.isPending && save.variables === true}>Publish</Button>
                    <Button type="button" variant="secondary" loading={save.isPending && save.variables === false} onClick={() => submit(false)()}>Save draft</Button>
                  </>
                )}
              </div>
            </form>
          </Section>
        </div>
      </div>
    </>
  );
}
