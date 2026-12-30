import { formatDate, formatMinutes, VIDEO_CATEGORIES, type Video } from '@drienova/shared';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, Lock } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useParams } from 'react-router';
import { RiskNote } from '@/components/brand';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState, ErrorNotice, LoadingBlock, Notice, PageHeader } from '@/components/ui/misc';
import { useAuth } from '@/lib/auth';
import { db } from '@/lib/supabase';
import { useMemberships } from '../learning/queries';
import { VideoPlayer } from '../learning/VideoPlayer';
import { openSignedMedia } from '../trades/queries';
import { saveProgress, useBookmarks, thumbUrl, useVideoProgress, VIDEO_COLUMNS } from './queries';

const SAVE_EVERY_MS = 15_000;

/** Shown instead of the player when the member's access does not cover the video. */
function LockedState({ video }: { video: Video }) {
  const membership = useMemberships();
  const ended = membership.data?.summary.state === 'expired';
  const course = video.courses;
  const needsMembership = video.access === 'membership' || video.access === 'membership_or_course';
  const needsCourse = (video.access === 'course_buyers' || video.access === 'membership_or_course') && course;
  return (
    <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-lg border border-line bg-surface-2/60 p-6 text-center">
      <Lock aria-hidden className="size-6 text-muted" />
      <p className="font-medium">
        {video.access === 'membership' && (ended ? 'Your membership has ended' : 'This video is for members')}
        {video.access === 'course_buyers' && `This video is for ${course?.title ?? 'course'} students`}
        {video.access === 'membership_or_course' && `For members, or students of ${course?.title ?? 'the course'}`}
      </p>
      <p className="max-w-md text-sm text-muted">
        {ended && needsMembership ? 'Renew to watch membership videos again. Courses you bought stay yours.' : 'Your account does not include it yet.'}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {needsMembership && <ButtonLink to="/membership" size="sm">{ended ? 'Renew membership' : 'See membership'}</ButtonLink>}
        {needsCourse && <ButtonLink to={`/courses/${course.slug}`} size="sm" variant="secondary">View {course.title}</ButtonLink>}
      </div>
    </div>
  );
}

function Player({ video, resumeAt }: { video: Video; resumeAt: number }) {
  const { userId } = useAuth();
  const ref = useRef<HTMLVideoElement>(null);
  const lastSave = useRef(0);
  const restoreAt = useRef(resumeAt);
  const src = useQuery({
    queryKey: ['video-url', video.id],
    staleTime: 60_000,
    retry: false,
    queryFn: () => openSignedMedia('video', video.id),
  });

  const persist = () => {
    const el = ref.current;
    if (!el || !userId || !el.currentTime) return;
    lastSave.current = Date.now();
    void saveProgress(userId, video.id, el.currentTime, el.duration || video.duration_seconds);
  };
  useEffect(() => () => persist(), []); // eslint-disable-line react-hooks/exhaustive-deps -- save once on leave

  return (
    <VideoPlayer videoRef={ref} src={src.data?.url} title={video.title} poster={thumbUrl(video.thumbnail_path) ?? undefined} className="max-sm:-mx-4 max-sm:w-[calc(100%+2rem)] max-sm:rounded-none"
      fallback={src.isError ? (
        <div className="grid size-full place-items-center bg-surface p-4">
          <Notice kind="error" title="The video could not be loaded" action={<Button size="sm" variant="secondary" onClick={() => src.refetch()}>Try again</Button>}>
            {(src.error as Error).message}
          </Notice>
        </div>
      ) : <div className="size-full bg-surface-2 motion-safe:animate-pulse" />}
      onLoadedMetadata={(e) => {
        const el = e.currentTarget;
        if (restoreAt.current > 5 && restoreAt.current < el.duration - 5) el.currentTime = restoreAt.current;
      }}
      onTimeUpdate={() => { if (Date.now() - lastSave.current > SAVE_EVERY_MS) persist(); }}
      onPause={persist}
      onEnded={persist}
      // Signed links are short-lived: if one expires mid-session, fetch a fresh one and continue from here.
      onError={() => { if (ref.current) restoreAt.current = ref.current.currentTime; void src.refetch(); }}
    />
  );
}

export function VideoPlayerPage() {
  const { videoId } = useParams();
  const progress = useVideoProgress();
  const { saved, toggle } = useBookmarks();
  const video = useQuery({
    queryKey: ['video', videoId],
    queryFn: async () => {
      const { data, error } = await db().from('videos').select(VIDEO_COLUMNS).eq('id', videoId!).maybeSingle();
      if (error) throw error;
      return data as unknown as Video | null;
    },
  });

  if (video.isPending || progress.isPending) return <LoadingBlock label="Loading video" />;
  if (video.isError) return <ErrorNotice error={video.error} onRetry={() => video.refetch()} />;
  const v = video.data;
  if (!v) {
    return (
      <EmptyState title="This video is not available" action={<ButtonLink to="/videos" variant="secondary">Back to the library</ButtonLink>}>
        It may have been removed or reached its end date.
      </EmptyState>
    );
  }
  const isSaved = saved.has(v.id);
  const category = VIDEO_CATEGORIES.find((c) => c.value === v.category)?.label;

  return (
    <>
      <PageHeader title={v.title} back={{ to: '/videos', label: 'Back to the Video Library' }} actions={(
        <Button variant="secondary" size="sm" aria-pressed={isSaved} loading={toggle.isPending} onClick={() => toggle.mutate(v.id)}>
          <Bookmark aria-hidden className={isSaved ? 'size-4 fill-current' : 'size-4'} /> {isSaved ? 'Saved' : 'Save'}
        </Button>
      )} />
      <article className="max-sm:mt-0!">
      {v.can_watch ? <Player video={v} resumeAt={progress.data?.get(v.id)?.position_seconds ?? 0} /> : <LockedState video={v} />}
      <p className="mt-4 text-sm text-muted">
        {[category, formatMinutes(v.duration_seconds), v.publish_at && formatDate(v.publish_at)].filter(Boolean).join(' · ')}
        {v.expires_at && <> · Available until {formatDate(v.expires_at)}</>}
      </p>
      {v.description && <p className="mt-2 max-w-3xl whitespace-pre-line text-[15px] leading-relaxed">{v.description}</p>}
      <RiskNote className="mt-8" />
      </article>
    </>
  );
}
