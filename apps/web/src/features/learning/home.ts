import type { Video } from '@drienova/shared';
import type { Progress } from '@/features/videos/queries';
import type { LibraryCourse } from './queries';

/** The course to carry on with: the unfinished one watched last, else the first unfinished, else the one watched last. */
export function courseToContinue(courses: LibraryCourse[]): LibraryCourse | undefined {
  const recent = [...courses].sort((a, b) => (b.lastActivity ?? '').localeCompare(a.lastActivity ?? ''));
  return recent.find((c) => c.completed < c.lessonCount) ?? recent.find((c) => c.lessonCount > 0) ?? recent[0];
}

/** The newest videos the member can watch and has not finished (`videos` arrive newest first). */
export function newVideos(videos: Video[], progress?: Map<string, Progress>, limit = 3): Video[] {
  return videos.filter((v) => v.can_watch && !progress?.get(v.id)?.completed_at).slice(0, limit);
}
