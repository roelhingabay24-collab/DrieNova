import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { CourseCover } from '@/components/chart/CourseCover';
import { Button } from '@/components/ui/button';
import { useConfirm, useToast } from '@/components/ui/feedback';
import { Checkbox } from '@/components/ui/field';
import { EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { readPage } from '@/components/ui/pages';
import { TRAILER_COLUMNS, type Trailer } from '@/features/trailers/queries';
import { TrailerPlayer } from '@/features/trailers/TrailerPlayer';
import { thumbUrl } from '@/features/videos/queries';
import { db, friendlyError } from '@/lib/supabase';
import { readDuration } from './AdminVideos';
import { ADMIN_PAGE_SIZE, ADMIN_PAGE_SIZES, ListPages, Section, Table } from './shared';
import { failedUploadMessage } from './uploadCleanup';
import { uploadSizeError } from './uploadLimits';

const BUCKET = 'trailers';
const MAX_MB = 20;
const MAX_SECONDS = 30;
/** The trailer that ships with the website. */
const BUILT_IN = { video_path: '/media/trailers/home.mp4', poster_path: '/media/trailers/home.webp', duration_seconds: 15 };

interface CourseLine { id: string; slug: string; title: string; thumbnail_path: string | null }

/** A frame near the start of the video, as the still picture with the play button. Null when the browser cannot draw it. */
function captureStill(file: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const finish = (blob: Blob | null) => { window.clearTimeout(timeout); URL.revokeObjectURL(url); resolve(blob); };
    const timeout = window.setTimeout(() => finish(null), 10_000);
    video.muted = true;
    video.preload = 'auto';
    video.onerror = () => finish(null);
    video.onloadeddata = () => { video.currentTime = Math.min(2, video.duration / 2); };
    video.onseeked = () => {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 960 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const context = canvas.getContext('2d');
      if (!context || !canvas.width) { finish(null); return; }
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(finish, 'image/webp', 0.85);
    };
    video.src = url;
  });
}

/** Files this page uploaded. The built-in trailer belongs to the website and is never removed. */
const uploaded = (t: Trailer) => [t.video_path, t.poster_path].filter((p): p is string => Boolean(p?.startsWith('files/')));

function PickVideo({ label, name, variant, busy, disabled, onPick }: { label: string; name: string; variant: 'secondary' | 'ghost'; busy: boolean; disabled: boolean; onPick: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" accept="video/mp4,video/webm" className="sr-only" tabIndex={-1} aria-label={`Video file: ${name}`}
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onPick(file); }} />
      <Button type="button" size="sm" variant={variant} loading={busy} disabled={disabled} aria-label={`${label}: ${name}`} onClick={() => input.current?.click()}>{label}</Button>
    </>
  );
}

export function AdminTrailersPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const trailers = useQuery({
    queryKey: ['admin-trailers'],
    queryFn: async () => {
      const { data, error } = await db().from('trailers').select(TRAILER_COLUMNS).limit(1000);
      if (error) throw error;
      return new Map((data as Trailer[]).map((t) => [t.course_id ?? 'home', t]));
    },
  });
  const courses = useQuery({
    queryKey: ['admin-trailer-courses', page, size],
    queryFn: async () => readPage<CourseLine>(await db().from('courses').select('id,slug,title,thumbnail_path', { count: 'exact' }).order('title').order('id').range(page * size, (page + 1) * size)),
  });
  const done = (message: string) => {
    setError(null);
    toast.success(message);
    void qc.invalidateQueries({ queryKey: ['admin-trailers'] });
    void qc.invalidateQueries({ queryKey: ['trailer'] });
  };
  const failed = (e: Error) => setError(e.message);

  /** Points a place at other files, then clears the ones it had. */
  async function put(courseId: string | null, values: Pick<Trailer, 'video_path' | 'poster_path' | 'duration_seconds'>, fresh: string[]) {
    const old = trailers.data?.get(courseId ?? 'home');
    const { error } = await (old ? db().from('trailers').update(values).eq('id', old.id) : db().from('trailers').insert({ course_id: courseId, ...values })).select('id').single();
    if (error) throw new Error(await failedUploadMessage(friendlyError(error), fresh.map((path) => ({ bucket: BUCKET, path })), error.code));
    if (old && uploaded(old).length) await db().storage.from(BUCKET).remove(uploaded(old));
  }

  const upload = useMutation({
    mutationFn: async ({ courseId, file }: { courseId: string | null; file: File }) => {
      if (!['video/mp4', 'video/webm'].includes(file.type)) throw new Error('Choose an MP4 or WebM video.');
      const tooBig = uploadSizeError(file, MAX_MB);
      if (tooBig) throw new Error(tooBig);
      const seconds = await readDuration(file);
      if (!seconds) throw new Error('This video could not be read. Export it as MP4 (H.264) and try again.');
      if (seconds > MAX_SECONDS) throw new Error(`A trailer can be up to ${MAX_SECONDS} seconds. This one is ${Math.ceil(seconds)}.`);
      const still = await captureStill(file);
      const id = crypto.randomUUID();
      const files: [string, Blob][] = [[`files/${id}.${file.type === 'video/webm' ? 'webm' : 'mp4'}`, file], ...(still ? [[`files/${id}.${still.type === 'image/webp' ? 'webp' : 'png'}`, still] as [string, Blob]] : [])];
      const fresh: string[] = [];
      for (const [path, blob] of files) {
        const { error } = await db().storage.from(BUCKET).upload(path, blob, { contentType: blob.type, upsert: false, cacheControl: '31536000' });
        if (error) throw new Error(await failedUploadMessage(`The upload failed: ${error.message}`, fresh.map((p) => ({ bucket: BUCKET, path: p }))));
        fresh.push(path);
      }
      await put(courseId, { video_path: fresh[0]!, poster_path: fresh[1] ?? null, duration_seconds: Math.max(1, Math.round(seconds)) }, fresh);
    },
    onSuccess: () => done('Trailer saved'),
    onError: failed,
  });
  const builtIn = useMutation({ mutationFn: () => put(null, BUILT_IN, []), onSuccess: () => done('The DrieNova trailer is back'), onError: failed });
  const toggle = useMutation({
    mutationFn: async (t: Trailer) => {
      const { error } = await db().from('trailers').update({ enabled: !t.enabled }).eq('id', t.id).select('id').single();
      if (error) throw new Error(friendlyError(error));
      return !t.enabled;
    },
    onSuccess: (on) => done(on ? 'Shown on Home' : 'Hidden from Home'),
    onError: failed,
  });
  const remove = useMutation({
    mutationFn: async ({ trailer, name }: { trailer: Trailer; name: string }) => {
      if (!await confirm({ title: 'Remove this trailer?', description: `People will no longer see the trailer for ${name}.`, confirmLabel: 'Remove', cancelLabel: 'Keep it', tone: 'danger' })) return false;
      const { error } = await db().from('trailers').delete().eq('id', trailer.id).select('id').single();
      if (error) throw new Error(friendlyError(error));
      if (uploaded(trailer).length) await db().storage.from(BUCKET).remove(uploaded(trailer));
      return true;
    },
    onSuccess: (removed) => { if (removed) done('Trailer removed'); },
    onError: failed,
  });
  const busy = upload.isPending || builtIn.isPending || toggle.isPending || remove.isPending;
  const uploading = (courseId: string | null) => upload.isPending && upload.variables.courseId === courseId;
  const home = trailers.data?.get('home');

  return (
    <>
      <PageHeader eyebrow="Content" title="Trailers">MP4 or WebM, up to {MAX_SECONDS} seconds and {MAX_MB} MB. A trailer only plays when someone taps it. Anyone can open a trailer, so do not use a paid lesson.</PageHeader>
      {error && <Notice kind="error" className="mb-4">{error}</Notice>}
      {trailers.isPending ? <LoadingBlock /> : trailers.isError ? <ErrorNotice error={trailers.error} onRetry={() => void trailers.refetch()} /> : (
        <div className="space-y-6">
          <Section title="Home trailer">
            <p className="-mt-2 mb-4 text-sm text-muted">Only people without a membership see it, on their Home.</p>
            <div className="grid items-center gap-5 sm:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
              {home ? <TrailerPlayer key={home.video_path} trailer={home} name="Home" still={<CourseCover slug="drienova" />} /> : <div className="grid aspect-video place-items-center rounded-2xl border border-dashed border-line text-sm text-muted">No trailer yet</div>}
              <div className="space-y-4">
                {home && <p className="text-sm text-muted">{home.video_path === BUILT_IN.video_path ? 'DrieNova trailer' : 'Your video'}, {home.duration_seconds} seconds</p>}
                {home && <Checkbox label="Show on Home" checked={home.enabled} disabled={busy} onChange={() => toggle.mutate(home)} />}
                <div className="flex flex-wrap gap-2">
                  <PickVideo label={home ? 'Replace video' : 'Add trailer'} name="Home" variant="secondary" busy={uploading(null)} disabled={busy} onPick={(file) => upload.mutate({ courseId: null, file })} />
                  {home?.video_path !== BUILT_IN.video_path && <Button size="sm" variant="ghost" disabled={busy} loading={builtIn.isPending} onClick={() => builtIn.mutate()}>Use the DrieNova trailer</Button>}
                  {home && <Button size="sm" variant="danger" disabled={busy} aria-label="Remove: Home" onClick={() => remove.mutate({ trailer: home, name: 'Home' })}>Remove</Button>}
                </div>
              </div>
            </div>
          </Section>
          <Section title="Course trailers">
            <p className="-mt-2 mb-4 text-sm text-muted">Shown on the course page to people who cannot open the course yet.</p>
            {courses.isPending ? <LoadingBlock /> : courses.isError ? <ErrorNotice error={courses.error} onRetry={() => void courses.refetch()} /> : courses.data.length === 0 ? <EmptyState title={page ? 'No courses on this page' : 'No courses yet'} /> : (
              <Table caption="Course trailers" head={['Course', 'Trailer', '']}>
                {courses.data.slice(0, size).map((c) => {
                  const t = trailers.data.get(c.id);
                  return (
                    <tr key={c.id}>
                      <td className="px-3 py-2.5"><span className="flex items-center gap-3"><span className="block aspect-video w-20 shrink-0 overflow-hidden rounded border border-line"><CourseCover slug={c.slug} src={thumbUrl(c.thumbnail_path)} /></span><span className="font-medium wrap-anywhere">{c.title}</span></span></td>
                      <td className={`px-3 py-2.5 ${t ? 'text-long' : 'text-muted'}`}>{t ? `Added, ${t.duration_seconds} seconds` : 'None yet'}</td>
                      <td className="px-3 py-2.5 text-right"><span className="inline-flex flex-wrap justify-end gap-1">
                        <PickVideo label={t ? 'Replace' : 'Add trailer'} name={c.title} variant="ghost" busy={uploading(c.id)} disabled={busy} onPick={(file) => upload.mutate({ courseId: c.id, file })} />
                        {t && <Button size="sm" variant="ghost" className="text-short" disabled={busy} aria-label={`Remove: ${c.title}`} onClick={() => remove.mutate({ trailer: t, name: c.title })}>Remove</Button>}
                      </span></td>
                    </tr>
                  );
                })}
              </Table>
            )}
            {courses.data && <ListPages page={page} hasNext={courses.data.length > size} total={courses.data.total} size={size} noun="courses" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={setPage} />}
          </Section>
        </div>
      )}
    </>
  );
}
