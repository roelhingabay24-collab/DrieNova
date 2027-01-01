import { formatMinutes, type Lesson } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { VideoPlayer } from '@/features/learning/VideoPlayer';
import { Button } from '@/components/ui/button';
import { Checkbox, SelectField, TextField } from '@/components/ui/field';
import { FileUploadCard } from '@/components/ui/image-upload';
import { ErrorNotice, LoadingBlock, Notice } from '@/components/ui/misc';
import { openSignedMedia } from '@/features/trades/queries';
import { db, friendlyError } from '@/lib/supabase';
import { readDuration } from './AdminVideos';
import { courseError, titleFromFile } from './courseOutline';
import { readPage } from '@/components/ui/pages';
import { ADMIN_PAGE_SIZE, ADMIN_PAGE_SIZES, EditorDialog, ListPages } from './shared';
import { failedUploadMessage } from './uploadCleanup';
import { uploadSizeError } from './uploadLimits';
import { uploadVideo, useVideoStorage, videoHint } from './videoStorage';

export interface LibraryVideo { id: string; title: string; duration_seconds: number }

/** Where a new video goes. No chapter means the introduction. */
export interface VideoTarget { chapterId: string | null; heading: string }

/** Choose one Video Library file. Drafts are listed too: the course decides who can watch a lesson. */
function LibraryPicker({ value, onPick }: { value: LibraryVideo | null; onPick: (video: LibraryVideo) => void }) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(text.trim()); setPage(0); }, 300);
    return () => window.clearTimeout(timer);
  }, [text]);
  const videos = useQuery({
    queryKey: ['admin-library-picker', search, page, size],
    queryFn: async () => {
      let query = db().from('videos').select('id, title, duration_seconds', { count: 'exact' }).not('object_path', 'is', null)
        .order('created_at', { ascending: false }).order('id').range(page * size, (page + 1) * size);
      if (search) query = query.ilike('title', `%${search.replace(/[\\%_]/g, '\\$&')}%`);
      return readPage<LibraryVideo>(await query);
    },
  });
  return (
    <div className="space-y-3">
      <TextField label="Find a video" type="search" value={text} maxLength={160} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
      {videos.isPending ? <LoadingBlock label="Loading videos" /> : videos.isError ? <ErrorNotice error={videos.error} onRetry={() => void videos.refetch()} /> :
       videos.data.length === 0 ? <p className="text-sm text-muted">{search ? 'No video has that title.' : 'The Video Library has no uploaded videos yet.'}</p> : (
        <fieldset>
          <legend className="sr-only">Video</legend>
          <div className="max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line">
            {videos.data.slice(0, size).map((v) => (
              <label key={v.id} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-surface-2 has-checked:bg-surface-2">
                <input type="radio" name="library-video" className="size-4 shrink-0 cursor-pointer accent-[var(--accent)]" checked={value?.id === v.id} onChange={() => onPick(v)} />
                <span className="min-w-0 flex-1 wrap-anywhere">{v.title}</span>
                {v.duration_seconds > 0 && <span className="shrink-0 text-xs text-muted tabular">{formatMinutes(v.duration_seconds)}</span>}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {videos.data && <ListPages page={page} hasNext={videos.data.length > size} total={videos.data.total} size={size} noun="videos" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={setPage} />}
    </div>
  );
}

/** Adds a lesson with its video in one step: a new upload, or a video already in the library. */
export function AddVideoDialog({ courseId, target, onDismiss, onSaved }: { courseId: string; target: VideoTarget; onDismiss: () => void; onSaved: () => void }) {
  const intro = target.chapterId === null;
  const qc = useQueryClient();
  const storage = useVideoStorage();
  const [percent, setPercent] = useState<number | null>(null);
  const [source, setSource] = useState<'upload' | 'library'>('upload');
  const [file, setFile] = useState<{ file: File; duration: number } | null>(null);
  const [reading, setReading] = useState(false);
  const [picked, setPicked] = useState<LibraryVideo | null>(null);
  const [title, setTitle] = useState('');
  const [suggested, setSuggested] = useState('');
  const [preview, setPreview] = useState(intro);
  const [status, setStatus] = useState<Lesson['status']>('published');
  const [errors, setErrors] = useState<{ video?: string | null; title?: string | null }>({});

  // The file or library name fills the title only until the admin writes their own.
  function suggest(next: string) {
    setTitle((current) => (!current || current === suggested ? next : current));
    setSuggested(next);
    setErrors((e) => ({ ...e, title: null }));
  }
  async function pickFile(next: File) {
    const problem = ['video/mp4', 'video/webm'].includes(next.type) ? uploadSizeError(next, storage.maxMb) : 'Use an MP4 or WebM file.';
    setErrors((e) => ({ ...e, video: problem }));
    if (problem) return setFile(null);
    setReading(true);
    setFile({ file: next, duration: await readDuration(next) });
    setReading(false);
    suggest(titleFromFile(next.name));
  }

  const save = useMutation({
    mutationFn: async () => {
      const lessonId = crypto.randomUUID();
      const upload = source === 'upload' ? file! : null;
      const path = upload && `courses/${courseId}/${lessonId}/${crypto.randomUUID()}.${upload.file.type === 'video/webm' ? 'webm' : 'mp4'}`;
      const bucket = upload && path ? await uploadVideo(storage, 'course-media', path, upload.file, setPercent) : null;
      const { error } = await db().rpc('admin_add_course_video', {
        p_course_id: courseId, p_chapter_id: target.chapterId, p_lesson_id: lessonId, p_title: title.trim(), p_status: status, p_preview: preview,
        p_duration_seconds: upload ? upload.duration : picked!.duration_seconds,
        ...(upload ? { p_object_path: path, p_media_type: upload.file.type, p_size_bytes: upload.file.size, ...(bucket === 'r2' ? { p_bucket: bucket } : {}) } : { p_video_id: picked!.id }),
      });
      if (error) {
        const known = courseError(error);
        // A code of our own means the database refused it, so the new file is certainly unused.
        throw new Error(await failedUploadMessage(known ?? friendlyError(error), path && bucket ? [{ bucket, path }] : [], known ? '23514' : error.code));
      }
    },
    onSuccess: () => { onSaved(); onDismiss(); },
    onSettled: () => { setPercent(null); void qc.invalidateQueries({ queryKey: ['admin-video-storage'] }); },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (reading || save.isPending) return;
    const next = {
      video: (source === 'upload' ? file : picked) ? null : errors.video || (source === 'upload' ? 'Choose the video file.' : 'Choose a video from the list.'),
      title: title.trim() ? null : 'Write a title.',
    };
    setErrors(next);
    if (!next.video && !next.title) save.mutate();
  }

  return (
    <EditorDialog title={intro ? 'Add introduction video' : 'Add video'} onDismiss={onDismiss} busy={save.isPending} dirty={Boolean(file || picked || title)}
      description={intro ? 'Say what the course is about. It is always the first video people see.' : `It goes at the end of “${target.heading}”. You can move it after.`}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <fieldset disabled={save.isPending}>
          <legend className="mb-1.5 text-sm font-medium">Video</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {([['upload', 'Upload a new video'], ['library', 'Use one from the Video Library']] as const).map(([value, label]) => (
              <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-line px-3 text-sm hover:bg-surface-2 has-checked:border-accent">
                <input type="radio" name="video-source" className="size-4 cursor-pointer accent-[var(--accent)]" checked={source === value}
                  onChange={() => { setSource(value); setErrors({}); }} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        {source === 'upload' ? (
          <FileUploadCard label="Video file" emptyActionLabel="Choose video" accept="video/mp4,video/webm" file={file?.file ?? null}
            meta={file && file.duration > 0 ? formatMinutes(file.duration) : null} busy={reading} busyLabel="Reading length…" disabled={save.isPending} error={errors.video}
            onFile={(next) => { if (next) void pickFile(next); }} onRemove={() => { setFile(null); setErrors({}); }} hint={videoHint(storage)} />
        ) : (
          <>
            <LibraryPicker value={picked} onPick={(v) => { setPicked(v); setErrors({}); suggest(v.title.slice(0, 120)); }} />
            {errors.video && <Notice kind="error">{errors.video}</Notice>}
            <p className="text-sm text-muted">The video stays in the library. People with this course can watch it here, even if they cannot open it there.</p>
          </>
        )}
        <TextField label="Title" value={title} maxLength={120} required error={errors.title} onChange={(e) => { setTitle(e.target.value); setErrors((prev) => ({ ...prev, title: null })); }} />
        <SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value as Lesson['status'])}>
          <option value="published">Published</option><option value="draft">Draft (hidden)</option>
        </SelectField>
        <Checkbox label="Free preview" hint="Anyone can watch, signed in or not." checked={preview} onChange={(e) => setPreview(e.target.checked)} />
        {save.isError && <Notice kind="error">{(save.error as Error).message}</Notice>}
        <Button type="submit" loading={save.isPending} disabled={reading}>{save.isPending && source === 'upload' ? (percent === null ? 'Uploading…' : `Uploading ${percent}%`) : 'Add video'}</Button>
      </form>
    </EditorDialog>
  );
}

/** Points an existing lesson at a library video in place of its own file. */
export function UseLibraryDialog({ onDismiss, onUse }: { onDismiss: () => void; onUse: (video: LibraryVideo) => Promise<string | null> }) {
  const [picked, setPicked] = useState<LibraryVideo | null>(null);
  const use = useMutation({
    mutationFn: async () => { const problem = await onUse(picked!); if (problem) throw new Error(problem); },
    onSuccess: onDismiss,
  });
  return (
    <EditorDialog title="Use a library video" description="It replaces the lesson’s current file." onDismiss={onDismiss} busy={use.isPending}>
      <LibraryPicker value={picked} onPick={setPicked} />
      {use.isError && <Notice kind="error" className="mt-4">{(use.error as Error).message}</Notice>}
      <Button className="mt-4" disabled={!picked} loading={use.isPending} onClick={() => use.mutate()}>Use this video</Button>
    </EditorDialog>
  );
}

/** Staff stay in /admin (ADR 0009), so this is where they check a lesson's file. */
export function LessonMediaDialog({ lesson, onDismiss }: { lesson: Pick<Lesson, 'id' | 'title'>; onDismiss: () => void }) {
  const player = useRef<HTMLVideoElement>(null);
  const media = useQuery({ queryKey: ['admin-lesson-media', lesson.id], queryFn: () => openSignedMedia('lesson', lesson.id), retry: false, gcTime: 0 });
  return (
    <EditorDialog title={lesson.title} onDismiss={onDismiss} wide>
      {media.isPending ? <div className="aspect-video motion-safe:animate-pulse rounded-lg bg-surface-2" /> :
       media.isError ? <Notice kind="error" title="The file could not be loaded">{friendlyError(media.error)}</Notice> :
       media.data.mediaType === 'application/pdf' ? <a href={media.data.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">Open the PDF</a> : (
        <VideoPlayer videoRef={player} src={media.data.url} title={lesson.title} autoPlay onError={() => void media.refetch()} />
      )}
    </EditorDialog>
  );
}
