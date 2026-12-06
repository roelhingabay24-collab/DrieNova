import { formatDate, formatMinutes, VIDEO_ACCESS_LABEL, VIDEO_CATEGORIES, type Video, type VideoAccess, type VideoCategory } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PlayCircle } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { SelectField, TextArea, TextField } from '@/components/ui/field';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, friendlyError } from '@/lib/supabase';
import { VIDEO_COLUMNS } from '../videos/queries';
import { Section, Table } from './shared';

const MAX_VIDEO = 200 * 1024 * 1024;
const MAX_THUMB = 2 * 1024 * 1024;
const needsCourse = (a: VideoAccess) => a === 'course_buyers' || a === 'membership_or_course';

/** datetime-local works in local time; the database stores UTC. */
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

type Form = {
  id: string | null; title: string; description: string; category: VideoCategory; access: VideoAccess; course_id: string;
  duration: number; publish: 'draft' | 'now' | 'schedule'; publish_at: string; expires_at: string;
  object_path: string | null; thumbnail_path: string | null;
};
const empty: Form = { id: null, title: '', description: '', category: 'tutorial', access: 'membership', course_id: '', duration: 0, publish: 'now', publish_at: '', expires_at: '', object_path: null, thumbnail_path: null };

function status(v: Video) {
  const now = Date.now();
  if (!v.publish_at) return { label: 'Draft', tone: 'neutral' as const };
  if (new Date(v.publish_at).getTime() > now) return { label: `Scheduled ${formatDate(v.publish_at)}`, tone: 'accent' as const };
  if (v.expires_at && new Date(v.expires_at).getTime() <= now) return { label: 'Expired', tone: 'neutral' as const };
  return { label: 'Published', tone: 'long' as const };
}

/** Reads a video file's length in the browser, so admins do not type it. */
function readDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement('video');
    el.preload = 'metadata';
    el.onloadedmetadata = () => { resolve(Math.round(el.duration) || 0); URL.revokeObjectURL(el.src); };
    el.onerror = () => resolve(0);
    el.src = URL.createObjectURL(file);
  });
}

export function AdminVideosPage() {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const [f, setF] = useState<Form>(empty);
  const [video, setVideo] = useState<File | null>(null);
  const [thumb, setThumb] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const videos = useQuery({
    queryKey: ['admin-videos'],
    queryFn: async () => {
      const { data, error } = await db().from('videos').select(VIDEO_COLUMNS).order('created_at', { ascending: false }).limit(300);
      if (error) throw error;
      return data as unknown as Video[];
    },
  });
  const courses = useQuery({
    queryKey: ['admin-course-options'],
    queryFn: async () => {
      const { data, error } = await db().from('courses').select('id, title').order('title');
      if (error) throw error;
      return data as { id: string; title: string }[];
    },
  });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['admin-videos'] }); void qc.invalidateQueries({ queryKey: ['videos'] }); };

  async function pickVideo(file: File | undefined) {
    if (!file) return setVideo(null);
    if (!['video/mp4', 'video/webm'].includes(file.type) || file.size > MAX_VIDEO) {
      return setErrors((e) => ({ ...e, video: 'Use an MP4 or WebM file up to 200 MB. Compress longer videos first; storage is limited.' }));
    }
    setErrors((e) => ({ ...e, video: null }));
    setVideo(file);
    const seconds = await readDuration(file);
    if (seconds) setF((x) => ({ ...x, duration: seconds }));
  }
  function pickThumb(file: File | undefined) {
    if (!file) return setThumb(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > MAX_THUMB) {
      return setErrors((e) => ({ ...e, thumb: 'Use a PNG, JPEG or WebP image up to 2 MB (16:9 works best).' }));
    }
    setErrors((e) => ({ ...e, thumb: null }));
    setThumb(file);
  }

  const save = useMutation({
    mutationFn: async () => {
      let object_path = f.object_path;
      let thumbnail_path = f.thumbnail_path;
      if (video) {
        const path = `videos/${crypto.randomUUID()}.${video.type === 'video/webm' ? 'webm' : 'mp4'}`;
        const { error } = await db().storage.from('library-media').upload(path, video, { contentType: video.type, upsert: false });
        if (error) throw new Error(`Video upload failed: ${error.message}`);
        object_path = path;
      }
      if (thumb) {
        const path = `video-thumbs/${crypto.randomUUID()}.${thumb.type.split('/')[1]}`;
        const { error } = await db().storage.from('public-assets').upload(path, thumb, { contentType: thumb.type, upsert: false });
        if (error) throw new Error(`Thumbnail upload failed: ${error.message}`);
        thumbnail_path = path;
      }
      const publish_at = f.publish === 'draft' ? null : f.publish === 'now' ? (f.id && f.publish_at ? fromLocalInput(f.publish_at) : new Date().toISOString()) : fromLocalInput(f.publish_at);
      const row = {
        title: f.title.trim(), description: f.description.trim(), category: f.category, access: f.access,
        course_id: needsCourse(f.access) ? f.course_id : null, duration_seconds: f.duration, publish_at,
        expires_at: fromLocalInput(f.expires_at), object_path, thumbnail_path,
      };
      const { error } = f.id
        ? await db().from('videos').update(row).eq('id', f.id)
        : await db().from('videos').insert({ ...row, created_by: userId });
      if (error) throw error;
      // Replace files only after the row points at the new ones.
      const stale = [f.id && video && f.object_path, f.id && thumb && f.thumbnail_path].filter(Boolean) as string[];
      const videoStale = stale.filter((p) => p.startsWith('videos/'));
      const thumbStale = stale.filter((p) => p.startsWith('video-thumbs/'));
      if (videoStale.length) await db().storage.from('library-media').remove(videoStale);
      if (thumbStale.length) await db().storage.from('public-assets').remove(thumbStale);
    },
    onSuccess: () => {
      setMsg({ kind: 'success', text: f.id ? 'Video updated.' : f.publish === 'draft' ? 'Draft saved. Members cannot see it yet.' : 'Video saved. It appears in the library at its publish time.' });
      setF(empty); setVideo(null); setThumb(null); formRef.current?.reset(); refresh();
    },
    onError: (e) => setMsg({ kind: 'error', text: friendlyError(e) }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const next = {
      title: f.title.trim().length < 3 ? 'Enter a title (3 to 160 characters).' : null,
      course: needsCourse(f.access) && !f.course_id ? 'Choose the course whose buyers can watch.' : null,
      publish_at: f.publish === 'schedule' && !f.publish_at ? 'Choose when to publish.' : null,
      expires_at: f.expires_at && f.publish !== 'draft' && new Date(f.expires_at) <= new Date(f.publish === 'schedule' ? f.publish_at : Date.now()) ? 'The end date must be after publication.' : null,
      // A rejected file never reaches `video`, so only a missing file needs reporting here.
      video: !f.object_path && !video && f.publish !== 'draft' ? 'Add the video file before publishing, or save as a draft.' : null,
    };
    setErrors(next);
    if (!Object.values(next).some(Boolean)) save.mutate();
  }

  async function remove(v: Video) {
    if (!window.confirm(`Delete “${v.title}”? Members lose it, along with their progress and bookmarks.`)) return;
    const { error } = await db().from('videos').delete().eq('id', v.id);
    if (error) return setMsg({ kind: 'error', text: friendlyError(error) });
    if (v.object_path) await db().storage.from('library-media').remove([v.object_path]);
    if (v.thumbnail_path) await db().storage.from('public-assets').remove([v.thumbnail_path]);
    if (f.id === v.id) setF(empty);
    refresh();
  }

  function edit(v: Video) {
    setF({
      id: v.id, title: v.title, description: v.description, category: v.category, access: v.access, course_id: v.course_id ?? '',
      duration: v.duration_seconds, publish: !v.publish_at ? 'draft' : new Date(v.publish_at).getTime() > Date.now() ? 'schedule' : 'now',
      publish_at: toLocalInput(v.publish_at), expires_at: toLocalInput(v.expires_at), object_path: v.object_path, thumbnail_path: v.thumbnail_path,
    });
    setVideo(null); setThumb(null); setErrors({}); setMsg(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <>
      <PageHeader title="Video Library">
        Membership videos outside the courses: tutorials, strategies, market reviews and more. Each video has its own access rule, publish date and optional end date. Course access is set on the course.
      </PageHeader>
      {msg && <Notice kind={msg.kind} className="mb-4">{msg.text}</Notice>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="order-2 xl:order-1">
          <Section title="Videos">
            {videos.isPending ? <LoadingBlock /> : videos.isError ? <ErrorNotice error={videos.error} onRetry={() => videos.refetch()} /> :
             videos.data.length === 0 ? <EmptyState icon={<PlayCircle className="size-7" />} title="No videos yet">Upload the first one with the form.</EmptyState> : (
              <Table caption="Library videos" head={['Title', 'Category', 'Access', 'Status', '']}>
                {videos.data.map((v) => {
                  const st = status(v);
                  return (
                    <tr key={v.id}>
                      <td className="px-3 py-2.5">
                        <span className="block font-medium">{v.title}</span>
                        <span className="text-xs text-muted">{[formatMinutes(v.duration_seconds), !v.object_path && 'No file yet', v.expires_at && `Until ${formatDate(v.expires_at)}`].filter(Boolean).join(' · ')}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-muted">{VIDEO_CATEGORIES.find((c) => c.value === v.category)?.label}</td>
                      <td className="px-3 py-2.5 text-muted">{VIDEO_ACCESS_LABEL[v.access]}{v.courses && <span className="block text-xs">{v.courses.title}</span>}</td>
                      <td className="whitespace-nowrap px-3 py-2.5"><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <Button size="sm" variant="ghost" onClick={() => edit(v)}>Edit</Button>
                        <Button size="sm" variant="ghost" onClick={() => remove(v)}>Delete</Button>
                      </td>
                    </tr>
                  );
                })}
              </Table>
            )}
          </Section>
        </div>

        <div className="order-1 xl:order-2">
          <Section title={f.id ? 'Edit video' : 'Add a video'}>
            <form ref={formRef} onSubmit={submit} className="space-y-3" noValidate>
              <TextField label="Title" value={f.title} maxLength={160} required error={errors.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
              <TextArea label="Description" value={f.description} maxLength={4000} rows={4} onChange={(e) => setF({ ...f, description: e.target.value })}
                hint="Optional. Education only: no signals, no promised returns." />
              <SelectField label="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as VideoCategory })}>
                {VIDEO_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </SelectField>
              <SelectField label="Who can watch" value={f.access} onChange={(e) => setF({ ...f, access: e.target.value as VideoAccess })}
                hint={f.access === 'all_members' ? 'Any active account, with or without a membership.' : f.access === 'membership' ? 'Members with an active membership. Locks when it ends.' : f.access === 'course_buyers' ? 'Accounts that bought (or were granted) the course. Membership alone does not count.' : 'Active members, or buyers of the course.'}>
                {(Object.keys(VIDEO_ACCESS_LABEL) as VideoAccess[]).map((a) => <option key={a} value={a}>{VIDEO_ACCESS_LABEL[a]}</option>)}
              </SelectField>
              {needsCourse(f.access) && (
                <SelectField label="Course" value={f.course_id} error={errors.course} onChange={(e) => setF({ ...f, course_id: e.target.value })}>
                  <option value="">Choose a course</option>
                  {courses.data?.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </SelectField>
              )}
              <TextField label="Video file" type="file" accept="video/mp4,video/webm" error={errors.video} onChange={(e) => void pickVideo(e.target.files?.[0])}
                hint={f.object_path ? 'A file is attached. Choose another to replace it.' : 'MP4 or WebM, up to 200 MB. The length is read from the file.'} />
              <TextField label="Thumbnail" type="file" accept="image/png,image/jpeg,image/webp" error={errors.thumb} onChange={(e) => pickThumb(e.target.files?.[0])}
                hint="Optional. 16:9 image up to 2 MB." />
              <SelectField label="Publish" value={f.publish} onChange={(e) => setF({ ...f, publish: e.target.value as Form['publish'] })}>
                <option value="now">{f.id && f.publish_at ? 'Published' : 'Now'}</option>
                <option value="schedule">On a date</option>
                <option value="draft">Draft (hidden)</option>
              </SelectField>
              {f.publish === 'schedule' && (
                <TextField label="Publish at" type="datetime-local" value={f.publish_at} error={errors.publish_at} onChange={(e) => setF({ ...f, publish_at: e.target.value })} />
              )}
              <TextField label="Available until" type="datetime-local" value={f.expires_at} error={errors.expires_at} onChange={(e) => setF({ ...f, expires_at: e.target.value })}
                hint="Optional. Leave empty to keep it in the library." />
              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="submit" loading={save.isPending}>{f.id ? 'Save changes' : 'Save video'}</Button>
                {f.id && <Button type="button" variant="ghost" onClick={() => { setF(empty); setErrors({}); }}>Cancel</Button>}
              </div>
            </form>
          </Section>
        </div>
      </div>
    </>
  );
}
