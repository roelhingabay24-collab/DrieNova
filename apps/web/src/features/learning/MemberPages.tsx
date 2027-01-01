import { BookOpen } from 'lucide-react';
import { useMemo } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { CourseCover } from '@/components/chart/CourseCover';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState, ErrorNotice, LoadingBlock, PageHeader } from '@/components/ui/misc';
import { ListPages, pageOf, usePageParam, usePageSize } from '@/components/ui/pages';
import { thumbUrl, useVideoProgress, useVideos } from '@/features/videos/queries';
import { CourseTabs } from './CourseTabs';
import { useLibrary, useMemberships, type LibraryCourse } from './queries';
import { buildStudyTracks, type StudyTrack } from './tracks';

function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div className="block h-1.5 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div className="motion-fill h-full rounded-full bg-accent" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

/** A course as a learning row: cover, title, progress, and the direct Resume action. */
function CourseRow({ c }: { c: LibraryCourse }) {
  const ratio = c.lessonCount ? c.completed / c.lessonCount : 0;
  const completedAll = c.lessonCount > 0 && c.completed >= c.lessonCount;
  const resumeTo = c.nextLessonId ? `/courses/${c.slug}/lessons/${c.nextLessonId}` : `/courses/${c.slug}`;
  const resumeLabel = c.completed > 0 && !completedAll ? 'Resume' : completedAll ? 'Review' : 'Start';
  return (
    <div className="flex items-center justify-between gap-3 py-3 sm:gap-6">
      <Link to={`/courses/${c.slug}`} className="group grid min-w-0 flex-1 grid-cols-[7rem_minmax(0,1fr)] items-center gap-3.5 rounded-lg outline-offset-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-5">
        <span className="block aspect-video overflow-hidden rounded-lg border border-line"><CourseCover slug={c.slug} src={thumbUrl(c.thumbnail_path ?? null)} className="hover-zoom" /></span>
        <span className="block min-w-0">
          <span className="line-clamp-2 leading-snug font-semibold text-ink wrap-anywhere group-hover:underline sm:text-[17px]">{c.title}</span>
          <span className="mt-0.5 block text-sm text-muted tabular">{c.completed} of {c.lessonCount} lessons complete</span>
          <span className="block text-sm text-muted">{c.source === 'purchase' ? 'Owned' : 'With membership'}</span>
          <span className="mt-2 block max-w-80"><Progress value={ratio} label={`${c.title} progress`} /></span>
        </span>
      </Link>
      {c.lessonCount > 0 && <ButtonLink to={resumeTo} variant="ghost" className="-mr-2 shrink-0 px-2 text-[15px] text-accent-text" aria-label={`${resumeLabel} ${c.title}`}>{resumeLabel}</ButtonLink>}
    </div>
  );
}

function StudyTrackRow({ track }: { track: StudyTrack }) {
  const parts = [
    track.courses.length > 0 && `${track.courses.length} ${track.courses.length === 1 ? 'course' : 'courses'}`,
    track.videoCount > 0 && `${track.videoCount} ${track.videoCount === 1 ? 'video' : 'videos'}`,
  ].filter(Boolean).join(' and ');
  return (
    <li className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-4 gap-y-3 p-4 sm:grid-cols-[2.25rem_minmax(0,1fr)_15rem_auto] sm:gap-x-6 sm:items-center sm:p-5">
      <span aria-hidden className="grid size-9 place-items-center rounded-full border border-line bg-surface-2 text-sm font-semibold tabular">{track.step}</span>
      <div className="min-w-0">
        <h3 className="font-sans text-[15px] leading-snug font-semibold tracking-normal text-ink">{track.title}</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted">{track.subtitle}</p>
      </div>
      <div className="col-start-2 space-y-2 sm:col-start-auto">
        <Progress value={track.percent / 100} label={`${track.title} progress`} />
        <p className="text-[13px] text-muted tabular">{track.completedUnits} of {track.totalUnits} done{parts && ` · ${parts}`}</p>
      </div>
      <ButtonLink to={track.nextAction.to} variant="secondary" className="col-start-2 sm:col-start-auto sm:min-w-32">{track.nextAction.label}</ButtonLink>
    </li>
  );
}

/** Courses, "My courses": everything this person can open. Without any, and without a membership, they start at all courses. */
export function LearningPage() {
  const library = useLibrary();
  const memberships = useMemberships();
  const chosen = (useLocation().state as { chosen?: boolean } | null)?.chosen;
  const [page, setPage] = usePageParam();
  const [size, setSize] = usePageSize(6);
  const shown = pageOf(library.data ?? [], page, size);
  const videos = useVideos();
  const videoProgress = useVideoProgress();
  const tracks = useMemo(
    () => buildStudyTracks(library.data ?? [], videos.data ?? [], videoProgress.data),
    [library.data, videos.data, videoProgress.data],
  );
  if (!chosen && library.data?.length === 0 && !memberships.data?.summary.activeUntil) return <Navigate to="/courses" replace />;
  return (
    <>
      <PageHeader title="Courses" />
      <CourseTabs />
      {library.isError ? <ErrorNotice error={library.error} onRetry={() => library.refetch()} /> :
       library.isPending ? <LoadingBlock /> :
       library.data.length === 0 ? (
        <EmptyState icon={<BookOpen />} title="No courses yet" action={<ButtonLink to="/courses">See all courses</ButtonLink>}>
          Courses you buy, or that come with your membership, show up here. Every course has a free preview lesson.
        </EmptyState>
      ) : (
        <>
          <ul aria-label="Your courses" className="divide-y divide-line">{shown.rows.map((c) => <li key={c.id}><CourseRow c={c} /></li>)}</ul>
          <ListPages label="Course pages" noun="courses" {...shown} onPage={setPage} size={size} sizes={[6, 12, 24]} onSize={setSize} />
        </>
      )}
      {tracks.length > 0 && (
        <section aria-labelledby="study-paths" className="mt-10">
          <h2 id="study-paths" className="text-lg font-semibold">Study paths</h2>
          <p className="mt-1 mb-4 text-sm text-muted">An order to follow through your courses and the video library.</p>
          <ol className="divide-y divide-line rounded-xl border border-line">
            {tracks.map((track) => <StudyTrackRow key={track.id} track={track} />)}
          </ol>
        </section>
      )}
    </>
  );
}
