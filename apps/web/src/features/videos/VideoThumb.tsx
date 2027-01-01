import { formatMinutes, VIDEO_ACCESS_LABEL, type Video, type VideoCategory } from '@drienova/shared';
import { Lock, Play } from 'lucide-react';
import { CourseCover } from '@/components/chart/CourseCover';
import { cn } from '@/lib/cn';
import { thumbUrl, type Progress } from './queries';

const SINGULAR: Record<VideoCategory, string> = {
  tutorial: 'Tutorial', strategy: 'Strategy', highlight: 'Highlight', market_review: 'Market review',
  mentorship: 'Q&A replays', risk_management: 'Risk management', psychology: 'Psychology',
};
export const categoryLabel = (c: VideoCategory) => SINGULAR[c];

/** What opens a locked video. */
export const lockedNote = (v: Video) => (v.access === 'course_buyers' && v.courses ? `With ${v.courses.title}` : VIDEO_ACCESS_LABEL[v.access]);

const DAY_MS = 86_400_000;
/** Videos carry a New tag for 24 hours after they are published (owner, 2027-01-02). */
export const isNew = (publishedAt: string | null | undefined, now = Date.now()) => {
  const age = publishedAt ? now - new Date(publishedAt).getTime() : NaN;
  return age >= 0 && age < DAY_MS;
};

/** A video's picture with its length, New tag, lock and how far the member got. */
export function VideoThumb({ video, progress }: { video: Pick<Video, 'id' | 'thumbnail_path' | 'duration_seconds' | 'can_watch' | 'publish_at'>; progress?: Progress }) {
  const src = thumbUrl(video.thumbnail_path);
  const pct = progress && !progress.completed_at && video.duration_seconds ? Math.min(100, (progress.position_seconds / video.duration_seconds) * 100) : 0;
  return (
    <div className="relative aspect-video overflow-hidden rounded-lg border border-line bg-surface-2">
      {src
        ? <img src={src} alt="" loading="lazy" decoding="async" className={cn('size-full object-cover hover-zoom', !video.can_watch && 'opacity-60')} />
        : <CourseCover slug={video.id} className={cn('size-full', !video.can_watch && 'opacity-60')} />}
      {video.duration_seconds > 0 && (
        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-medium tabular text-white">{formatMinutes(video.duration_seconds)}</span>
      )}
      {video.can_watch && (
        <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/25 opacity-0 transition-opacity duration-(--dur-fast) group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:hidden">
          <span className="grid size-12 place-items-center rounded-full bg-white text-black"><Play className="size-5 translate-x-px fill-current" /></span>
        </span>
      )}
      {!video.can_watch && (
        <span className="absolute inset-0 m-auto grid size-9 place-items-center rounded-full bg-black/60 text-white"><Lock aria-hidden className="size-4.5" /><span className="sr-only">Locked</span></span>
      )}
      {isNew(video.publish_at) && <span className="absolute top-1.5 left-1.5 rounded bg-accent px-1.5 py-0.5 text-xs font-semibold text-accent-ink">New</span>}
      {pct > 0 && <span className="absolute inset-x-0 bottom-0 h-1 bg-black/30"><span className="block h-full bg-accent" style={{ width: `${pct}%` }} /></span>}
    </div>
  );
}
