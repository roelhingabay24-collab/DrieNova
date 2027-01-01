import { formatDate, limits, validateBody, type CommunityMedia, type CommunityPost } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { useConfirm, useToast } from '@/components/ui/feedback';
import { Checkbox, SelectField, TextArea, TextField } from '@/components/ui/field';
import { MediaUploadGrid } from '@/components/ui/image-upload';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, friendlyError } from '@/lib/supabase';
import { CommentThread, KIND_LABEL, POST_COLUMNS, PostContent, useStaffIds, withAuthors } from '../community/parts';
import { readPage } from '@/components/ui/pages';
import { ADMIN_PAGE_SIZE, ADMIN_PAGE_SIZES, EditorDialog, ListPages, Table } from './shared';
import { failedUploadMessage } from './uploadCleanup';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from './uploadLimits';

const MAX_MEDIA = 6;
const MAX_IMAGE = 10 * 1024 * 1024;
const ACCEPT = 'image/png,image/jpeg,image/webp,video/mp4,video/webm';

type Draft = { id: string | null; title: string; body: string; kind: CommunityPost['kind']; comments: boolean; media: CommunityMedia[] };
const empty: Draft = { id: null, title: '', body: '', kind: 'discussion', comments: true, media: [] };

type Summary = Pick<CommunityPost, 'id' | 'title' | 'published_at' | 'pinned_at' | 'moderation_status' | 'kind' | 'created_at' | 'comments_enabled'>;

function status(p: Summary) {
  if (p.moderation_status !== 'visible') return { label: 'Hidden', tone: 'warn' as const };
  if (!p.published_at) return { label: 'Draft', tone: 'neutral' as const };
  return { label: 'Published', tone: 'long' as const };
}

export function AdminCommunityPage() {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const [d, setD] = useState<Draft>(empty);
  const [initialDraft, setInitialDraft] = useState<Draft>(empty);
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<{ body?: string | null; files?: string | null }>({});
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [openComments, setOpenComments] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const staff = useStaffIds(Boolean(openComments));
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const drafts = params.get('view') === 'drafts';
  const rawPage = Number(params.get('page') || 0);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 0;
  function navigate(showDrafts: boolean, nextPage = 0) {
    setParams({ ...(showDrafts ? { view: 'drafts' } : {}), ...(nextPage ? { page: String(nextPage) } : {}) });
  }
  const closeEditor = () => { setEditorOpen(false); setD(empty); setFiles([]); setErrors({}); setEditorError(null); };

  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const posts = useQuery({
    queryKey: ['admin-community', drafts, page, size],
    queryFn: async () => {
      const query = db().from('community_posts').select('id,title,published_at,pinned_at,moderation_status,kind,created_at,comments_enabled', { count: 'exact' })
        .order('pinned_at', { ascending: false, nullsFirst: false })
        .order(drafts ? 'created_at' : 'published_at', { ascending: false }).order('id')
        .range(page * size, (page + 1) * size);
      return readPage<Summary>(await (drafts ? query.is('published_at', null) : query.not('published_at', 'is', null)));
    },
  });
  const detail = useQuery({
    queryKey: ['admin-community-post', selected],
    enabled: Boolean(selected),
    queryFn: async () => {
      const { data, error } = await db().from('community_posts').select(POST_COLUMNS).eq('id', selected!).single();
      if (error) throw error;
      return (await withAuthors([data as unknown as CommunityPost]))[0]!;
    },
  });
  function closeDetails() { setSelected(null); setOpenComments(null); }
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin-community'] });
    void qc.invalidateQueries({ queryKey: ['admin-community-post'] });
    void qc.invalidateQueries({ queryKey: ['community'] });
  };

  function pickFiles(incoming: File[]) {
    const bad = incoming.find((f) => !ACCEPT.split(',').includes(f.type) || f.size > (f.type.startsWith('video/') ? MAX_UPLOAD_BYTES : MAX_IMAGE));
    if (bad) return setErrors((e) => ({ ...e, files: `${bad.name}: use PNG, JPEG or WebP images up to 10 MB, or MP4/WebM videos up to ${MAX_UPLOAD_MB} MB.` }));
    if (files.length + incoming.length + d.media.length > MAX_MEDIA) return setErrors((e) => ({ ...e, files: `Up to ${MAX_MEDIA} images or videos per post.` }));
    setErrors((e) => ({ ...e, files: null }));
    setFiles((prev) => [...prev, ...incoming]);
  }

  const save = useMutation({
    mutationFn: async (publish: boolean) => {
      const uploaded: CommunityMedia[] = [];
      const fresh = () => uploaded.map(({ path }) => ({ bucket: 'community-media', path }));
      for (const f of files) {
        const ext = f.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
        const path = `posts/${crypto.randomUUID()}.${ext}`;
        const { error } = await db().storage.from('community-media').upload(path, f, { contentType: f.type, upsert: false });
        if (error) throw new Error(await failedUploadMessage(`Upload failed for ${f.name}: ${error.message}`, fresh()));
        uploaded.push({ type: f.type.startsWith('video/') ? 'video' : 'image', path, alt: '' });
      }
      const row = { title: d.title.trim(), body: d.body.trim(), kind: d.kind, comments_enabled: d.comments, media: [...d.media, ...uploaded] };
      const fields = publish ? { ...row, published_at: new Date().toISOString() } : row;
      const write = d.id ? db().from('community_posts').update(fields).eq('id', d.id)
        : db().from('community_posts').insert({ ...fields, author_id: userId });
      const { error } = await write.select('id').single();
      if (error) throw new Error(await failedUploadMessage(friendlyError(error), fresh(), error.code));
      return publish;
    },
    onSuccess: (published) => {
      setMsg({ kind: 'success', text: d.id ? 'Post updated.' : published ? 'Post published. It is now at the top of the community feed (below any pinned posts).' : 'Draft saved. Members cannot see it yet.' });
      toast.success(d.id ? 'Post updated' : published ? 'Post published' : 'Draft saved');
      closeEditor(); refresh();
      if (!d.id) navigate(!published);
    },
    onError: (e) => setEditorError(friendlyError(e)),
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
    const ok = await confirm({
      title: 'Delete community post?',
      description: 'This deletes the post and all of its comments permanently. This cannot be undone.',
      confirmLabel: 'Delete post',
      tone: 'danger',
    });
    if (!ok) return;
    const { error } = await db().from('community_posts').delete().eq('id', p.id);
    if (error) return setMsg({ kind: 'error', text: friendlyError(error) });
    if (p.media.length) await db().storage.from('community-media').remove(p.media.map((m) => m.path));
    if (d.id === p.id) setD(empty);
    closeDetails();
    toast.success('Post deleted');
    refresh();
  }

  function submit(publish: boolean) {
    return (e?: FormEvent) => {
      e?.preventDefault();
      if (save.isPending || errors.files) return;
      const v = validateBody(d.body, limits.postBody.max);
      setErrors((x) => ({ ...x, body: v }));
      if (!v) save.mutate(publish);
    };
  }

  function startEdit(p: CommunityPost) {
    const values = { id: p.id, title: p.title, body: p.body, kind: p.kind, comments: p.comments_enabled, media: p.media ?? [] };
    setD(values); setInitialDraft(values);
    setFiles([]);
    setMsg(null);
    closeDetails();
    setEditorOpen(true);
  }

  const editingPublished = Boolean(d.id && posts.data?.find((p) => p.id === d.id)?.published_at);

  return (
    <>
      <PageHeader title="Community" actions={<Button size="sm" onClick={() => { setMsg(null); setInitialDraft(empty); setEditorOpen(true); }}><Plus aria-hidden className="size-4" />New post</Button>}>
        Publish posts, pin announcements, and manage member comments.
      </PageHeader>
      {msg && <Notice kind={msg.kind} className="mb-4">{msg.text}</Notice>}

        <nav aria-label="Post views" className="mb-4 flex gap-2">
          <Button size="sm" variant={drafts ? 'ghost' : 'secondary'} aria-current={!drafts ? 'page' : undefined} onClick={() => navigate(false)}>Published</Button>
          <Button size="sm" variant={drafts ? 'secondary' : 'ghost'} aria-current={drafts ? 'page' : undefined} onClick={() => navigate(true)}>Drafts</Button>
        </nav>
        <div className="space-y-4">
          {posts.isPending ? <LoadingBlock label="Loading posts" /> : posts.isError ? <ErrorNotice error={posts.error} onRetry={() => posts.refetch()} /> :
           posts.data.length === 0 ? <EmptyState icon={<MessageCircle className="size-7" />} title={drafts ? 'No drafts on this page' : 'No published posts on this page'} /> : (
            <Table caption="Community posts" head={['Post', 'Status', '']}>
              {posts.data.slice(0, size).map((post) => <tr key={post.id}>
                <td className="px-3 py-3 wrap-anywhere">
                  <p className="font-semibold">{post.title || 'Untitled post'}</p>
                  <p className="text-xs text-muted">{KIND_LABEL[post.kind]} · {formatDate(post.published_at ?? post.created_at)}</p>
                </td>
                <td className="px-3 py-3"><Badge tone={status(post).tone}>{status(post).label}</Badge>{post.pinned_at && <p className="mt-1 text-xs text-muted">Pinned</p>}</td>
                <td className="px-3 py-3 text-right"><Button size="sm" variant="secondary" aria-label={`Open ${post.title || 'untitled post'}`} onClick={() => { setMsg(null); setSelected(post.id); }}>Open</Button></td>
              </tr>)}
            </Table>
          )}
          {posts.data && <ListPages page={page} hasNext={posts.data.length > size} total={posts.data.total} size={size} noun="posts" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={(next) => navigate(drafts, next)} />}
        </div>
        {selected && <EditorDialog title="Community post" onDismiss={closeDetails} busy={patch.isPending}>
          {detail.isPending ? <LoadingBlock /> : detail.isError ? <ErrorNotice error={detail.error} onRetry={() => void detail.refetch()} /> : (() => {
                const p = detail.data;
                const st = status(p);
                const busy = patch.isPending && patch.variables?.id === p.id;
                return (
                  <div>
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <Badge tone={st.tone}>{st.label}</Badge>
                      {!p.comments_enabled && <Badge>Comments off</Badge>}
                    </div>
                    <PostContent post={p} author={p.author} />
                    {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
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
                  </div>
                );
              })()}
        </EditorDialog>}

          {editorOpen && <EditorDialog title={d.id ? 'Edit post' : 'New post'} busy={save.isPending} onDismiss={closeEditor} dirty={files.length > 0 || JSON.stringify(d) !== JSON.stringify(initialDraft)}>
            <form className="space-y-3" onSubmit={submit(!d.id)}>
              <TextField label="Title" value={d.title} maxLength={160} onChange={(e) => setD({ ...d, title: e.target.value })} hint="Optional, up to 160 characters." />
              <SelectField label="Type" value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as Draft['kind'] })}>
                {Object.entries(KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </SelectField>
              <TextArea label="Post" value={d.body} rows={7} maxLength={limits.postBody.max} error={errors.body} required
                onChange={(e) => setD({ ...d, body: e.target.value })} hint={`${d.body.trim().length}/${limits.postBody.max} characters. Plain text. Education only: no signals, no promised returns.`} />
              <MediaUploadGrid
                label="Images or videos"
                accept={ACCEPT}
                maxItems={MAX_MEDIA}
                existing={d.media.map((m) => ({
                  id: m.path,
                  type: m.type,
                  name: m.path.split('/').pop() ?? m.path,
                }))}
                files={files}
                disabled={save.isPending}
                onAddFiles={pickFiles}
                onRemoveExisting={(path) => {
                  setD({ ...d, media: d.media.filter((x) => x.path !== path) });
                  setErrors((e) => ({ ...e, files: null }));
                }}
                onRemoveFile={(index) => {
                  setFiles((prev) => prev.filter((_, i) => i !== index));
                  setErrors((e) => ({ ...e, files: null }));
                }}
                error={errors.files}
                hint={`Chart screenshots, images (10 MB) or short videos (${MAX_UPLOAD_MB} MB). Up to ${MAX_MEDIA} per post.`}
              />
              <Checkbox label="Allow comments" checked={d.comments} onChange={(e) => setD({ ...d, comments: e.target.checked })} />
              {editorError && <Notice kind="error">{editorError}</Notice>}
              <div className="flex flex-wrap gap-2 pt-1">
                {d.id ? (
                  <>
                    <Button type="submit" loading={save.isPending}>Save changes</Button>
                    {!editingPublished && <Button type="button" variant="secondary" disabled={save.isPending} onClick={() => submit(true)()}>Save and publish</Button>}
                  </>
                ) : (
                  <>
                    <Button type="submit" disabled={save.isPending} loading={save.isPending && save.variables === true}>Publish</Button>
                    <Button type="button" variant="secondary" disabled={save.isPending} loading={save.isPending && save.variables === false} onClick={() => submit(false)()}>Save draft</Button>
                  </>
                )}
                <Button type="button" variant="ghost" disabled={save.isPending} onClick={closeEditor}>Cancel</Button>
              </div>
            </form>
          </EditorDialog>}
    </>
  );
}
