import {
  formatDateTime, formatMinor, parsePesoToMinor, parsePrice, tradeWindow, validateBody, validateInstrument, validateSlug,
  type Chapter, type Course, type Lesson, type TradePost, type TradeUpdate,
} from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Library, Pin, Play, PlayCircle, Plus, Upload } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { useConfirm, useToast } from '@/components/ui/feedback';
import { Checkbox, SelectField, TextArea, TextField } from '@/components/ui/field';
import { ImageUploadCard } from '@/components/ui/image-upload';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db, friendlyError } from '@/lib/supabase';
import { formatDuration } from '@/features/catalog/queries';
import { readDuration } from './AdminVideos';
import { ChapterHeader, MoveButtons } from './ChapterHeader';
import { courseError, moveChapter, moveLesson, placeLesson, type Outline } from './courseOutline';
import { AddVideoDialog, LessonMediaDialog, UseLibraryDialog, type LibraryVideo, type VideoTarget } from './CourseVideos';
import { LessonPracticeEditor } from './LessonPracticeEditor';
import { failedUploadMessage } from './uploadCleanup';
import { uploadSizeError } from './uploadLimits';
import { removeMedia, uploadVideo, useVideoStorage } from './videoStorage';
import { thumbUrl } from '@/features/videos/queries';
import { Direction, TradeTicket } from '@/features/trades/TradeTicket';
import { readPage } from '@/components/ui/pages';
import { ADMIN_PAGE_SIZE, ADMIN_PAGE_SIZES, EditorDialog, ListPages, Section, Table } from './shared';

// ------------------------------------------------------------------ courses

export function AdminCoursesPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const [creating, setCreating] = useState(false);
  const courses = useQuery({
    queryKey: ['admin-courses', page, size],
    queryFn: async () => {
      return readPage<Pick<Course, 'id' | 'title' | 'slug' | 'price_minor' | 'status'>>(await db().from('courses').select('id,title,slug,price_minor,status', { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(page * size, (page + 1) * size));
    },
  });
  const [form, setForm] = useState({ title: '', slug: '', price: '' });
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: async () => {
      const price = parsePesoToMinor(form.price);
      const slugError = validateSlug(form.slug);
      if (form.title.trim().length < 3) throw new Error('Title needs at least 3 characters.');
      if (slugError) throw new Error(slugError);
      if (price === null) throw new Error('Enter a price in pesos, e.g. 1,499.');
      const { data, error: e } = await db().from('courses').insert({ title: form.title.trim(), slug: form.slug, price_minor: price }).select('id').single();
      if (e) throw new Error(friendlyError(e));
      return data.id as string;
    },
    onSuccess: (id) => navigate(`/admin/courses/${id}`),
    onError: (e) => setError((e as Error).message),
  });

  return (
    <>
      <PageHeader eyebrow="Content" title="Courses" actions={<Button size="sm" onClick={() => { setForm({ title: '', slug: '', price: '' }); setError(null); setCreating(true); }}><Plus aria-hidden className="size-4" />New course</Button>} />
        <Section title="All courses">
          {courses.isPending ? <LoadingBlock /> : courses.isError ? <ErrorNotice error={courses.error} /> : courses.data.length === 0 ? (
            <EmptyState title={page ? 'No courses on this page' : 'No courses yet'} />
          ) : (
            <Table caption="Courses" head={['Title', 'Price', 'Status', '']}>
              {courses.data.slice(0, size).map((c) => (
                <tr key={c.id}>
                  <td className="px-3 py-2.5"><span className="font-medium">{c.title}</span><span className="block font-mono text-xs text-muted">/{c.slug}</span></td>
                  <td className="px-3 py-2.5 tabular">{formatMinor(c.price_minor)}</td>
                  <td className="px-3 py-2.5"><Badge className="capitalize" tone={c.status === 'published' ? 'long' : 'neutral'}>{c.status}</Badge></td>
                  <td className="px-3 py-2.5 text-right"><ButtonLink to={`/admin/courses/${c.id}`} size="sm" variant="secondary">Edit</ButtonLink></td>
                </tr>
              ))}
            </Table>
          )}
          {courses.data && <ListPages page={page} hasNext={courses.data.length > size} total={courses.data.total} size={size} noun="courses" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={setPage} />}
        </Section>
        {creating && <EditorDialog title="New course" onDismiss={() => setCreating(false)} busy={create.isPending}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setError(null); create.mutate(); }}>
            <TextField label="Title" value={form.title} required onChange={(e) => {
              const title = e.target.value;
              setForm((f) => ({ ...f, title, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) }));
            }} />
            <TextField label="URL slug" value={form.slug} required onChange={(e) => setForm({ ...form, slug: e.target.value })} />
            <TextField label="Price (PHP)" value={form.price} inputMode="decimal" required onChange={(e) => setForm({ ...form, price: e.target.value })} hint="Saved as a draft. Existing orders keep their price." />
            {error && <Notice kind="error">{error}</Notice>}
            <Button type="submit" loading={create.isPending}><Plus aria-hidden className="size-4" /> Create draft</Button>
          </form>
        </EditorDialog>}
    </>
  );
}

type LessonAsset = { bucket: string; object_path: string | null; videos: { title: string } | null };
type FullCourse = Course & { chapters: (Chapter & { is_intro: boolean; lessons: (Lesson & { lesson_assets: LessonAsset | null })[] })[] };
type EditorLesson = FullCourse['chapters'][number]['lessons'][number];
const nextPosition = (items: { sort_order: number }[]) => Math.max(0, ...items.map((i) => i.sort_order)) + 1;

/** One signed preview at a time, including private lessons. No media is fetched for the grid. */
function CourseSequence({ chapters, outline, onMove, saving }: {
  chapters: FullCourse['chapters']; outline: Outline; onMove: (next: Outline | null) => void; saving: boolean;
}) {
  const [watching, setWatching] = useState<string | null>(null);
  const entries = chapters.flatMap((chapter) => chapter.lessons.map((lesson) => ({ chapter, lesson })));
  const current = entries.find(({ lesson }) => lesson.id === watching)?.lesson;
  if (!entries.length) return null;
  const numbers = new Map(entries.map(({ lesson }, i) => [lesson.id, i + 1]));
  const positions = chapters.filter((ch) => !ch.is_intro && ch.lessons.length).map((ch) => (
    <optgroup key={ch.id} label={ch.title}>
      {ch.lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{numbers.get(lesson.id)}</option>)}
    </optgroup>
  ));
  return (
    <Section title="Course sequence" actions={<span role="status" className="text-sm text-muted">{saving ? 'Saving order…' : `${entries.length} ${entries.length === 1 ? 'lesson' : 'lessons'}`}</span>}>
      <p className="mb-4 text-sm text-muted">Select a lesson to preview it. Choose a position under a chapter to move the lesson. The order saves automatically.</p>
      <ol aria-label="Course sequence" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {entries.map(({ chapter, lesson }, i) => (
          <li key={lesson.id} className="flex min-w-0 flex-col rounded-xl border border-line">
            <button type="button" disabled={!lesson.lesson_assets} onClick={() => setWatching(lesson.id)}
              className="group flex flex-1 cursor-pointer flex-col gap-2 rounded-t-xl p-3 text-left enabled:hover:bg-surface-2 disabled:cursor-default">
              {lesson.lesson_assets && <span className="sr-only">Preview </span>}
              <span className="flex w-full items-center justify-between gap-1">
                <span className="grid size-8 place-items-center rounded-lg bg-accent text-sm font-semibold text-accent-ink tabular-nums">{i + 1}</span>
                {lesson.lesson_assets ? <span className="flex items-center gap-1.5 text-xs text-accent-text tabular-nums">
                  {formatDuration(lesson.duration_seconds)}<PlayCircle aria-hidden className="size-5" />
                </span> : <Badge tone="warn">No media</Badge>}
              </span>
              <span className="text-sm font-semibold wrap-anywhere group-hover:text-accent-text">{lesson.title}</span>
              <span className="mt-auto text-xs text-muted wrap-anywhere">{chapter.title}{lesson.status !== 'published' && ` · ${lesson.status}`}</span>
            </button>
            <div className="flex min-h-11 items-center border-t border-line px-3 text-xs text-muted">
              {chapter.is_intro ? <span className="flex items-center gap-1.5"><Pin aria-hidden className="size-3.5" />Pinned first</span> : (
                <label className="flex w-full items-center gap-2">Position
                  <select aria-label={`Position of ${lesson.title}`} value={lesson.id} disabled={saving}
                    className="h-11 min-w-0 flex-1 cursor-pointer truncate bg-surface text-sm font-medium text-ink disabled:opacity-60"
                    onChange={(event) => onMove(placeLesson(outline, lesson.id, event.target.value))}>
                    {positions}
                  </select>
                </label>
              )}
            </div>
          </li>
        ))}
      </ol>
      {current && <LessonMediaDialog lesson={current} onDismiss={() => setWatching(null)} />}
    </Section>
  );
}

function LessonEditor({ lesson, courseId, onSaved, onDelete, deleting }: { lesson: EditorLesson; courseId: string; onSaved: () => void; onDelete: () => void; deleting: boolean }) {
  const [form, setForm] = useState({ title: lesson.title, summary: lesson.summary, is_preview: lesson.is_preview, duration: String(lesson.duration_seconds ?? ''), status: lesson.status });
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [editingPractice, setEditingPractice] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [watching, setWatching] = useState(false);
  const asset = lesson.lesson_assets;
  const storage = useVideoStorage();
  const qc = useQueryClient();
  const [percent, setPercent] = useState<number | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    const { error } = await db().from('lessons').update({
      title: form.title.trim(), summary: form.summary.trim(), is_preview: form.is_preview, status: form.status,
      duration_seconds: form.duration ? Number(form.duration) : null,
    }).eq('id', lesson.id);
    setMsg(error ? { kind: 'error', text: friendlyError(error) } : { kind: 'success', text: 'Lesson saved.' });
    if (!error) onSaved();
  }

  /** After the lesson points at another file: save its length, and clear the file it no longer uses. */
  async function afterReplace(seconds: number) {
    if (seconds > 0) {
      setForm((f) => ({ ...f, duration: String(seconds) }));
      await db().from('lessons').update({ duration_seconds: seconds }).eq('id', lesson.id);
    }
    if (asset?.object_path) await removeMedia(asset.bucket, asset.object_path).catch(() => undefined);
    void qc.invalidateQueries({ queryKey: ['admin-video-storage'] });
    onSaved();
  }

  async function useLibrary(video: LibraryVideo): Promise<string | null> {
    const { error } = await db().from('lesson_assets').upsert(
      { lesson_id: lesson.id, bucket: 'course-media', object_path: null, video_id: video.id, media_type: 'video/mp4', size_bytes: null },
      { onConflict: 'lesson_id' });
    if (error) return friendlyError(error);
    await afterReplace(video.duration_seconds);
    setMsg({ kind: 'success', text: 'The lesson now uses the library video.' });
    return null;
  }

  async function upload(file: File) {
    if (!['video/mp4', 'video/webm', 'application/pdf'].includes(file.type)) return setMsg({ kind: 'error', text: 'Upload an MP4, WebM or PDF file.' });
    const pdf = file.type === 'application/pdf';
    const tooBig = uploadSizeError(file, pdf ? undefined : storage.maxMb);
    if (tooBig) return setMsg({ kind: 'error', text: tooBig });
    setUploading(true);
    const path = `courses/${courseId}/${lesson.id}/${crypto.randomUUID()}${file.type === 'application/pdf' ? '.pdf' : file.type === 'video/webm' ? '.webm' : '.mp4'}`;
    try {
      // PDF files stay in Supabase; R2 is for videos.
      const bucket = await uploadVideo(pdf ? { ...storage, onR2: false } : storage, 'course-media', path, file, setPercent);
      const { error: assetError } = await db().from('lesson_assets').upsert(
        { lesson_id: lesson.id, bucket, object_path: path, video_id: null, media_type: file.type, size_bytes: file.size },
        { onConflict: 'lesson_id' });
      setMsg(assetError
        ? { kind: 'error', text: await failedUploadMessage(friendlyError(assetError), [{ bucket, path }], assetError.code) }
        : { kind: 'success', text: 'Media uploaded.' });
      if (!assetError) await afterReplace(pdf ? 0 : await readDuration(file));
    } catch (e) {
      setMsg({ kind: 'error', text: friendlyError(e) });
    }
    setUploading(false);
    setPercent(null);
  }

  return (
    <details className="group rounded-xl border border-line">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-surface-2">
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none" />
        <span className="min-w-0 flex-1 wrap-anywhere">{lesson.title}</span>
        <span className="flex flex-wrap justify-end gap-1.5">
          {lesson.is_preview && <Badge tone="accent">Preview</Badge>}
          <Badge tone={lesson.status === 'published' ? 'long' : 'neutral'}>{lesson.status}</Badge>
          {!asset && <Badge tone="warn">No media</Badge>}
        </span>
      </summary>
      <form onSubmit={save} className="grid grid-cols-1 gap-3 border-t border-line p-4 sm:grid-cols-2">
        <TextField label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
        <TextField label="Length (s)" type="number" min={0} value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} />
        <TextArea label="Summary" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} className="sm:col-span-2" rows={2} />
        <SelectField label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Lesson['status'] })}>
          <option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option>
        </SelectField>
        <div className="flex items-end pb-2"><Checkbox label="Free preview" hint="Anyone can watch, signed in or not." checked={form.is_preview} onChange={(e) => setForm({ ...form, is_preview: e.target.checked })} /></div>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
          <Button type="submit" size="sm">Save lesson</Button>
          <Button size="sm" variant="secondary" onClick={() => setEditingPractice(true)}>Knowledge check</Button>
          <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm hover:bg-surface-2">
            <Upload aria-hidden className="size-4" /> {uploading ? (percent === null ? 'Uploading…' : `Uploading ${percent}%`) : asset ? 'Replace media' : 'Upload media'}
            <input type="file" accept="video/mp4,video/webm,application/pdf" className="sr-only" disabled={uploading}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
          </label>
          <Button size="sm" variant="secondary" disabled={uploading} onClick={() => setChoosing(true)}><Library aria-hidden className="size-4" /> Use library video</Button>
          {asset && <Button size="sm" variant="ghost" onClick={() => setWatching(true)}><Play aria-hidden className="size-3.5" /> Watch</Button>}
          {asset && <span className="min-w-0 truncate text-xs text-muted">{asset.videos ? `Library: ${asset.videos.title}` : <span className="font-mono">{asset.object_path}</span>}</span>}
          <Button size="sm" variant="danger" className="ml-auto" disabled={uploading || deleting} onClick={onDelete}>Delete lesson</Button>
        </div>
        {msg && <Notice kind={msg.kind} className="sm:col-span-2">{msg.text}</Notice>}
      </form>
      {editingPractice && <LessonPracticeEditor lessonId={lesson.id} onDismiss={() => setEditingPractice(false)} />}
      {choosing && <UseLibraryDialog onDismiss={() => setChoosing(false)} onUse={useLibrary} />}
      {watching && <LessonMediaDialog lesson={lesson} onDismiss={() => setWatching(false)} />}
    </details>
  );
}

export function AdminCourseEditorPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const key = ['admin-course', id];
  const course = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await db().from('courses')
        .select('*, chapters(*, lessons(*, lesson_assets(bucket, object_path, videos(title))))').eq('id', id!).single();
      if (error) throw error;
      const c = data as unknown as FullCourse;
      c.chapters.sort((a, b) => a.sort_order - b.sort_order);
      c.chapters.forEach((ch) => ch.lessons.sort((a, b) => a.sort_order - b.sort_order));
      return c;
    },
  });
  const [form, setForm] = useState({ title: '', summary: '', description: '', price: '', status: 'draft' as Course['status'] });
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  // Cover image: a new file to upload, or `removeCover` to clear the saved one on the next save.
  const [cover, setCover] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!cover) { setCoverPreview(null); return; }
    const url = URL.createObjectURL(cover);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [cover]);
  const [newChapter, setNewChapter] = useState('');
  const toast = useToast();
  const [adding, setAdding] = useState<VideoTarget | null>(null);
  const confirm = useConfirm();
  const structure = useRef<HTMLDivElement>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const remove = useMutation({
    mutationFn: async ({ table, id: rowId, lessons }: { table: 'chapters' | 'lessons'; id: string; lessons: EditorLesson[] }) => {
      const { data, error } = await db().from(table).delete().eq('id', rowId).select('id');
      if (error) throw error;
      if (!data.length) throw new Error('Nothing was deleted. It may already be gone, or your sign-in needs its two-step code again.');
      // The rows are gone either way, so a file that cannot be cleared does not count as a failure.
      // Library videos have no object_path here: they stay in the Video Library.
      await Promise.allSettled(lessons.flatMap(({ lesson_assets: a }) => (a?.object_path ? [removeMedia(a.bucket, a.object_path)] : [])));
    },
    onSuccess: (_, { table }) => {
      toast.success(table === 'chapters' ? 'Chapter deleted' : 'Lesson deleted');
      void qc.invalidateQueries({ queryKey: ['admin-video-storage'] });
      // The button that was pressed is gone, so keyboard focus moves to the list.
      structure.current?.focus();
    },
    onError: (e) => toast.error(friendlyError(e)),
    onSettled: () => refresh(),
  });
  const reorder = useMutation({
    mutationFn: async (outline: Outline) => {
      const { error } = await db().rpc('admin_order_course', { p_course_id: id, p_outline: outline });
      if (error) throw error;
    },
    onSuccess: () => toast.success('Order saved'),
    onError: (e) => toast.error(courseError(e) ?? friendlyError(e)),
    // Awaited, so the next move starts from the saved order.
    onSettled: () => refresh(),
  });

  useEffect(() => {
    if (course.data) setForm({ title: course.data.title, summary: course.data.summary, description: course.data.description, price: (course.data.price_minor / 100).toFixed(2), status: course.data.status });
    // Only when the saved details change: adding or moving a video must not undo text being typed here.
  }, [course.data?.id, course.data?.title, course.data?.summary, course.data?.description, course.data?.price_minor, course.data?.status]);

  if (course.isPending) return <LoadingBlock />;
  if (course.isError) return <ErrorNotice error={course.error} />;
  const c = course.data;
  const intro = c.chapters.find((ch) => ch.is_intro);
  const chapters = c.chapters.filter((ch) => !ch.is_intro);
  const outline: Outline = chapters.map((ch) => ({ id: ch.id, lessons: ch.lessons.map((l) => l.id) }));
  function saveOrder(next: Outline | null) {
    if (next && !reorder.isPending) reorder.mutate(next);
  }
  const move = (next: Outline | null) => next && (() => saveOrder(next));

  async function saveCourse(e: FormEvent) {
    e.preventDefault();
    const price = parsePesoToMinor(form.price);
    if (price === null) return setMsg({ kind: 'error', text: 'Enter a valid peso price.' });
    setSaving(true);
    try {
      const previous = c.thumbnail_path;
      let thumbnail_path = removeCover ? null : previous;
      let uploaded: string | null = null;
      if (cover) {
        const path = `course-covers/${crypto.randomUUID()}.${cover.type.split('/')[1]}`;
        const { error } = await db().storage.from('public-assets').upload(path, cover, { cacheControl: '31536000', contentType: cover.type, upsert: false });
        if (error) return setMsg({ kind: 'error', text: `Cover upload failed: ${error.message}` });
        thumbnail_path = uploaded = path;
      }
      const { error } = await db().from('courses').update({ title: form.title.trim(), summary: form.summary.trim(), description: form.description.trim(), price_minor: price, status: form.status, thumbnail_path }).eq('id', c.id);
      if (error) {
        if (uploaded) await db().storage.from('public-assets').remove([uploaded]);
        return setMsg({ kind: 'error', text: friendlyError(error) });
      }
      // The old cover is no longer referenced; removing it is best effort.
      if (previous && previous !== thumbnail_path) await db().storage.from('public-assets').remove([previous]);
      setCover(null);
      setRemoveCover(false);
      setMsg({ kind: 'success', text: 'Course saved. Price changes apply to new orders only.' });
      void refresh();
    } finally {
      setSaving(false);
    }
  }

  async function renameChapter(chapterId: string, title: string): Promise<string | null> {
    const { data, error } = await db().from('chapters').update({ title }).eq('id', chapterId).select('id');
    if (error) return friendlyError(error);
    if (!data.length) return 'The name was not saved. Refresh the page and try again.';
    await refresh();
    toast.success('Chapter renamed');
    return null;
  }

  async function deleteChapter(chapterId: string) {
    // Read the course again first: the question must name every lesson that goes, also ones added in another tab.
    const { data, error } = await course.refetch();
    if (error || !data) return toast.error(friendlyError(error));
    const chapter = data.chapters.find((ch) => ch.id === chapterId);
    if (!chapter) return toast.error('That chapter was already deleted.');
    const n = chapter.lessons.length;
    if (!await confirm({
      title: `Delete “${chapter.title}”?`,
      description: n === 0 ? 'This chapter has no lessons. This cannot be undone.'
        : `This also deletes its ${n === 1 ? 'lesson' : `${n} lessons`}, with their uploaded files, knowledge checks and members’ progress. Videos from the Video Library stay there. This cannot be undone.`,
      confirmLabel: n === 0 ? 'Delete chapter' : `Delete chapter and ${n} ${n === 1 ? 'lesson' : 'lessons'}`, tone: 'danger',
    })) return;
    remove.mutate({ table: 'chapters', id: chapter.id, lessons: chapter.lessons });
  }

  async function deleteLesson(lesson: EditorLesson) {
    if (!await confirm({
      title: `Delete “${lesson.title}”?`,
      description: `This also deletes its ${lesson.lesson_assets?.object_path ? 'uploaded file, ' : ''}knowledge check and members’ progress. ${lesson.lesson_assets?.videos ? 'The video stays in the Video Library. ' : ''}This cannot be undone. To hide the lesson and keep everything, set its status to Archived instead.`,
      confirmLabel: 'Delete lesson', tone: 'danger',
    })) return;
    // The introduction goes with its chapter, so the course page does not show an empty introduction.
    remove.mutate(intro?.lessons.length === 1 && intro.lessons[0]!.id === lesson.id
      ? { table: 'chapters', id: intro.id, lessons: [lesson] } : { table: 'lessons', id: lesson.id, lessons: [lesson] });
  }

  async function addChapter() {
    if (!newChapter.trim()) return;
    const { error } = await db().from('chapters').insert({ course_id: c.id, title: newChapter.trim(), sort_order: nextPosition(chapters) });
    if (error) return setMsg({ kind: 'error', text: friendlyError(error) });
    setNewChapter('');
    void refresh();
  }

  async function addLesson(chapter: FullCourse['chapters'][number]) {
    const { error } = await db().from('lessons').insert({ chapter_id: chapter.id, title: `Lesson ${chapter.lessons.length + 1}`, sort_order: nextPosition(chapter.lessons) });
    if (error) return setMsg({ kind: 'error', text: friendlyError(error) });
    void refresh();
  }

  return (
    <>
      <PageHeader eyebrow="Edit course" title={c.title} back={{ to: '/admin/courses', label: 'All courses' }} actions={c.status === 'published' && <ButtonLink to={`/courses/${c.slug}`} variant="secondary" size="sm">View public page</ButtonLink>} />
      <div className="space-y-6">
        <CourseSequence chapters={c.chapters} outline={outline} saving={reorder.isPending} onMove={saveOrder} />
        <Section title="Details">
          <form onSubmit={saveCourse} className="grid gap-3 sm:grid-cols-2">
            <TextField label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Price (PHP)" value={form.price} inputMode="decimal" onChange={(e) => setForm({ ...form, price: e.target.value })} />
              <SelectField label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Course['status'] })}>
                <option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option>
              </SelectField>
            </div>
            <TextArea label="Summary" value={form.summary} maxLength={300} onChange={(e) => setForm({ ...form, summary: e.target.value })} className="sm:col-span-2" rows={2} />
            <TextArea label="Description" value={form.description} maxLength={10000} onChange={(e) => setForm({ ...form, description: e.target.value })} className="sm:col-span-2" rows={6} />
            <ImageUploadCard
              label="Cover image"
              emptyActionLabel="Upload cover"
              accept="image/png,image/jpeg,image/webp"
              previewSrc={coverPreview ?? (removeCover ? null : thumbUrl(c.thumbnail_path))}
              file={cover}
              disabled={saving}
              error={coverError}
              onFile={(file) => {
                if (!file) return;
                if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
                  return setCoverError('Use a PNG, JPEG or WebP image up to 2 MB.');
                }
                setCoverError(null);
                setCover(file);
                setRemoveCover(false);
              }}
              onRemove={() => { setCover(null); setRemoveCover(true); setCoverError(null); }}
              hint="Optional. Shown on the course list and course page. A 16:9 still from the course works best. Without one, a chart drawing is shown."
              className="sm:col-span-2"
            />
            {msg && <Notice kind={msg.kind} className="sm:col-span-2">{msg.text}</Notice>}
            <div className="sm:col-span-2"><Button type="submit" loading={saving}>Save course</Button></div>
          </form>
        </Section>

        <Section title="Introduction video">
          {intro?.lessons.length ? intro.lessons.map((l) => <LessonEditor key={l.id} lesson={l} courseId={c.id} onSaved={() => void refresh()} onDelete={() => void deleteLesson(l)} deleting={remove.isPending} />) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-lg text-sm text-muted">One short video that says what the course is about. It is always the first video people see.</p>
              <Button size="sm" onClick={() => setAdding({ chapterId: null, heading: 'Introduction' })}><PlayCircle aria-hidden className="size-4" /> Add introduction video</Button>
            </div>
          )}
        </Section>

        <Section title="Chapters and lessons">
          <div ref={structure} tabIndex={-1} role="group" aria-label="Chapters and lessons" className="space-y-6 outline-none">
            {chapters.length === 0 && <p className="text-sm text-muted">Add a chapter, then add its videos. They play in the order shown here.</p>}
            {chapters.map((ch, i) => (
              <div key={ch.id}>
                <ChapterHeader number={i + 1} title={ch.title} deleting={remove.isPending} onRename={(title) => renameChapter(ch.id, title)} onDelete={() => void deleteChapter(ch.id)}>
                  <MoveButtons name={`chapter ${ch.title}`} up={move(moveChapter(outline, ch.id, -1))} down={move(moveChapter(outline, ch.id, 1))} />
                  <Button size="sm" variant="ghost" onClick={() => addLesson(ch)} aria-label={`Add an empty lesson to ${ch.title}`}><Plus aria-hidden className="size-4" /> Empty lesson</Button>
                  <Button size="sm" variant="secondary" onClick={() => setAdding({ chapterId: ch.id, heading: ch.title })} aria-label={`Add video to ${ch.title}`}><Plus aria-hidden className="size-4" /> Add video</Button>
                </ChapterHeader>
                {ch.lessons.length === 0 && <p className="text-sm text-muted">No videos in this chapter yet.</p>}
                <ol className="space-y-2">{ch.lessons.map((l) => (
                  <li key={l.id} className="flex items-start gap-1">
                    <div className="min-w-0 flex-1"><LessonEditor lesson={l} courseId={c.id} onSaved={() => void refresh()} onDelete={() => void deleteLesson(l)} deleting={remove.isPending} /></div>
                    <MoveButtons name={l.title} up={move(moveLesson(outline, l.id, -1))} down={move(moveLesson(outline, l.id, 1))} />
                  </li>
                ))}</ol>
              </div>
            ))}
            <div className="flex flex-wrap items-end gap-2">
              <TextField label="New chapter" value={newChapter} onChange={(e) => setNewChapter(e.target.value)} className="min-w-64" />
              <Button variant="secondary" onClick={addChapter}><Plus aria-hidden className="size-4" /> Add chapter</Button>
            </div>
          </div>
        </Section>
      </div>
      {adding && <AddVideoDialog courseId={c.id} target={adding} onDismiss={() => setAdding(null)} onSaved={() => { toast.success('Video added'); void refresh(); }} />}
    </>
  );
}

// ------------------------------------------------------------------ trades

type AdminTrade = TradePost & { trade_updates: TradeUpdate[] };
type TradeSummary = Pick<TradePost, 'id' | 'instrument' | 'direction' | 'timeframe' | 'status' | 'published_at' | 'expires_at'>;

function TradeComposer({ onDone, onDismiss }: { onDone: (published: boolean) => void; onDismiss: () => void }) {
  const { userId } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const [f, setF] = useState({ instrument: '', direction: 'long', timeframe: '', entry: '', targets: '', stop: '', rationale: '' });
  const [chart, setChart] = useState<File | null>(null);
  const [chartPreview, setChartPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!chart) {
      setChartPreview(null);
      return;
    }
    const url = URL.createObjectURL(chart);
    setChartPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [chart]);

  function pickChart(file: File | null) {
    if (!file) {
      setChart(null);
      setErrors((e) => ({ ...e, chart: null }));
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setChart(null);
      setErrors((e) => ({ ...e, chart: 'Use a PNG, JPEG or WebP image up to 5 MB.' }));
      return;
    }
    setErrors((e) => ({ ...e, chart: null }));
    setChart(file);
  }

  async function submit(publish: boolean) {
    const targets = f.targets.split(',').map((t) => t.trim()).filter(Boolean);
    const errs = {
      instrument: validateInstrument(f.instrument),
      entry: f.entry && !parsePrice(f.entry) ? 'Enter a positive number.' : null,
      stop: f.stop && !parsePrice(f.stop) ? 'Enter a positive number.' : null,
      targets: targets.some((t) => !parsePrice(t)) || targets.length > 5 ? 'Up to five positive numbers, comma separated.' : null,
      rationale: validateBody(f.rationale, 5000) ?? (f.rationale.trim().length < 10 ? 'Explain the idea in at least 10 characters.' : null),
    };
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) return;
    if (publish) {
      const ok = await confirm({
        title: 'Publish journal entry?',
        description: 'Published entries cannot be edited afterwards; any adjustments are logged below as updates or corrections.',
        confirmLabel: 'Publish entry',
        cancelLabel: 'Keep editing',
        tone: 'primary',
      });
      if (!ok) return;
    }
    setBusy(true);
    setServerError(null);
    let chartPath: string | null = null;
    if (chart) {
      chartPath = `trades/${Date.now()}-${chart.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const { error } = await db().storage.from('trade-charts').upload(chartPath, chart, { contentType: chart.type });
      if (error) { setBusy(false); return setServerError(error.message); }
    }
    const { error } = await db().from('trade_posts').insert({
      instrument: f.instrument, direction: f.direction, timeframe: f.timeframe.trim() || null,
      entry_price: f.entry ? parsePrice(f.entry) : null, target_prices: targets.map((t) => parsePrice(t)),
      stop_price: f.stop ? parsePrice(f.stop) : null, rationale: f.rationale.trim(), chart_path: chartPath,
      status: publish ? 'open' : 'draft', created_by: userId,
    });
    setBusy(false);
    if (error) return setServerError(friendlyError(error));
    setF({ instrument: '', direction: 'long', timeframe: '', entry: '', targets: '', stop: '', rationale: '' });
    setChart(null);
    toast.success(publish ? 'Journal entry published' : 'Draft saved');
    onDone(publish);
  }

  const dirty = Boolean(f.instrument || f.timeframe || f.entry || f.stop || f.targets || f.rationale || chart);
  return (
    <EditorDialog title="New entry" onDismiss={onDismiss} busy={busy} dirty={dirty}>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
      <TextField label="Instrument" value={f.instrument} onChange={(e) => setF({ ...f, instrument: e.target.value.toUpperCase() })} error={errors.instrument} required />
      <div className="grid grid-cols-2 gap-3">
        <SelectField label="Direction" value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value })}><option value="long">Long</option><option value="short">Short</option></SelectField>
        <TextField label="Timeframe" value={f.timeframe} maxLength={12} onChange={(e) => setF({ ...f, timeframe: e.target.value })} placeholder="4H" />
      </div>
      <TextField label="Entry" value={f.entry} inputMode="decimal" onChange={(e) => setF({ ...f, entry: e.target.value })} error={errors.entry} />
      <TextField label="Stop" value={f.stop} inputMode="decimal" onChange={(e) => setF({ ...f, stop: e.target.value })} error={errors.stop} />
      <TextField label="Targets" value={f.targets} onChange={(e) => setF({ ...f, targets: e.target.value })} error={errors.targets} hint="Comma separated, nearest first." className="sm:col-span-2" />
      <TextArea label="Rationale" value={f.rationale} onChange={(e) => setF({ ...f, rationale: e.target.value })} error={errors.rationale} required className="sm:col-span-2"
        hint="What the setup is, and where the idea is wrong. No promises of profit." />
      <ImageUploadCard
        label="Chart image"
        emptyActionLabel="Upload chart"
        accept="image/png,image/jpeg,image/webp"
        previewSrc={chartPreview}
        file={chart}
        disabled={busy}
        error={errors.chart}
        onFile={pickChart}
        onRemove={() => pickChart(null)}
        hint="Optional. PNG, JPEG or WebP, max 5 MB."
        className="sm:col-span-2"
      />
      {serverError && <Notice kind="error" className="sm:col-span-2">{serverError}</Notice>}
      <div className="flex gap-2 sm:col-span-2">
        <Button onClick={() => submit(true)} loading={busy}>Publish</Button>
        <Button variant="secondary" onClick={() => submit(false)} disabled={busy}>Save draft</Button>
      </div>
    </form>
    </EditorDialog>
  );
}

function TradeAdminCard({ trade, onChange }: { trade: AdminTrade; onChange: () => void }) {
  const { userId } = useAuth();
  const [kind, setKind] = useState<'note' | 'outcome' | 'correction'>('note');
  const [outcome, setOutcome] = useState('target_hit');
  const [notes, setNotes] = useState('');
  const [chart, setChart] = useState<File | null>(null);
  const [chartPreview, setChartPreview] = useState<string | null>(null);
  const [chartError, setChartError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!chart) {
      setChartPreview(null);
      return;
    }
    const url = URL.createObjectURL(chart);
    setChartPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [chart]);

  function pickUpdateChart(file: File | null) {
    if (!file) {
      setChart(null);
      setChartError(null);
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setChart(null);
      setChartError('Use a PNG, JPEG or WebP image up to 5 MB.');
      return;
    }
    setChartError(null);
    setChart(file);
  }

  async function addUpdate(e: FormEvent) {
    e.preventDefault();
    if (saving || chartError) return;
    if (!notes.trim()) return setMsg('Write the update first.');
    setSaving(true);
    try {
      let chartPath: string | null = null;
      if (chart) {
        chartPath = `trades/updates/${Date.now()}-${chart.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const { error: uploadError } = await db().storage.from('trade-charts').upload(chartPath, chart, { contentType: chart.type });
        if (uploadError) {
          setMsg(uploadError.message);
          return;
        }
      }
      const { error } = kind === 'outcome'
        ? await db().rpc('admin_record_trade_outcome', { p_trade_id: trade.id, p_outcome: outcome, p_notes: notes.trim(), ...(chartPath ? { p_chart_path: chartPath } : {}) })
        : await db().from('trade_updates').insert({ trade_id: trade.id, kind, outcome: null, notes: notes.trim(), chart_path: chartPath, author_id: userId });
      if (error) {
        setMsg(error.message.includes('trade_outcome_requires_open_trade') ? 'This entry is closed. Use a correction to update an existing outcome.' : friendlyError(new Error(error.message)));
        return;
      }
      if (kind === 'outcome') setKind('note');
      setNotes('');
      setChart(null);
      setChartError(null);
      setMsg(null);
      onChange();
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(status: TradePost['status']) {
    const { error } = await db().from('trade_posts').update({ status }).eq('id', trade.id);
    if (error) setMsg(friendlyError(error));
    onChange();
  }

  return (
    <div className="space-y-3">
      <TradeTicket trade={trade} updates={trade.trade_updates} />
      {trade.status === 'draft' ? (
        <Button size="sm" onClick={() => setStatus('open')}>Publish draft</Button>
      ) : (
        <form onSubmit={addUpdate} className="space-y-2 rounded-xl border border-line p-3">
          <div className="grid grid-cols-2 gap-2">
            <SelectField label="Update type" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="note">Note</option><option value="outcome">Outcome</option><option value="correction">Correction</option>
            </SelectField>
            {kind === 'outcome' && (
              <SelectField label="Outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                <option value="target_hit">Target hit</option><option value="stopped_out">Stopped out</option><option value="breakeven">Breakeven</option>
                <option value="closed_manually">Closed manually</option><option value="invalidated">Invalidated</option>
              </SelectField>
            )}
          </div>
          <TextArea label="Update" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
          <ImageUploadCard
            label={kind === 'outcome' ? 'Outcome chart (Before / After)' : 'Follow-up chart'}
            emptyActionLabel="Attach chart"
            accept="image/png,image/jpeg,image/webp"
            previewSrc={chartPreview}
            file={chart}
            disabled={saving}
            error={chartError}
            onFile={pickUpdateChart}
            onRemove={() => pickUpdateChart(null)}
            hint="Optional. Enables Before / After comparison slider when a setup chart exists."
          />
          {msg && <p role="alert" className="text-sm text-short">{msg}</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" type="submit" loading={saving}>Add update</Button>
            {trade.status === 'open' && <Button size="sm" variant="ghost" disabled={saving} onClick={() => setStatus('cancelled')}>Cancel entry</Button>}
          </div>
        </form>
      )}
    </div>
  );
}

export function AdminTradesPage() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<'visible' | 'archive' | 'drafts'>('visible');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(ADMIN_PAGE_SIZE);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<TradeSummary | null>(null);
  const trades = useQuery({
    queryKey: ['admin-trades', filter, page, size],
    queryFn: async () => {
      const now = new Date().toISOString();
      let q = db().from('trade_posts').select('id,instrument,direction,timeframe,status,published_at,expires_at', { count: 'exact' })
        .order('created_at', { ascending: false }).order('id', { ascending: false }).range(page * size, (page + 1) * size);
      if (filter === 'drafts') q = q.is('published_at', null);
      else if (filter === 'visible') q = q.gt('expires_at', now);
      else q = q.lte('expires_at', now);
      return readPage<TradeSummary>(await q);
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-trades'] });
  const detail = useQuery({
    queryKey: ['admin-trade', selected?.id],
    enabled: Boolean(selected),
    queryFn: async () => {
      const { data, error } = await db().from('trade_posts').select('*, trade_updates(*)').eq('id', selected!.id).single();
      if (error) throw error;
      return data as AdminTrade;
    },
  });

  return (
    <>
      <PageHeader eyebrow="Trading journal" title="Journal entries" actions={<Button size="sm" onClick={() => setCreating(true)}><Plus aria-hidden className="size-4" />New entry</Button>}>
        Write entries as your own journal (“I entered…”, “I’m watching…”), not as instructions. Publishing stamps the entry with the current
        visibility window (Settings → trade visibility days), fixed at publication.
      </PageHeader>
      {creating && <TradeComposer onDismiss={() => setCreating(false)} onDone={(published) => { setCreating(false); setFilter(published ? 'visible' : 'drafts'); setPage(0); void refresh(); }} />}
      {selected && <EditorDialog title={`${selected.instrument} journal entry`} onDismiss={() => setSelected(null)}>
        {detail.isPending ? <LoadingBlock /> : detail.isError ? <ErrorNotice error={detail.error} onRetry={() => void detail.refetch()} /> : (
          <TradeAdminCard trade={detail.data} onChange={() => { void detail.refetch(); void refresh(); }} />
        )}
      </EditorDialog>}
        <Section title="Entries" actions={
          <div role="tablist" aria-label="Filter posts" className="flex gap-1 rounded-lg bg-surface-2 p-1 text-sm">
            {(['visible', 'drafts', 'archive'] as const).map((k) => (
              <button key={k} role="tab" type="button" aria-selected={filter === k} onClick={() => { setFilter(k); setPage(0); }}
                className={`min-h-9 cursor-pointer rounded-md px-3 capitalize ${filter === k ? 'bg-surface font-semibold shadow-sm' : 'text-muted'}`}>{k === 'visible' ? 'In feed' : k}</button>
            ))}
          </div>
        }>
          {trades.isPending ? <LoadingBlock /> : trades.isError ? <ErrorNotice error={trades.error} /> : trades.data.length === 0 ? (
            <EmptyState title="Nothing here">{filter === 'archive' ? 'Expired posts appear here. Members can no longer see them.' : 'Posts you create appear here.'}</EmptyState>
          ) : (
            <Table caption="Journal entries" head={['Entry', 'Status', '']}>
              {trades.data.slice(0, size).map((t) => (
                <tr key={t.id}>
                  <td className="px-3 py-3">
                    <span className="block font-semibold">{t.instrument}</span>
                    <span className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                      <Direction direction={t.direction} />
                      {t.timeframe && <span>{t.timeframe}</span>}
                    </span>
                  </td>
                  <td className="px-3 py-3"><Badge className="capitalize">{filter === 'archive' ? tradeWindow(t.published_at, t.expires_at).state : t.status}</Badge>{filter === 'archive' && t.expires_at && <span className="mt-1 block text-xs text-muted">{formatDateTime(t.expires_at)}</span>}</td>
                  <td className="px-3 py-3 text-right"><Button size="sm" variant="secondary" aria-label={`Open ${t.instrument}`} onClick={() => setSelected(t)}>Open</Button></td>
                </tr>
              ))}
            </Table>
          )}
          {trades.data && <ListPages page={page} hasNext={trades.data.length > size} total={trades.data.total} size={size} noun="entries" sizes={ADMIN_PAGE_SIZES} onSize={setSize} onPage={setPage} />}
        </Section>
    </>
  );
}
