import { Award, BookOpen, Play } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CourseCover } from '@/components/chart/CourseCover';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState, ErrorNotice, LoadingBlock, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { thumbUrl, useVideoProgress, useVideos } from '@/features/videos/queries';
import { CertificateDialog } from './CertificateDialog';
import { useLibrary, type LibraryCourse } from './queries';
import { buildStudyTracks, type StudyTrack } from './tracks';

function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div className="block h-1.5 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div className="motion-fill h-full rounded-full bg-accent" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

/** A course as a learning row: cover, title, source, progress bar, and the direct Resume action. */
function CourseRow({ c, index = 0, onCertificate }: { c: LibraryCourse; index?: number; onCertificate?: (course: LibraryCourse) => void }) {
  const ratio = c.lessonCount ? c.completed / c.lessonCount : 0;
  const completedAll = c.lessonCount > 0 && c.completed >= c.lessonCount;
  const resumeTo = c.nextLessonId ? `/courses/${c.slug}/lessons/${c.nextLessonId}` : `/courses/${c.slug}`;
  const resumeLabel = c.completed > 0 && c.completed < c.lessonCount ? 'Resume' : completedAll ? 'Review' : 'Start';
  return (
    <div style={{ ['--i' as string]: index }} className="motion-rise flex flex-col gap-3.5 py-4 sm:flex-row sm:items-center sm:gap-6">
      <Link to={`/courses/${c.slug}`} className="group grid min-w-0 flex-1 grid-cols-[7rem_minmax(0,1fr)] items-center gap-4 rounded-lg outline-offset-4 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-5">
        <span className="block aspect-video overflow-hidden rounded-lg border border-line"><CourseCover slug={c.slug} src={thumbUrl(c.thumbnail_path ?? null)} className="hover-zoom" /></span>
        <span className="block min-w-0">
          <span className="block text-base leading-snug font-semibold text-ink wrap-anywhere group-hover:underline sm:text-lg">{c.title}</span>
          <span className="mt-1 mb-2.5 block text-sm text-muted tabular">{c.source === 'purchase' ? 'Owned' : 'With membership'} · {c.completed} of {c.lessonCount} lessons complete</span>
          <Progress value={ratio} label={`${c.title} progress`} />
        </span>
      </Link>
      <div className="flex shrink-0 items-center gap-2 max-sm:[&>*]:flex-1">
        {completedAll && onCertificate && (
          <Button type="button" variant="ghost" onClick={() => onCertificate(c)}>
            <Award aria-hidden className="size-4 text-accent-text" /> Certificate
          </Button>
        )}
        <ButtonLink to={resumeTo} className="sm:min-w-26" variant={c.completed > 0 && c.completed < c.lessonCount ? 'primary' : 'secondary'}>
          <Play aria-hidden className="size-4 fill-current" /> {resumeLabel}
        </ButtonLink>
      </div>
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

export function LearningPage() {
  const { userId, displayName, email } = useAuth();
  const library = useLibrary();
  const videos = useVideos();
  const videoProgress = useVideoProgress();
  const [certCourse, setCertCourse] = useState<LibraryCourse | null>(null);
  const tracks = useMemo(
    () => buildStudyTracks(library.data ?? [], videos.data ?? [], videoProgress.data),
    [library.data, videos.data, videoProgress.data],
  );
  return (
    <>
      <PageHeader title="Your courses" actions={<ButtonLink to="/courses" variant="secondary" size="sm">Course catalog</ButtonLink>} />
      {library.isError ? <ErrorNotice error={library.error} onRetry={() => library.refetch()} /> :
       library.isPending ? <LoadingBlock /> :
       library.data.length === 0 ? (
        <EmptyState icon={<BookOpen />} title="Your library is empty" action={<ButtonLink to="/courses">Find a course</ButtonLink>}>
          Free preview lessons are open on every course page.
        </EmptyState>
      ) : (
        <ul aria-label="Your courses" className="divide-y divide-line">
          {library.data.map((c, i) => <li key={c.id}><CourseRow c={c} index={i} onCertificate={setCertCourse} /></li>)}
        </ul>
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
      {certCourse && userId && (
        <CertificateDialog
          recipientName={displayName ?? email ?? 'Member'}
          courseTitle={certCourse.title}
          courseSlug={certCourse.slug}
          userId={userId}
          courseId={certCourse.id}
          onClose={() => setCertCourse(null)}
        />
      )}
    </>
  );
}
