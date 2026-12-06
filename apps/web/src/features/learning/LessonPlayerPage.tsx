import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ChevronLeft, Lock, PlayCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, EmptyState, ErrorNotice, LoadingBlock, Notice } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { db, isConfigured } from '@/lib/supabase';
import { Container } from '@/layouts/Layouts';
import { useCourse, useCourseAccess } from '@/features/catalog/queries';
import { openSignedMedia } from '@/features/trades/queries';

const SAVE_EVERY_SECONDS = 15;

export function LessonPlayerPage() {
  const { slug, lessonId } = useParams();
  const { userId } = useAuth();
  const qc = useQueryClient();
  const course = useCourse(slug);
  const access = useCourseAccess(course.data?.id, userId);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastSaved = useRef(0);
  const [completed, setCompleted] = useState(false);

  const lessons = course.data?.chapters.flatMap((c) => c.lessons) ?? [];
  const index = lessons.findIndex((l) => l.id === lessonId);
  const lesson = index >= 0 ? lessons[index] : undefined;
  const nextLesson = index >= 0 ? lessons[index + 1] : undefined;
  const canWatch = Boolean(lesson && (lesson.is_preview || access.data?.has_access));

  const media = useQuery({
    queryKey: ['media', 'lesson', lessonId, userId],
    enabled: isConfigured && canWatch,
    queryFn: () => openSignedMedia('lesson', lessonId!),
    staleTime: 60_000,
    retry: false,
  });

  const progress = useQuery({
    queryKey: ['progress', lessonId, userId],
    enabled: isConfigured && Boolean(userId && lessonId) && canWatch,
    queryFn: async () => {
      const { data } = await db().from('lesson_progress').select('position_seconds, completed_at').eq('user_id', userId!).eq('lesson_id', lessonId!).maybeSingle();
      return data as { position_seconds: number; completed_at: string | null } | null;
    },
  });

  useEffect(() => setCompleted(Boolean(progress.data?.completed_at)), [progress.data]);

  const save = useCallback(async (position: number, complete = false) => {
    if (!userId || !lessonId) return;
    await db().from('lesson_progress').upsert(
      { user_id: userId, lesson_id: lessonId, position_seconds: Math.floor(position), ...(complete ? { completed_at: new Date().toISOString() } : {}) },
      { onConflict: 'user_id,lesson_id' },
    );
    if (complete) {
      setCompleted(true);
      void qc.invalidateQueries({ queryKey: ['library'] });
    }
  }, [userId, lessonId, qc]);

  if (course.isPending && course.fetchStatus !== 'idle') return <Container className="py-10"><LoadingBlock label="Loading lesson" /></Container>;
  if (course.isError) return <Container className="py-10"><ErrorNotice error={course.error} /></Container>;
  if (!course.data || !lesson) return <Container className="py-10"><EmptyState title="Lesson not found" action={<ButtonLink to="/courses" variant="secondary">Back to courses</ButtonLink>} /></Container>;

  return (
    <Container className="grid gap-8 py-8 lg:grid-cols-[1fr_300px]">
      <div>
        <Link to={`/courses/${slug}`} className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink">
          <ChevronLeft aria-hidden className="size-4" /> {course.data.title}
        </Link>
        <div className="aspect-video overflow-hidden rounded-xl border border-line bg-ink">
          {!canWatch ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-bg">
              <Lock aria-hidden className="size-8" />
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
              controlsList="nodownload"
              className="size-full"
              onLoadedMetadata={(e) => {
                const start = progress.data?.position_seconds ?? 0;
                if (start > 5 && start < e.currentTarget.duration - 5) e.currentTarget.currentTime = start;
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                if (userId && Math.abs(t - lastSaved.current) >= SAVE_EVERY_SECONDS) {
                  lastSaved.current = t;
                  void save(t);
                }
              }}
              // Pausing is the usual "leave for now" moment: save the exact position, not the last 15s mark.
              onPause={(e) => {
                const t = e.currentTarget.currentTime;
                if (userId && !e.currentTarget.ended && Math.abs(t - lastSaved.current) >= 1) {
                  lastSaved.current = t;
                  void save(t);
                }
              }}
              onEnded={(e) => void save(e.currentTarget.duration, true)}
              // A signed link expired mid-session: fetch a fresh one and resume.
              onError={() => void media.refetch()}
            >
              <track kind="captions" />
            </video>
          ) : (
            <div className="flex h-full items-center justify-center text-bg/70" role="status">Preparing video…</div>
          )}
        </div>
        <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold">{lesson.title}</h1>
            {lesson.summary && <p className="mt-2 max-w-2xl text-muted">{lesson.summary}</p>}
          </div>
          <div className="flex gap-2">
            {userId && canWatch && !completed && (
              <Button variant="secondary" onClick={() => void save(videoRef.current?.currentTime ?? 0, true)}>Mark complete</Button>
            )}
            {completed && <p className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-long"><CheckCircle2 aria-hidden className="size-5" /> Completed</p>}
            {nextLesson && <ButtonLink to={`/courses/${slug}/lessons/${nextLesson.id}`}>Next lesson</ButtonLink>}
          </div>
        </div>
        {!userId && lesson.is_preview && <Notice className="mt-6" title="Free preview">Create an account to save your progress.</Notice>}
      </div>

      <aside aria-label="Course lessons">
        <Card className="overflow-hidden">
          {course.data.chapters.map((ch) => (
            <div key={ch.id}>
              <p className="border-b border-line bg-surface-2 px-4 py-2 text-sm font-semibold text-muted">{ch.title}</p>
              <ol>
                {ch.lessons.map((l) => {
                  const open = l.is_preview || access.data?.has_access;
                  const current = l.id === lessonId;
                  return (
                    <li key={l.id} className="border-b border-line last:border-0">
                      {open ? (
                        <Link to={`/courses/${slug}/lessons/${l.id}`} aria-current={current ? 'page' : undefined}
                          className={cn('flex min-h-11 items-center gap-2 px-4 py-2 text-sm hover:bg-surface-2', current && 'bg-accent-soft font-semibold text-accent-text')}>
                          <PlayCircle aria-hidden className="size-4 shrink-0" /> {l.title}
                        </Link>
                      ) : (
                        <span className="flex min-h-11 items-center gap-2 px-4 py-2 text-sm text-muted"><Lock aria-hidden className="size-4 shrink-0" /> {l.title}<span className="sr-only">(locked)</span></span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </Card>
      </aside>
    </Container>
  );
}
