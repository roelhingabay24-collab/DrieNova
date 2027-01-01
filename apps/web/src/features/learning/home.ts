import type { Video } from '@drienova/shared';
import type { Progress } from '@/features/videos/queries';
import { isNew } from '@/features/videos/VideoThumb';
import type { LibraryCourse, NewLesson } from './queries';

/** The course to carry on with: the unfinished one watched last, else the first unfinished, else the one watched last. */
export function courseToContinue(courses: LibraryCourse[]): LibraryCourse | undefined {
  const recent = [...courses].sort((a, b) => (b.lastActivity ?? '').localeCompare(a.lastActivity ?? ''));
  return recent.find((c) => c.completed < c.lessonCount) ?? recent.find((c) => c.lessonCount > 0) ?? recent[0];
}

export interface HomeVideo { key: string; to: string; title: string; at: string; thumb: Pick<Video, 'id' | 'thumbnail_path' | 'duration_seconds' | 'can_watch' | 'publish_at'>; video?: Video; course?: string }

const fromVideo = (v: Video): HomeVideo => ({ key: v.id, to: `/videos/${v.id}`, title: v.title, at: v.publish_at ?? '', thumb: v, video: v });
const fromLesson = (l: NewLesson): HomeVideo => ({
  key: l.id, to: `/courses/${l.course.slug}/lessons/${l.id}`, title: l.title, at: l.published_at, course: l.course.title,
  thumb: { id: l.course.slug, thumbnail_path: l.course.thumbnail_path ?? null, duration_seconds: l.duration_seconds ?? 0, can_watch: true, publish_at: l.published_at },
});

/**
 * New videos on Home, newest first. Everything published in the last 24 hours is always there (owner, 2027-01-02),
 * with lessons added to a course this person can open. Older videos fill it up to `limit`: a member sees the ones
 * left to watch, someone without a membership also sees locked ones.
 */
export function newVideos({ videos, lessons = [], progress, member, limit = 4, now = Date.now() }: {
  videos: Video[]; lessons?: NewLesson[]; progress?: Map<string, Progress>; member: boolean; limit?: number; now?: number;
}): HomeVideo[] {
  const fresh = videos.filter((v) => isNew(v.publish_at, now)).map(fromVideo);
  const titles = new Set(fresh.map((v) => v.title.trim().toLowerCase()));
  // The same video can be both in the library and in a course.
  fresh.push(...lessons.filter((l) => isNew(l.published_at, now) && !titles.has(l.title.trim().toLowerCase())).map(fromLesson));
  const older = videos.filter((v) => !isNew(v.publish_at, now) && !progress?.get(v.id)?.completed_at && (v.can_watch || !member)).map(fromVideo);
  return [...fresh.sort((a, b) => b.at.localeCompare(a.at)), ...older.slice(0, Math.max(0, limit - fresh.length))];
}
