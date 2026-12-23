import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, CheckCircle2, ChevronLeft, Clock, Lock, NotebookPen, Play, PlayCircle, Trash2 } from 'lucide-react';
import { useCallback, useContext, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { AppShellContext, Card, EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { db, isConfigured } from '@/lib/supabase';
import { Container } from '@/layouts/Layouts';
import { formatDuration, useCourse, useCourseAccess } from '@/features/catalog/queries';
import { openSignedMedia } from '@/features/trades/queries';
import { CertificateDialog } from './CertificateDialog';
import {
  formatTimestamp, loadLessonNotes, loadPlaybackSpeed, MAX_LESSON_NOTES, MAX_NOTE_LENGTH, saveLessonNotes,
  type LessonNote, type PlaybackSpeed,
} from './lessonNotes';
import { answers, useLessonPractice, type Answer, type Practice } from './lessonPractice';
import { useStageFullscreen, useVideoShortcuts, VideoControlsBar } from './VideoControlsBar';

const SAVE_EVERY_SECONDS = 15;

/** Course completion as a small ring, with the percentage as text inside for every reader. */
function ProgressRing({ value }: { value: number }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <span role="img" aria-label={`${value}% of the course complete`} className="relative grid size-12 shrink-0 place-items-center">
      <svg viewBox="0 0 44 44" aria-hidden className="absolute inset-0 size-full -rotate-90">
        <circle cx="22" cy="22" r={r} fill="none" stroke="var(--color-line)" strokeWidth="3" />
        <circle cx="22" cy="22" r={r} fill="none" stroke="var(--color-long)" strokeWidth="3" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} className="transition-[stroke-dashoffset] duration-500" />
      </svg>
      <span className="text-[11px] font-semibold tabular">{value}%</span>
    </span>
  );
}

function KnowledgeCheck({ practice }: { practice: Practice }) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [checked, setChecked] = useState(false);
  const correct = answer === practice.correct_option;
  return (
    <Card className="mt-6 p-4 sm:p-5">
      <h2 className="mb-3 font-semibold">Knowledge check</h2>
      <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (answer) setChecked(true); }}>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium wrap-anywhere">{practice.question}</legend>
          {answers.map((key) => {
            const selected = answer === key;
            const tone = checked && selected
              ? (correct ? 'border-long bg-long-soft/60 text-ink' : 'border-short bg-short-soft/60 text-ink')
              : selected ? 'border-accent bg-accent-soft/40 text-ink' : 'border-line hover:bg-surface-2/50';
            return (
              <label key={key} className={cn('flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors', tone)}>
                <input type="radio" name="practice-answer" value={key} checked={selected}
                  onChange={() => { setAnswer(key); setChecked(false); }} />
                <span className="wrap-anywhere">{practice[key]}</span>
              </label>
            );
          })}
        </fieldset>
        {checked && <Notice kind={correct ? 'success' : 'info'} title={correct ? 'Correct' : 'Try another answer'}>{correct ? practice.explanation : 'Review the lesson and make another selection.'}</Notice>}
        <Button type="submit" size="sm" variant="secondary" disabled={!answer || checked}>Check answer</Button>
      </form>
    </Card>
  );
}

function LessonNotesCard({
  userId,
  lessonId,
  currentTime,
  onSeek,
}: {
  userId: string | null;
  lessonId: string;
  currentTime: number;
  onSeek: (seconds: number) => void;
}) {
  const toast = useToast();
  const [notes, setNotes] = useState<LessonNote[]>(() => loadLessonNotes(userId, lessonId));
  const [draft, setDraft] = useState('');
  const [pinnedSecond, setPinnedSecond] = useState<number | null>(null);

  useEffect(() => {
    setNotes(loadLessonNotes(userId, lessonId));
    setDraft('');
    setPinnedSecond(null);
  }, [userId, lessonId]);

  const activeSecond = pinnedSecond ?? Math.floor(currentTime);

  function addNote(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim().slice(0, MAX_NOTE_LENGTH);
    if (!text) return;
    const entry: LessonNote = {
      id: crypto.randomUUID(),
      seconds: Math.max(0, Math.floor(activeSecond)),
      text,
      createdAt: new Date().toISOString(),
    };
    const next = [...notes, entry].sort((a, b) => a.seconds - b.seconds || a.createdAt.localeCompare(b.createdAt)).slice(0, MAX_LESSON_NOTES);
    setNotes(next);
    saveLessonNotes(userId, lessonId, next);
    setDraft('');
    setPinnedSecond(null);
    toast.success('Note saved', `Pinned at ${formatTimestamp(entry.seconds)}`);
  }

  function removeNote(id: string) {
    const next = notes.filter((n) => n.id !== id);
    setNotes(next);
    saveLessonNotes(userId, lessonId, next);
    toast.info('Note removed');
  }

  return (
    <Card className="mt-6 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 font-semibold">
          <NotebookPen aria-hidden className="size-4 text-accent-text" />
          Timestamped notes
        </h2>
        <span className="font-mono text-xs tabular text-muted">
          {notes.length} {notes.length === 1 ? 'note' : 'notes'} · Private on this device
        </span>
      </div>

      <form onSubmit={addNote} className="mt-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/60 px-2.5 py-0.5 font-mono text-[11px] tabular text-ink">
            <Clock aria-hidden className="size-3 text-accent-text" />
            Pin at {formatTimestamp(activeSecond)}
          </span>
          {pinnedSecond !== null && (
            <button type="button" onClick={() => setPinnedSecond(null)} className="cursor-pointer text-xs text-accent-text hover:underline">
              Sync to current time
            </button>
          )}
        </div>
        <label htmlFor="lesson-note-input" className="sr-only">Lesson note</label>
        <textarea
          id="lesson-note-input"
          rows={2}
          maxLength={MAX_NOTE_LENGTH}
          value={draft}
          onFocus={() => { if (pinnedSecond === null) setPinnedSecond(Math.floor(currentTime)); }}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Jot a takeaway, chart rule, or question at this timestamp…"
          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/35 sm:text-sm"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs tabular text-muted">{draft.trim().length}/{MAX_NOTE_LENGTH}</span>
          <Button type="submit" size="sm" variant="secondary" disabled={!draft.trim() || notes.length >= MAX_LESSON_NOTES}>
            Add note at {formatTimestamp(activeSecond)}
          </Button>
        </div>
      </form>

      {notes.length > 0 && (
        <ol aria-label="Saved timestamped notes" className="mt-4 divide-y divide-line border-t border-line">
          {notes.map((note) => (
            <li key={note.id} className="flex items-start gap-3 py-2.5">
              <button
                type="button"
                onClick={() => onSeek(note.seconds)}
                className="mt-0.5 inline-flex min-h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-accent/35 bg-accent-soft px-2 font-mono text-xs font-medium tabular text-accent-text transition-colors hover:border-accent pointer-coarse:min-h-9"
              >
                <Play aria-hidden className="size-3 fill-current" />
                {formatTimestamp(note.seconds)}
              </button>
              <p className="min-w-0 flex-1 whitespace-pre-line break-words text-sm leading-relaxed text-ink">{note.text}</p>
              <button
                type="button"
                aria-label={`Delete note at ${formatTimestamp(note.seconds)}`}
                onClick={() => removeNote(note.id)}
                className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-short-soft/60 hover:text-short pointer-coarse:size-9"
              >
                <Trash2 aria-hidden className="size-3.5" />
              </button>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export function LessonPlayerPage() {
  const inApp = useContext(AppShellContext);
  const navigate = useNavigate();
  const { slug, lessonId } = useParams();
  const { userId, displayName, email } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const course = useCourse(slug);
  const access = useCourseAccess(course.data?.id, userId);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastSaved = useRef(0);
  const [savedLesson, setSavedLesson] = useState<string | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [speed, setSpeed] = useState<PlaybackSpeed>(() => loadPlaybackSpeed());
  const [currentTime, setCurrentTime] = useState(0);
  const [upNextCountdown, setUpNextCountdown] = useState<number | null>(null);
  const [certOpen, setCertOpen] = useState(false);

  const lessons = course.data?.chapters.flatMap((c) => c.lessons) ?? [];
  const index = lessons.findIndex((l) => l.id === lessonId);
  const lesson = index >= 0 ? lessons[index] : undefined;
  const prevLesson = index > 0 ? lessons[index - 1] : undefined;
  const nextLesson = index >= 0 ? lessons[index + 1] : undefined;
  const canWatch = Boolean(lesson && (lesson.is_preview || access.data?.has_access));
  const canWatchPrev = Boolean(prevLesson && (prevLesson.is_preview || access.data?.has_access));
  const canWatchNext = Boolean(nextLesson && (nextLesson.is_preview || access.data?.has_access));
  const courseId = course.data?.id;
  const check = useLessonPractice(lessonId, isConfigured && canWatch);

  const media = useQuery({
    queryKey: ['media', 'lesson', lessonId, userId],
    enabled: isConfigured && canWatch,
    queryFn: () => openSignedMedia('lesson', lessonId!),
    staleTime: 60_000,
    retry: false,
  });

  const progress = useQuery({
    queryKey: ['course-lesson-progress', userId, courseId],
    enabled: isConfigured && Boolean(userId && courseId) && canWatch,
    queryFn: async () => {
      const { data, error } = await db().from('lesson_progress')
        .select('lesson_id,position_seconds,completed_at,lessons!inner(chapters!inner(course_id))')
        .eq('user_id', userId!).eq('lessons.chapters.course_id', courseId!);
      if (error) throw error;
      return new Map(data.map((row) => [row.lesson_id, { seconds: Number(row.position_seconds), completed: Boolean(row.completed_at) }]));
    },
  });
  const completed = Boolean(lessonId && (savedLesson === lessonId || progress.data?.get(lessonId)?.completed));
  const courseCompleted = Boolean(
    userId && canWatch && lessons.length > 0
    && lessons.every((l) => l.id === savedLesson || progress.data?.get(l.id)?.completed),
  );
  const stageRef = useRef<HTMLDivElement>(null);
  const fullscreen = useStageFullscreen(stageRef, videoRef);
  useVideoShortcuts(videoRef, speed, setSpeed, canWatch, fullscreen.toggle);

  useEffect(() => {
    lastSaved.current = 0;
    setProgressError(null);
    setCurrentTime(0);
    setUpNextCountdown(null);
  }, [lessonId]);

  useEffect(() => {
    if (upNextCountdown === null || !nextLesson || !canWatchNext) return;
    if (upNextCountdown <= 0) {
      setUpNextCountdown(null);
      navigate(`/courses/${slug}/lessons/${nextLesson.id}`);
      return;
    }
    const timer = window.setTimeout(() => setUpNextCountdown((s) => (s !== null ? s - 1 : null)), 1000);
    return () => window.clearTimeout(timer);
  }, [upNextCountdown, nextLesson, canWatchNext, navigate, slug]);

  function seekTo(seconds: number) {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = seconds;
    setCurrentTime(seconds);
    void el.play().catch(() => {});
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  const save = useCallback(async (position: number, complete = false) => {
    if (!userId || !lessonId) return;
    const { error } = await db().from('lesson_progress').upsert(
      { user_id: userId, lesson_id: lessonId, position_seconds: Math.floor(position), ...(complete ? { completed_at: new Date().toISOString() } : {}) },
      { onConflict: 'user_id,lesson_id' },
    );
    if (error) {
      if (complete) setProgressError('Could not save your completion. Try again.');
      return;
    }
    // The member home shows how far this lesson got.
    void qc.invalidateQueries({ queryKey: ['library'] });
    if (complete) {
      setProgressError(null);
      setSavedLesson(lessonId);
      toast.success('Lesson completed');
      void qc.invalidateQueries({ queryKey: ['course-lesson-progress', userId, courseId] });
    }
  }, [userId, lessonId, qc, courseId, toast]);

  const wrap = (node: React.ReactNode) => (inApp ? <div className="py-6">{node}</div> : <Container className="py-10">{node}</Container>);
  if (course.isPending && course.fetchStatus !== 'idle') return wrap(<LoadingBlock label="Loading lesson" />);
  if (course.isError) return wrap(<ErrorNotice error={course.error} />);
  if (!course.data || !lesson) return wrap(<EmptyState title="Lesson not found" action={<ButtonLink to="/courses" variant="secondary">Back to courses</ButtonLink>} />);

  const body = (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        {!inApp && (
          <Link to={`/courses/${slug}`} className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink">
            <ChevronLeft aria-hidden className="size-4" /> {course.data.title}
          </Link>
        )}
        <div ref={stageRef} className="video-stage">
        <div className="video-stage-media relative aspect-video overflow-hidden rounded-xl border border-line bg-surface-2/60">
          {!canWatch && access.isError ? <div className="grid h-full place-items-center p-4"><ErrorNotice error={access.error} onRetry={() => void access.refetch()} /></div> :
          !canWatch && userId && access.isPending ? <div className="grid h-full place-items-center p-6"><LoadingBlock label="Checking course access" /></div> : !canWatch ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-ink">
              <Lock aria-hidden className="size-8 text-muted" />
              <p className="font-semibold">This lesson is part of the full course.</p>
              <ButtonLink to={`/courses/${slug}`}>{userId ? 'Get the course' : 'See the course'}</ButtonLink>
            </div>
          ) : media.isError ? (
            <div className="flex h-full items-center justify-center p-6"><Notice kind="error" title="Video unavailable">{(media.error as Error).message}</Notice></div>
          ) : media.data ? (
            <video
              ref={videoRef}
              key={media.data.url}
              src={media.data.url}
              controls
              playsInline
              preload="metadata"
              controlsList="nodownload nofullscreen"
              className="size-full bg-black"
              onDoubleClick={fullscreen.toggle}
              onLoadedMetadata={(e) => {
                e.currentTarget.playbackRate = speed;
                const start = progress.data?.get(lesson.id)?.seconds ?? 0;
                if (start > 5 && start < e.currentTarget.duration - 5) {
                  e.currentTarget.currentTime = start;
                  setCurrentTime(start);
                }
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                setCurrentTime(t);
                if (userId && Math.abs(t - lastSaved.current) >= SAVE_EVERY_SECONDS) {
                  lastSaved.current = t;
                  void save(t);
                }
              }}
              // Pausing is the usual "leave for now" moment: save the exact position, not the last 15s mark.
              onPause={(e) => {
                const t = e.currentTarget.currentTime;
                setCurrentTime(t);
                if (userId && !e.currentTarget.ended && Math.abs(t - lastSaved.current) >= 1) {
                  lastSaved.current = t;
                  void save(t);
                }
              }}
              onEnded={(e) => {
                void save(e.currentTarget.duration, true);
                if (nextLesson && canWatchNext) setUpNextCountdown(5);
              }}
              // A signed link expired mid-session: fetch a fresh one and resume.
              onError={() => void media.refetch()}
            >
              <track kind="captions" />
            </video>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted" role="status">Preparing video…</div>
          )}
          {upNextCountdown !== null && nextLesson && canWatchNext && (
            <div role="status" className="motion-pop absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 text-center text-white backdrop-blur-xs">
              <p className="font-mono text-xs uppercase tracking-wider text-white/75">Up next in {upNextCountdown}s</p>
              <p className="max-w-md text-lg font-semibold">{nextLesson.title}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button size="sm" onClick={() => { setUpNextCountdown(null); navigate(`/courses/${slug}/lessons/${nextLesson.id}`); }}>
                  Play now
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setUpNextCountdown(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
        {canWatch && media.data && <VideoControlsBar videoRef={videoRef} speed={speed} onSpeed={setSpeed} fullscreen={fullscreen} />}
        </div>
        <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            {inApp
              ? <h2 className="text-2xl font-semibold">{lesson.title}</h2>
              : <h1 className="text-3xl font-semibold">{lesson.title}</h1>}
            {lesson.summary && <p className="mt-2 max-w-2xl text-muted">{lesson.summary}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {prevLesson && canWatchPrev && <ButtonLink to={`/courses/${slug}/lessons/${prevLesson.id}`} variant="ghost">Previous</ButtonLink>}
            {userId && canWatch && !completed && (
              <Button variant="secondary" onClick={() => void save(videoRef.current?.currentTime ?? 0, true)}>Mark complete</Button>
            )}
            {completed && <p className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-long"><CheckCircle2 aria-hidden className="size-5" /> Completed</p>}
            {courseCompleted && (
              <Button variant="secondary" size="sm" onClick={() => setCertOpen(true)}>
                <Award aria-hidden className="size-4 text-accent-text" /> Certificate
              </Button>
            )}
            {nextLesson && canWatchNext && <ButtonLink to={`/courses/${slug}/lessons/${nextLesson.id}`}>Next lesson</ButtonLink>}
            {nextLesson && !canWatchNext && canWatch && <ButtonLink to={`/courses/${slug}`}>See course access</ButtonLink>}
          </div>
        </div>
        {progressError && <Notice kind="error" className="mt-4">{progressError}</Notice>}
        {canWatch && check.data && <KnowledgeCheck key={lesson.id} practice={check.data} />}
        {canWatch && check.isError && <div className="mt-4"><ErrorNotice error={check.error} onRetry={() => void check.refetch()} /></div>}
        {canWatch && userId && (
          <LessonNotesCard userId={userId} lessonId={lesson.id} currentTime={currentTime} onSeek={seekTo} />
        )}
        {!userId && lesson.is_preview && <Notice className="mt-6" title="Free preview">Create an account to save your progress.</Notice>}
      </div>

      <aside aria-label="Course lessons" className="lg:sticky lg:top-16 lg:self-start">
        <Card className="overflow-hidden">
          {(() => {
            const isDone = (id: string) => id === savedLesson || Boolean(progress.data?.get(id)?.completed);
            const done = lessons.filter((l) => isDone(l.id)).length;
            const pct = lessons.length ? Math.round((done / lessons.length) * 100) : 0;
            return (
              <>
                <div className="flex items-center justify-between gap-4 px-4 pt-4 pb-3">
                  <div className="min-w-0">
                    <p className="font-display text-lg font-semibold break-words">{course.data.title}</p>
                    <p className="mt-0.5 text-[13px] text-muted tabular">{progress.data ? `${done} of ${lessons.length} lessons complete` : `${lessons.length} ${lessons.length === 1 ? 'lesson' : 'lessons'}`}</p>
                  </div>
                  {progress.data && <ProgressRing value={pct} />}
                </div>
                {course.data.chapters.map((ch) => (
                  <div key={ch.id} className="border-t border-line">
                    <h2 className="px-4 pt-3 pb-1 text-[13px] font-semibold text-muted">{ch.title}</h2>
                    <ol className="px-2 pb-2">
                      {ch.lessons.map((l) => {
                        const open = l.is_preview || access.data?.has_access;
                        const current = l.id === lessonId;
                        const length = formatDuration(l.duration_seconds);
                        const icon = isDone(l.id) ? <CheckCircle2 aria-label="Completed" className="mt-0.5 size-4 shrink-0 text-long" />
                          : open ? <PlayCircle aria-hidden className={cn('mt-0.5 size-4 shrink-0', current ? 'text-accent-text' : 'text-muted')} />
                          : <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />;
                        const text = (
                          <span className="min-w-0 flex-1">
                            <span className="block break-words">{l.title}{!open && <span className="sr-only"> (locked)</span>}</span>
                            {(length || (l.is_preview && !access.data?.has_access)) && (
                              <span className="mt-0.5 block text-xs text-muted tabular">
                                {[length, l.is_preview && !access.data?.has_access ? 'Free preview' : null].filter(Boolean).join(' · ')}
                              </span>
                            )}
                          </span>
                        );
                        return (
                          <li key={l.id}>
                            {open ? (
                              <Link to={`/courses/${slug}/lessons/${l.id}`} aria-current={current ? 'page' : undefined}
                                className={cn('flex min-h-11 gap-3 rounded-lg px-2 py-2.5 text-sm transition-colors hover:bg-surface-2', current && 'bg-surface-2 font-semibold')}>
                                {icon}{text}
                              </Link>
                            ) : (
                              <span className="flex min-h-11 gap-3 px-2 py-2.5 text-sm text-muted">{icon}{text}</span>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ))}
              </>
            );
          })()}
        </Card>
      </aside>
    </div>
  );

  if (inApp) {
    return (
      <>
        <PageHeader eyebrow={course.data.title} title={lesson.title}
          actions={<ButtonLink to={`/courses/${slug}`} variant="ghost" size="sm"><ChevronLeft aria-hidden className="size-4" />Course home</ButtonLink>} />
        <div className="pb-8">{body}</div>
        {certOpen && userId && (
          <CertificateDialog
            recipientName={displayName ?? email ?? 'Member'}
            courseTitle={course.data.title}
            courseSlug={course.data.slug}
            userId={userId}
            courseId={course.data.id}
            onClose={() => setCertOpen(false)}
          />
        )}
      </>
    );
  }
  return <Container className="py-8">{body}</Container>;
}
