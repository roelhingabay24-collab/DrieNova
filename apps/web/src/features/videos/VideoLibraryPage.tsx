import { formatMinutes, VIDEO_ACCESS_LABEL, VIDEO_CATEGORIES, type Video, type VideoCategory } from '@drienova/shared';
import { Bookmark, Check, ChevronDown, Lock, PlayCircle, Search } from 'lucide-react';
import { useDeferredValue, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { AsyncContent } from '@/components/ui/async-content';
import { MediaCardLink } from '@/components/ui/media-card-link';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState, PageHeader } from '@/components/ui/misc';
import { useBookmarks, useVideoProgress, useVideos, VideoLibraryReadError, type Progress } from './queries';
import { categoryLabel, VideoThumb } from './VideoThumb';

function VideoCard({ video, progress, saved }: { video: Video; progress?: Progress; saved: boolean }) {
  return (
    <li>
      <MediaCardLink to={`/videos/${video.id}`} title={video.title} media={<VideoThumb video={video} progress={progress} />}>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
          <span>{[formatMinutes(video.duration_seconds), categoryLabel(video.category)].filter(Boolean).join(' · ')}</span>
          {saved && <span className="inline-flex items-center gap-0.5"><Bookmark aria-hidden className="size-3 fill-current" /> Saved</span>}
        </p>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
          {!video.can_watch ? <><Lock aria-hidden className="size-3" /> {video.access === 'course_buyers' && video.courses ? `With ${video.courses.title}` : VIDEO_ACCESS_LABEL[video.access]}</>
            : progress?.completed_at ? <><Check aria-hidden className="size-3 text-long" /> Watched</>
            : video.access === 'all_members' ? 'Free for members' : null}
        </p>
      </MediaCardLink>
    </li>
  );
}

type Filter = 'all' | 'saved' | VideoCategory;

export function VideoLibraryPage() {
  const videos = useVideos();
  const transientVideoError = videos.error instanceof VideoLibraryReadError && videos.error.status >= 500 && videos.error.status < 600;
  const progress = useVideoProgress();
  const { saved } = useBookmarks();
  const [params, setParams] = useSearchParams();
  const chosen = params.get('filter');
  const filter = chosen === 'saved' || VIDEO_CATEGORIES.some((category) => category.value === chosen) ? chosen as Filter : 'all';
  const q = params.get('q')?.slice(0, 100) ?? '';
  const query = useDeferredValue(q.trim().toLowerCase());

  function setFilter(next: Filter) {
    const updated = new URLSearchParams(params);
    if (next === 'all') updated.delete('filter');
    else updated.set('filter', next);
    setParams(updated);
  }
  function setQ(next: string) {
    const updated = new URLSearchParams(params);
    if (next) updated.set('q', next);
    else updated.delete('q');
    setParams(updated, { replace: true, preventScrollReset: true });
  }

  const list = useMemo(() => (videos.data ?? []).filter((v) =>
    (filter === 'all' || (filter === 'saved' ? saved.has(v.id) : v.category === filter))
    && (!query || `${v.title} ${v.description}`.toLowerCase().includes(query))), [videos.data, filter, saved, query]);

  // Continue watching: started, not finished, still watchable; most recent first.
  const resume = useMemo(() => {
    const byId = new Map((videos.data ?? []).map((v) => [v.id, v]));
    return [...(progress.data?.values() ?? [])]
      .filter((p) => !p.completed_at && p.position_seconds > 0 && byId.get(p.video_id)?.can_watch)
      .slice(0, 4).map((p) => byId.get(p.video_id)!);
  }, [videos.data, progress.data]);

  const chosenCategory = VIDEO_CATEGORIES.find((c) => c.value === filter);

  return (
    <>
      <PageHeader title="Video Library">
        Video tutorials, strategies and market reviews, added as they are recorded. Education only, not financial advice.
      </PageHeader>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative block sm:w-56">
          <span className="sr-only">Show videos</span>
          <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}
            className="min-h-11 w-full cursor-pointer appearance-none rounded-md border border-line bg-surface pl-3 pr-9 text-base outline-none focus-visible:border-accent sm:min-h-9 sm:text-sm">
            <option value="all">All videos</option>
            <option value="saved">Saved</option>
            <optgroup label="Categories">
              {VIDEO_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </optgroup>
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
        </label>
        <label className="relative block sm:w-64">
          <span className="sr-only">Search videos</span>
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search videos" maxLength={100} enterKeyHint="search"
            className="min-h-11 w-full rounded-md border border-line bg-surface pl-8 pr-3 text-base outline-none placeholder:text-muted focus-visible:border-accent sm:min-h-9 sm:text-sm" />
        </label>
      </div>

      <AsyncContent query={videos} loadingLabel="Loading videos" errorMessage="Check your connection and try loading the video library again."
        onRetry={() => videos.refetch()} retainDataOnError={transientVideoError} empty={(data) => list.length > 0 ? null : (
          <EmptyState icon={<PlayCircle className="size-7" />}
            action={query ? <button type="button" onClick={() => setQ('')} className="min-h-11 text-sm font-semibold text-accent-text underline">Clear search</button> : data.length === 0 ? <ButtonLink to="/courses" variant="secondary" size="sm">Browse courses</ButtonLink> : undefined}
            title={query ? 'No videos match your search' : filter === 'saved' ? 'No saved videos' : chosenCategory ? `No ${categoryLabel(chosenCategory.value).toLowerCase()} videos yet` : data.length === 0 ? 'No videos yet' : 'No videos to show'}>
            {query ? 'Try another word, or clear the search.' : filter === 'saved' ? 'Use Save on any video to keep it here.' : 'New videos appear here as soon as they are published.'}
          </EmptyState>
        )}>
        {() => (
          <>
            {filter === 'all' && !query && resume.length > 0 && (
              <section aria-labelledby="resume" className="mb-10">
                <h2 id="resume" className="mb-3 text-lg font-semibold">Continue watching</h2>
                <ul className="grid grid-cols-1 gap-x-5 gap-y-5 sm:gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
                  {resume.map((v) => <VideoCard key={v.id} video={v} progress={progress.data?.get(v.id)} saved={saved.has(v.id)} />)}
                </ul>
              </section>
            )}
            <section aria-labelledby="all-videos">
              <h2 id="all-videos" className={filter === 'all' && !query && resume.length > 0 ? 'mb-3 text-lg font-semibold' : 'sr-only'}>All videos</h2>
              <ul className="grid grid-cols-1 gap-x-5 gap-y-5 sm:gap-y-8 sm:grid-cols-2 xl:grid-cols-3" aria-label="Videos">
                {list.map((v) => <VideoCard key={v.id} video={v} progress={progress.data?.get(v.id)} saved={saved.has(v.id)} />)}
              </ul>
            </section>
          </>
        )}
      </AsyncContent>
    </>
  );
}
