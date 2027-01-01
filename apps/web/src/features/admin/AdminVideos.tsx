import { formatDate, formatMinutes, VIDEO_ACCESS_LABEL, VIDEO_CATEGORIES, type Video, type VideoAccess, type VideoCategory } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, PlayCircle, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { VideoPlayer } from '@/features/learning/VideoPlayer';
import { Button } from '@/components/ui/button';
import { useConfirm, useToast } from '@/components/ui/feedback';
import { SelectField, TextArea, TextField } from '@/components/ui/field';
import { FileUploadCard, ImageUploadCard } from '@/components/ui/image-upload';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, friendlyError } from '@/lib/supabase';
import { failedUploadMessage } from './uploadCleanup';
import { uploadSizeError } from './uploadLimits';
import { removeMedia, uploadVideo, useVideoStorage, videoHint } from './videoStorage';
import { openSignedMedia } from '../trades/queries';
import { thumbUrl, VIDEO_COLUMNS } from '../videos/queries';
import { readPage } from '@/components/ui/pages';
import { ADMIN_PAGE_SIZE, ADMIN_PAGE_SIZES, EditorDialog, ListPages, Section, Table } from './shared';

const MAX_THUMB = 2 * 1024 * 1024;
const needsCourse = (a: VideoAccess) => a === 'course_buyers' || a === 'membership_or_course';
const LIST_COLUMNS = 'id,title,category,access,duration_seconds,publish_at,expires_at,courses(title)';
type VideoSummary = Pick<Video, 'id' | 'title' | 'category' | 'access' | 'duration_seconds' | 'publish_at' | 'expires_at' | 'courses'>;

/** datetime-local works in local time; the database stores UTC. */
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

type Form = {
  id: string | null; title: string; description: string; category: VideoCategory; access: VideoAccess; course_id: string;
  duration: number; publish: 'draft' | 'now' | 'schedule'; publish_at: string; expires_at: string;
  object_path: string | null; bucket: string; thumbnail_path: string | null;
};
const empty: Form = { id: null, title: '', description: '', category: 'tutorial', access: 'membership', course_id: '', duration: 0, publish: 'now', publish_at: '', expires_at: '', object_path: null, bucket: 'library-media', thumbnail_path: null };

function status(v: VideoSummary) {
  const now = Date.now();
  if (!v.publish_at) return { label: 'Draft', tone: 'neutral' as const };
  if (new Date(v.publish_at).getTime() > now) return { label: `Scheduled ${formatDate(v.publish_at)}`, tone: 'accent' as const };
  if (v.expires_at && new Date(v.expires_at).getTime() <= now) return { label: 'Expired', tone: 'neutral' as const };
  return { label: 'Published', tone: 'long' as const };
}

/** Reads a video file's length in the browser, so admins do not type it. */
export function readDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement('video');
    el.preload = 'metadata';
    const url = URL.createObjectURL(file);
    const finish = (seconds: number) => {
      window.clearTimeout(timeout);
      el.onloadedmetadata = null;
      el.onerror = null;
      URL.revokeObjectURL(url);
      resolve(seconds);
    };
    const timeout = window.setTimeout(() => finish(0), 5000);
    el.onloadedmetadata = () => finish(Number.isFinite(el.duration) ? Math.round(el.duration) : 0);
    el.onerror = () => finish(0);
    el.src = url;
  });
}

/**
 * Staff preview. Staff stay in /admin (ADR 0009), so this is where they watch a video. The link is
 * signed by get-signed-media, which calls authorize_media; that allows staff with MFA. Drafts and
 * scheduled videos can be checked before members see them.
 */
function PreviewDialog({ video, onDismiss }: { video: VideoSummary; onDismiss: () => void }) {
  const player = useRef<HTMLVideoElement>(null);
  const src = useQuery({
    queryKey: ['admin-video-preview', video.id],
    queryFn: () => openSignedMedia('video', video.id),
    retry: false,
    gcTime: 0,
  });
  return (
    <EditorDialog title={video.title} description="Preview. Members see the same file in the Video Library." onDismiss={onDismiss} wide>
      {src.isPending ? <div className="aspect-video motion-safe:animate-pulse rounded-lg bg-surface-2" /> :
       src.isError ? <Notice kind="error" title="The video could not be loaded">{friendlyError(src.error)}</Notice> : (
        <VideoPlayer videoRef={player} src={src.data.url} title={video.title} autoPlay onError={() => void src.refetch()} />
      )}
    </EditorDialog>
  );
}

export function AdminVideosPage() {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const storage = useVideoStorage();
  const [percent, setPercent] = useState<number | null>(null);
  const [f, setF] = useState<Form>(empty);
  const [video, setVideo] = useState<{ file: File; duration: number } | null>(null);
  const [thumb, setThumb] = useState<File | null>(null);
  const [thumbPreview, setThumbPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [fileErrors, setFileErrors] = useState<{ video?: string | null; thumb?: string | null }>({});
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [preview, setPreview] = useState<VideoSummary | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const [category, setCategory] = useState<VideoCategory | ''>('');
  const [durationPending, setDurationPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!thumb) {
      setThumbPreview(null);
      return;
    }
    const url = URL.createObjectURL(thumb);
    setThumbPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [thumb]);

  const videos = useQuery({
    queryKey: ['admin-videos', category, page, size],
    queryFn: async () => {
      let query = db().from('videos').select(LIST_COLUMNS, { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(page * size, (page + 1) * size);
      if (category) query = query.eq('category', category);
      return readPage<VideoSummary>(await query);
    },
  });
  const courses = useQuery({
    queryKey: ['admin-course-options'],
    enabled: editorOpen && needsCourse(f.access),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db().from('courses').select('id, title').order('title');
      if (error) throw error;
      return data as { id: string; title: string }[];
    },
  });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['admin-videos'] }); void qc.invalidateQueries({ queryKey: ['videos'] }); };
  const closeEditor = () => {
    setEditorOpen(false); setF(empty); setVideo(null); setThumb(null); setErrors({}); setFileErrors({}); setFormError(null);
  };
  const openNew = () => { setMsg(null); setEditorOpen(true); };

  async function pickVideo(file: File | undefined) {
    setVideo(null);
    setErrors((e) => ({ ...e, video: null }));
    if (!file) return setFileErrors((e) => ({ ...e, video: null }));
    const problem = ['video/mp4', 'video/webm'].includes(file.type) ? uploadSizeError(file, storage.maxMb) : 'Use an MP4 or WebM file.';
    if (problem) return setFileErrors((e) => ({ ...e, video: problem }));
    setFileErrors((e) => ({ ...e, video: null }));
    setDurationPending(true);
    setVideo({ file, duration: await readDuration(file) });
    setDurationPending(false);
  }
  function pickThumb(file: File | undefined) {
    setThumb(null);
    if (!file) return setFileErrors((e) => ({ ...e, thumb: null }));
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > MAX_THUMB) {
      return setFileErrors((e) => ({ ...e, thumb: 'Use a PNG, JPEG or WebP image up to 2 MB (16:9 works best).' }));
    }
    setFileErrors((e) => ({ ...e, thumb: null }));
    setThumb(file);
  }

  const publishDate = () => f.publish === 'draft' ? null
    : f.publish === 'schedule' ? fromLocalInput(f.publish_at)
    : f.publish_at && new Date(f.publish_at).getTime() <= Date.now() ? fromLocalInput(f.publish_at) : new Date().toISOString();

  const save = useMutation({
    mutationFn: async () => {
      let object_path = f.object_path;
      let bucket = f.bucket;
      let thumbnail_path = f.thumbnail_path;
      const uploads: { bucket: string; path: string }[] = [];
      if (video) {
        const path = `videos/${crypto.randomUUID()}.${video.file.type === 'video/webm' ? 'webm' : 'mp4'}`;
        bucket = await uploadVideo(storage, 'library-media', path, video.file, setPercent);
        object_path = path;
        uploads.push({ bucket, path });
      }
      if (thumb) {
        const path = `video-thumbs/${crypto.randomUUID()}.${thumb.type.split('/')[1]}`;
        const { error } = await db().storage.from('public-assets').upload(path, thumb, { cacheControl: '31536000', contentType: thumb.type, upsert: false });
        if (error) throw new Error(await failedUploadMessage(`Thumbnail upload failed: ${error.message}`, uploads));
        thumbnail_path = path;
        uploads.push({ bucket: 'public-assets', path });
      }
      const row = {
        title: f.title.trim(), description: f.description.trim(), category: f.category, access: f.access,
        course_id: needsCourse(f.access) ? f.course_id : null, duration_seconds: video?.duration ?? f.duration, publish_at: publishDate(),
        expires_at: fromLocalInput(f.expires_at), object_path, bucket, thumbnail_path,
      };
      const write = f.id ? db().from('videos').update(row).eq('id', f.id) : db().from('videos').insert({ ...row, created_by: userId });
      const { error } = await write.select('id').single();
      if (error) throw new Error(await failedUploadMessage(error.message, uploads, error.code));
    },
    onSuccess: () => {
      setMsg({ kind: 'success', text: f.id ? 'Video updated.' : f.publish === 'draft' ? 'Draft saved. Members cannot see it yet.' : 'Video saved. It appears in the library at its publish time.' });
      if (!f.id) { setPage(0); setCategory(''); }
      closeEditor(); refresh();
    },
    onError: (e) => setFormError(friendlyError(e)),
    onSettled: () => { setPercent(null); void qc.invalidateQueries({ queryKey: ['admin-video-storage'] }); },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (durationPending || save.isPending) return;
    setFormError(null);
    const publishAt = publishDate();
    const next = {
      title: f.title.trim().length < 3 ? 'Enter a title (3 to 160 characters).' : null,
      course: needsCourse(f.access) && !f.course_id ? 'Choose the course whose buyers can watch.' : null,
      publish_at: f.publish === 'schedule' && !f.publish_at ? 'Choose when to publish.' : null,
      expires_at: f.expires_at && publishAt && new Date(f.expires_at) <= new Date(publishAt) ? 'The end date must be after publication.' : null,
      video: !f.object_path && !video && f.publish !== 'draft' ? 'Add the video file before publishing, or save as a draft.' : null,
    };
    setErrors(next);
    if (!Object.values(next).some(Boolean) && !fileErrors.video && !fileErrors.thumb) save.mutate();
  }

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db().from('videos').delete().eq('id', id).select('id').single();
      if (error) throw new Error(error.message);
      // The record is gone either way. A file left on R2 is cleared later by the video-storage function.
      if (f.object_path) await removeMedia(f.bucket, f.object_path).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: ['admin-video-storage'] });
      if (f.thumbnail_path) await db().storage.from('public-assets').remove([f.thumbnail_path]);
    },
    onSuccess: () => {
      if (page > 0 && videos.data?.length === 1) setPage(page - 1);
      setMsg({ kind: 'success', text: 'Video deleted.' });
      closeEditor(); refresh();
    },
    onError: (e) => setFormError(friendlyError(e)),
  });

  const edit = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await db().from('videos').select(`${VIDEO_COLUMNS}, bucket`).eq('id', id).single();
      if (error) throw new Error(error.message);
      return data as unknown as Video & { bucket: string };
    },
    onSuccess: (v) => {
      setF({
        id: v.id, title: v.title, description: v.description, category: v.category, access: v.access, course_id: v.course_id ?? '',
        duration: v.duration_seconds, publish: !v.publish_at ? 'draft' : new Date(v.publish_at).getTime() > Date.now() ? 'schedule' : 'now',
        publish_at: toLocalInput(v.publish_at), expires_at: toLocalInput(v.expires_at), object_path: v.object_path, bucket: v.bucket, thumbnail_path: v.thumbnail_path,
      });
      setMsg(null); setEditorOpen(true);
    },
    onError: (e) => setMsg({ kind: 'error', text: friendlyError(e) }),
  });

  const busy = save.isPending || remove.isPending || durationPending;

  return (
    <>
      <PageHeader title="Video Library" actions={<Button size="sm" disabled={edit.isPending} onClick={openNew}><Plus aria-hidden className="size-4" />Add video</Button>}>
        Manage standalone videos, who can watch them, and when they’re available.
      </PageHeader>
      {msg && <Notice kind={msg.kind} className="mb-4">{msg.text}</Notice>}
          <Section title="Videos" actions={<SelectField label="Filter by category" value={category} onChange={(event) => { setCategory(event.target.value as VideoCategory | ''); setPage(0); }}>
            <option value="">All categories</option>
            {VIDEO_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </SelectField>}>
            {videos.isPending ? <LoadingBlock /> : videos.isError ? <ErrorNotice error={videos.error} onRetry={() => videos.refetch()} /> :
             videos.data.length === 0 ? <EmptyState icon={<PlayCircle />} title={category || page ? 'No videos on this page' : 'No videos yet'}>{!category && !page && 'Add a video to save a draft or set a publish date.'}</EmptyState> : (
              <Table caption="Library videos" head={['Video', 'Status', '']}>
                {videos.data.slice(0, size).map((v) => {
                  const st = status(v);
                  return (
                    <tr key={v.id}>
                      <td className="px-3 py-2.5">
                        <span className="block font-semibold wrap-anywhere">{v.title}</span>
                        <span className="mt-1 block text-xs text-muted">{[VIDEO_CATEGORIES.find((c) => c.value === v.category)?.label, VIDEO_ACCESS_LABEL[v.access], v.courses?.title, formatMinutes(v.duration_seconds), v.expires_at && `Until ${formatDate(v.expires_at)}`].filter(Boolean).join(' · ')}</span>
                      </td>
                      <td className="px-1 py-2.5 sm:px-3"><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <Button size="sm" variant="ghost" className="mr-1" aria-label={`Preview ${v.title}`} onClick={() => setPreview(v)}><Play aria-hidden className="size-3.5" />Preview</Button>
                        <Button size="sm" variant="secondary" aria-label={`Edit ${v.title}`} disabled={edit.isPending} loading={edit.isPending && edit.variables === v.id} onClick={() => edit.mutate(v.id)}>Edit</Button>
                      </td>
                    </tr>
                  );
                })}
              </Table>
            )}
            {videos.data && <ListPages page={page} hasNext={videos.data.length > size} total={videos.data.total} size={size} noun="videos" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={setPage} />}
          </Section>

          {preview && <PreviewDialog video={preview} onDismiss={() => setPreview(null)} />}
          {editorOpen && <EditorDialog title={f.id ? 'Edit video' : 'Add a video'} onDismiss={closeEditor} busy={busy}
            dirty={Boolean(video || thumb || (!f.id && JSON.stringify(f) !== JSON.stringify(empty)))}>
            <form onSubmit={submit} className="space-y-4" noValidate>
              <TextField label="Title" value={f.title} maxLength={160} required error={errors.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
              <TextArea label="Description" value={f.description} maxLength={4000} rows={3} onChange={(e) => setF({ ...f, description: e.target.value })}
                hint="Optional. Keep it educational." />
              <div className="grid gap-3 sm:grid-cols-2">
              <SelectField label="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as VideoCategory })}>
                {VIDEO_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </SelectField>
              <SelectField label="Who can watch" value={f.access} onChange={(e) => setF({ ...f, access: e.target.value as VideoAccess })}
                hint={f.access === 'all_members' ? 'Any active account, with or without a membership.' : f.access === 'membership' ? 'Members with an active membership. Locks when it ends.' : f.access === 'course_buyers' ? 'Accounts that bought (or were granted) the course. Membership alone does not count.' : 'Active members, or buyers of the course.'}>
                {(Object.keys(VIDEO_ACCESS_LABEL) as VideoAccess[]).map((a) => <option key={a} value={a}>{VIDEO_ACCESS_LABEL[a]}</option>)}
              </SelectField>
              </div>
              {needsCourse(f.access) && (
                <SelectField label="Course" value={f.course_id} error={errors.course || (courses.isError ? 'Course options could not be loaded.' : null)} disabled={courses.isPending} onChange={(e) => setF({ ...f, course_id: e.target.value })}>
                  <option value="">{courses.isPending ? 'Loading courses…' : 'Choose a course'}</option>
                  {courses.data?.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </SelectField>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <FileUploadCard
                  label="Video file"
                  emptyActionLabel="Upload video"
                  accept="video/mp4,video/webm"
                  file={video?.file ?? null}
                  hasExisting={Boolean(f.object_path)}
                  existingLabel="Current video file"
                  meta={(video?.duration ?? f.duration) > 0 ? formatMinutes(video?.duration ?? f.duration) : null}
                  busy={durationPending}
                  busyLabel="Reading length…"
                  disabled={save.isPending}
                  error={fileErrors.video ?? errors.video}
                  onFile={(file) => void pickVideo(file ?? undefined)}
                  onRemove={() => {
                    setVideo(null);
                    setFileErrors((e) => ({ ...e, video: null }));
                  }}
                  hint={f.object_path && !video ? 'A file is attached. Choose another to replace it.' : videoHint(storage)}
                />
                <ImageUploadCard
                  label="Thumbnail"
                  emptyActionLabel="Upload thumbnail"
                  accept="image/png,image/jpeg,image/webp"
                  previewSrc={thumbPreview ?? thumbUrl(f.thumbnail_path)}
                  file={thumb}
                  disabled={save.isPending}
                  error={fileErrors.thumb}
                  onFile={(file) => pickThumb(file ?? undefined)}
                  onRemove={() => {
                    setThumb(null);
                    setF((prev) => ({ ...prev, thumbnail_path: null }));
                    setFileErrors((e) => ({ ...e, thumb: null }));
                  }}
                  hint="Optional. 16:9 image up to 2 MB."
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <SelectField label="Publish" value={f.publish} onChange={(e) => { setF({ ...f, publish: e.target.value as Form['publish'] }); setErrors((previous) => ({ ...previous, video: null })); }}>
                  <option value="now">{f.id && f.publish_at ? 'Published' : 'Now'}</option>
                  <option value="schedule">On a date</option>
                  <option value="draft">Draft (hidden)</option>
                </SelectField>
                {f.publish === 'schedule' && (
                  <TextField label="Publish at" type="datetime-local" value={f.publish_at} error={errors.publish_at} onChange={(e) => setF({ ...f, publish_at: e.target.value })} />
                )}
                <TextField label="Available until" type="datetime-local" value={f.expires_at} error={errors.expires_at} onChange={(e) => setF({ ...f, expires_at: e.target.value })}
                  hint="Optional. Leave empty to keep it in the library." />
              </div>
              {formError && <Notice kind="error">{formError}</Notice>}
              <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-line bg-surface py-3">
                <Button type="submit" loading={save.isPending} disabled={busy}>{percent !== null ? `Uploading ${percent}%` : f.id ? 'Save changes' : f.publish === 'draft' ? 'Save draft' : 'Save video'}</Button>
                <Button type="button" variant="ghost" disabled={busy} onClick={closeEditor}>Cancel</Button>
                {f.id && <Button type="button" variant="danger" className="ml-auto" disabled={busy} loading={remove.isPending} onClick={async () => {
                  if (f.id && await confirm({
                    title: `Delete “${f.title}”?`,
                    description: 'Members lose access to this video along with their watch progress and bookmarks.',
                    confirmLabel: 'Delete video',
                    tone: 'danger',
                  })) {
                    remove.mutate(f.id, { onSuccess: () => toast.success('Video deleted') });
                  }
                }}>Delete video</Button>}
              </div>
            </form>
          </EditorDialog>}
    </>
  );
}
