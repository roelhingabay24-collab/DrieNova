import type { Video, VideoCategory } from '@drienova/shared';
import type { Progress } from '../videos/queries';
import type { LibraryCourse } from './queries';

export interface StudyTrack {
  id: string;
  step: number;
  title: string;
  subtitle: string;
  courses: LibraryCourse[];
  videoCount: number;
  videosCompleted: number;
  totalUnits: number;
  completedUnits: number;
  percent: number;
  nextAction: { label: string; to: string };
}

interface TrackBlueprint {
  id: string;
  step: number;
  title: string;
  subtitle: string;
  coursePattern: RegExp;
  videoCategories: VideoCategory[];
}

const BLUEPRINTS: TrackBlueprint[] = [
  {
    id: 'foundations',
    step: 1,
    title: 'Foundations & Market Structure',
    subtitle: 'Core chart reading, price action structure, and weekly market context.',
    coursePattern: /price|action|foundation|basic|intro|structure|beginner|chart/i,
    videoCategories: ['tutorial', 'market_review'],
  },
  {
    id: 'risk-execution',
    step: 2,
    title: 'Strategy, Risk & Execution',
    subtitle: 'Position sizing, invalidation levels, and repeatable execution frameworks.',
    coursePattern: /risk|exec|strateg|sizing|order|swing|setup|plan/i,
    videoCategories: ['strategy', 'risk_management'],
  },
  {
    id: 'mindset-review',
    step: 3,
    title: 'Psychology & Mentorship Review',
    subtitle: 'Trading discipline, post-trade review habits, and mentor Q&A replays.',
    coursePattern: /psych|mindset|disciplin|journal|review|mentor/i,
    videoCategories: ['psychology', 'mentorship', 'highlight'],
  },
];

/**
 * Organizes the member's real courses and accessible library videos into ordered study paths
 * with aggregate completion metrics and a direct next-step CTA.
 */
export function buildStudyTracks(
  courses: LibraryCourse[],
  videos: Video[] = [],
  videoProgress?: Map<string, Progress>,
): StudyTrack[] {
  const buckets = new Map<string, LibraryCourse[]>(BLUEPRINTS.map((b) => [b.id, []]));

  for (const course of courses) {
    const hay = `${course.slug} ${course.title} ${course.summary}`;
    const match = BLUEPRINTS.find((b) => b.coursePattern.test(hay)) ?? BLUEPRINTS[0]!;
    buckets.get(match.id)!.push(course);
  }

  const tracks: StudyTrack[] = [];
  for (const bp of BLUEPRINTS) {
    const trackCourses = buckets.get(bp.id) ?? [];
    const trackVideos = videos.filter((v) => v.can_watch && bp.videoCategories.includes(v.category));
    if (trackCourses.length === 0 && trackVideos.length === 0) continue;

    const lessonTotal = trackCourses.reduce((sum, c) => sum + c.lessonCount, 0);
    const lessonDone = trackCourses.reduce((sum, c) => sum + c.completed, 0);
    const videosCompleted = trackVideos.filter((v) => Boolean(videoProgress?.get(v.id)?.completed_at)).length;
    const totalUnits = lessonTotal + trackVideos.length;
    const completedUnits = lessonDone + videosCompleted;
    const percent = totalUnits > 0 ? Math.round((completedUnits / totalUnits) * 100) : 0;

    const nextCourse = trackCourses.find((c) => c.lessonCount > c.completed) ?? trackCourses[0];
    const nextVideo = trackVideos.find((v) => !videoProgress?.get(v.id)?.completed_at) ?? trackVideos[0];

    let nextAction: { label: string; to: string };
    if (nextCourse) {
      const to = nextCourse.nextLessonId ? `/courses/${nextCourse.slug}/lessons/${nextCourse.nextLessonId}` : `/courses/${nextCourse.slug}`;
      const label = completedUnits === 0 ? 'Start track' : completedUnits >= totalUnits && totalUnits > 0 ? 'Review track' : 'Continue track';
      nextAction = { label, to };
    } else if (nextVideo) {
      nextAction = {
        label: completedUnits === 0 ? 'Watch track' : completedUnits >= totalUnits ? 'Review track' : 'Continue track',
        to: `/videos/${nextVideo.id}`,
      };
    } else {
      nextAction = { label: 'Explore', to: '/courses' };
    }

    tracks.push({
      id: bp.id,
      step: bp.step,
      title: bp.title,
      subtitle: bp.subtitle,
      courses: trackCourses,
      videoCount: trackVideos.length,
      videosCompleted,
      totalUnits,
      completedUnits,
      percent,
      nextAction,
    });
  }

  return tracks;
}
