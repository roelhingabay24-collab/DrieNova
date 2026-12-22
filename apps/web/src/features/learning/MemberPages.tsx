import { Award, BookOpen, Compass, Play } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { Badge, EmptyState, ErrorNotice, LoadingBlock, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { useVideoProgress, useVideos } from '@/features/videos/queries';
import { CertificateDialog } from './CertificateDialog';
import { useLibrary, type LibraryCourse } from './queries';
import { buildStudyTracks, type StudyTrack } from './tracks';

function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <div className="motion-fill h-full rounded-full bg-accent" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

/** A course as a Coursera-style learning row: title, source, progress bar, and direct Resume action. */
function CourseRow({ c, index = 0, onCertificate }: { c: LibraryCourse; index?: number; onCertificate?: (course: LibraryCourse) => void }) {
  const ratio = c.lessonCount ? c.completed / c.lessonCount : 0;
  const completedAll = c.lessonCount > 0 && c.completed >= c.lessonCount;
  const resumeTo = c.nextLessonId ? `/courses/${c.slug}/lessons/${c.nextLessonId}` : `/courses/${c.slug}`;
  const resumeLabel = c.completed > 0 && c.completed < c.lessonCount ? 'Resume' : completedAll ? 'Review' : 'Start';
  return (
    <div style={{ ['--i' as string]: index }}
      className="motion-rise flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2/40 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <Link to={`/courses/${c.slug}`} className="min-w-0 flex-1 space-y-2 rounded-md outline-offset-4">
        <div className="flex items-center justify-between gap-3">
          <p className="truncate text-sm font-medium text-ink">{c.title}</p>
          <Badge tone={c.source === 'purchase' ? 'neutral' : 'accent'} className="shrink-0">{c.source === 'purchase' ? 'Owned' : 'With membership'}</Badge>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <Progress value={ratio} label={`${c.title} progress`} />
          <span className="text-xs tabular text-muted">{c.completed} of {c.lessonCount} lessons complete</span>
        </div>
      </Link>
      <div className="flex shrink-0 flex-wrap items-center gap-2 self-start sm:self-center">
        {completedAll && onCertificate && (
          <Button type="button" size="sm" variant="ghost" onClick={() => onCertificate(c)}>
            <Award aria-hidden className="size-3.5 text-accent-text" /> Certificate
          </Button>
        )}
        <ButtonLink to={resumeTo} size="sm" variant={c.completed > 0 && c.completed < c.lessonCount ? 'primary' : 'secondary'}>
          <Play aria-hidden className="size-3.5" /> {resumeLabel}
        </ButtonLink>
      </div>
    </div>
  );
}

function StudyTrackCard({ track }: { track: StudyTrack }) {
  const parts = [
    track.courses.length > 0 && `${track.courses.length} ${track.courses.length === 1 ? 'course' : 'courses'}`,
    track.videoCount > 0 && `${track.videoCount} ${track.videoCount === 1 ? 'video' : 'videos'}`,
  ].filter(Boolean).join(' · ');
  return (
    <article className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-surface p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium uppercase tracking-wider text-accent-text">
            <Compass aria-hidden className="size-3.5" /> Track {track.step}
          </span>
          <span className="font-mono text-xs tabular text-muted">{track.percent}%</span>
        </div>
        <h3 className="mt-1.5 text-sm font-semibold text-ink">{track.title}</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted">{track.subtitle}</p>
      </div>
      <div className="space-y-2.5">
        <div className="space-y-1">
          <Progress value={track.percent / 100} label={`${track.title} progress`} />
          <p className="flex items-center justify-between text-[11px] text-muted">
            <span>{parts}</span>
            <span className="tabular">{track.completedUnits}/{track.totalUnits} done</span>
          </p>
        </div>
        <ButtonLink to={track.nextAction.to} size="sm" variant={track.percent > 0 && track.percent < 100 ? 'primary' : 'secondary'} className="w-full">
          {track.nextAction.label}
        </ButtonLink>
      </div>
    </article>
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
      <PageHeader eyebrow="Courses" title="Your courses" actions={<ButtonLink to="/courses" variant="secondary" size="sm">Course catalog</ButtonLink>} />
      {tracks.length > 0 && (
        <section aria-labelledby="study-paths" className="mb-8">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 id="study-paths" className="text-sm font-medium text-ink">Study paths</h2>
            <span className="text-xs text-muted">Ordered progression across courses &amp; library videos</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tracks.map((track) => <StudyTrackCard key={track.id} track={track} />)}
          </div>
        </section>
      )}
      {library.isError ? <ErrorNotice error={library.error} onRetry={() => library.refetch()} /> :
       library.isPending ? <LoadingBlock /> :
       library.data.length === 0 ? (
        <EmptyState icon={<BookOpen />} title="Your library is empty" action={<ButtonLink to="/courses">Find a course</ButtonLink>}>
          Free preview lessons are open on every course page.
        </EmptyState>
      ) : (
        <ul aria-label="Your courses" className="page-bleed divide-y divide-line border-b border-line">
          {library.data.map((c, i) => <li key={c.id}><CourseRow c={c} index={i} onCertificate={setCertCourse} /></li>)}
        </ul>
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
