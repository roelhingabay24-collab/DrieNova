import { formatMinutes, VIDEO_ACCESS_LABEL, VIDEO_CATEGORIES, type Video, type VideoCategory } from '@drienova/shared';
import { Bookmark, Check, Lock, PlayCircle, Search } from 'lucide-react';
import { useDeferredValue, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CourseCover } from '@/components/chart/CourseCover';
import { EmptyState, ErrorNotice, LoadingBlock, PageHeader } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { thumbUrl, useBookmarks, useVideoProgress, useVideos, type Progress } from './queries';

const SINGULAR: Record<VideoCategory, string> = {
  tutorial: 'Tutorial', strategy: 'Strategy', highlight: 'Highlight', market_review: 'Market review',
  mentorship: 'Mentorship', risk_management: 'Risk management', psychology: 'Psychology',
};
const categoryLabel = (c: VideoCategory) => SINGULAR[c];

function Thumb({ video, progress }: { video: Video; progress?: Progress }) {
  const src = thumbUrl(video.thumbnail_path);
  const pct = progress && !progress.completed_at && video.duration_seconds ? Math.min(100, (progress.position_seconds / video.duration_seconds) * 100) : 0;
  return (
    <div className="relative aspect-video overflow-hidden rounded-lg border border-line bg-surface-2">
      {src
        ? <img src={src} alt="" loading="lazy" decoding="async" className={cn('size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]', !video.can_watch && 'opacity-60')} />
        : <CourseCover slug={video.id} className={cn('size-full', !video.can_watch && 'opacity-60')} />}
      {video.duration_seconds > 0 && (
        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[11px] text-white">{formatMinutes(video.duration_seconds)}</span>
      )}
      {!video.can_watch && (
        <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[11px] text-white"><Lock aria-hidden className="size-3" /> Locked</span>
      )}
      {pct > 0 && <span className="absolute inset-x-0 bottom-0 h-1 bg-black/30"><span className="block h-full bg-accent" style={{ width: `${pct}%` }} /></span>}
    </div>
  );
}

function VideoCard({ video, progress, saved }: { video: Video; progress?: Progress; saved: boolean }) {
  return (
    <li>
      <Link to={`/videos/${video.id}`} className="group block rounded-lg outline-offset-4">
        <Thumb video={video} progress={progress} />
        <p className="mt-2.5 line-clamp-2 text-sm font-medium leading-snug group-hover:underline">{video.title}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
          <span>{[formatMinutes(video.duration_seconds), categoryLabel(video.category)].filter(Boolean).join(' · ')}</span>
          {saved && <span className="inline-flex items-center gap-0.5"><Bookmark aria-hidden className="size-3 fill-current" /> Saved</span>}
        </p>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
          {!video.can_watch ? <><Lock aria-hidden className="size-3" /> {video.access === 'course_buyers' && video.courses ? `With ${video.courses.title}` : VIDEO_ACCESS_LABEL[video.access]}</>
            : progress?.completed_at ? <><Check aria-hidden className="size-3 text-long" /> Watched</>
            : video.access === 'all_members' ? 'Free for members' : null}
        </p>
      </Link>
    </li>
  );
}

type Filter = 'all' | 'saved' | VideoCategory;

export function VideoLibraryPage() {
  const videos = useVideos();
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

  const tabs: { value: Filter; label: string }[] = [{ value: 'all', label: 'All videos' }, ...VIDEO_CATEGORIES, { value: 'saved', label: 'Saved' }];

  return (
    <>
      <PageHeader title="Video Library">
        Tutorials, strategies, market reviews and mentorship sessions from your mentor, added as they are recorded. Education only, not financial advice.
      </PageHeader>

      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label="Video categories" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:min-w-0 lg:flex-1 lg:flex-wrap lg:overflow-visible">
          {tabs.map((t) => (
            <button key={t.value} type="button" onClick={() => setFilter(t.value)} aria-pressed={filter === t.value}
              className={cn('min-h-8 shrink-0 cursor-pointer rounded-md px-2.5 text-[13px] transition-colors pointer-coarse:min-h-10',
                filter === t.value ? 'bg-surface-2 font-medium text-ink' : 'text-muted hover:text-ink')}>
              {t.label}
            </button>
          ))}
        </nav>
        <label className="relative block lg:w-64 lg:shrink-0">
          <span className="sr-only">Search videos</span>
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search videos" maxLength={100} enterKeyHint="search"
            className="min-h-11 w-full rounded-md border border-line bg-surface pl-8 pr-3 text-base outline-none placeholder:text-muted focus-visible:border-accent sm:min-h-9 sm:text-sm" />
        </label>
      </div>

      {videos.isError ? <ErrorNotice error={videos.error} onRetry={() => videos.refetch()} /> :
       videos.isPending ? <LoadingBlock label="Loading videos" /> : (
        <>
          {filter === 'all' && !query && resume.length > 0 && (
            <section aria-labelledby="resume" className="mb-10">
              <h2 id="resume" className="mb-3 text-sm font-semibold">Continue watching</h2>
              <ul className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 xl:grid-cols-4">
                {resume.map((v) => <VideoCard key={v.id} video={v} progress={progress.data?.get(v.id)} saved={saved.has(v.id)} />)}
              </ul>
            </section>
          )}
          {list.length === 0 ? (
            <EmptyState icon={<PlayCircle className="size-7" />}
              action={query ? <button type="button" onClick={() => setQ('')} className="min-h-10 text-sm font-semibold text-accent-text underline">Clear search</button> : undefined}
              title={query ? 'No videos match your search' : filter === 'saved' ? 'No saved videos' : (videos.data?.length ?? 0) === 0 ? 'No videos yet' : 'No videos in this category yet'}>
              {query ? 'Try another word, or clear the search.' : filter === 'saved' ? 'Use Save on any video to keep it here.' : 'New videos appear here as soon as they are published.'}
            </EmptyState>
          ) : (
            <section aria-labelledby="all-videos">
              <h2 id="all-videos" className="sr-only">Videos</h2>
              <ul className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 xl:grid-cols-3" aria-label="Videos">
                {list.map((v) => <VideoCard key={v.id} video={v} progress={progress.data?.get(v.id)} saved={saved.has(v.id)} />)}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}
