import type { Video } from '@drienova/shared';
import { describe, expect, it } from 'vitest';
import { courseToContinue, newVideos } from '@/features/learning/home';
import type { LibraryCourse } from '@/features/learning/queries';

const course = (id: string, completed: number, lessonCount: number, lastActivity: string | null = null): LibraryCourse =>
  ({ id, slug: id, title: id, summary: '', source: 'purchase', completed, lessonCount, nextLessonId: null, lastActivity });

describe('course to continue', () => {
  it('prefers the unfinished course watched last', () => {
    expect(courseToContinue([course('new', 0, 3), course('old', 1, 3, '2026-01-01'), course('latest', 1, 3, '2026-02-01'), course('done', 3, 3, '2026-03-01')])?.id).toBe('latest');
  });
  it('falls back to the first unstarted, then to a finished course, then to nothing', () => {
    expect(courseToContinue([course('done', 2, 2, '2026-03-01'), course('a', 0, 2), course('b', 0, 2)])?.id).toBe('a');
    expect(courseToContinue([course('empty', 0, 0), course('done', 2, 2, '2026-03-01')])?.id).toBe('done');
    expect(courseToContinue([])).toBeUndefined();
  });
});

it('new videos skips locked and finished ones and stops at three', () => {
  const v = (id: string, can_watch = true) => ({ id, can_watch }) as Video;
  const seen = new Map([['b', { video_id: 'b', position_seconds: 0, completed_at: '2026-01-01', updated_at: '2026-01-01' }], ['c', { video_id: 'c', position_seconds: 9, completed_at: null, updated_at: '2026-01-01' }]]);
  expect(newVideos([v('locked', false), v('a'), v('b'), v('c'), v('d'), v('e')], seen).map((x) => x.id)).toEqual(['a', 'c', 'd']);
});
