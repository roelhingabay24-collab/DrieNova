import type { Video } from '@drienova/shared';
import { describe, expect, it } from 'vitest';
import { courseToContinue, newVideos } from '@/features/learning/home';
import { timeLeft } from '@/features/qa/queries';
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

describe('new videos on Home', () => {
  const NOW = Date.parse('2027-01-02T12:00:00Z');
  const at = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();
  const v = (id: string, hours: number, can_watch = true) => ({ id, title: id, can_watch, publish_at: at(hours) }) as Video;
  const seen = new Map([['b', { video_id: 'b', position_seconds: 0, completed_at: at(1), updated_at: at(1) }], ['c', { video_id: 'c', position_seconds: 9, completed_at: null, updated_at: at(1) }]]);
  const keys = (input: Omit<Parameters<typeof newVideos>[0], 'now'>) => newVideos({ ...input, now: NOW }).map((x) => x.key);

  it('shows a member the older ones left to watch, and stops at four', () => {
    expect(keys({ member: true, progress: seen, videos: [v('locked', 30, false), v('a', 31), v('b', 32), v('c', 33), v('d', 34), v('e', 35), v('f', 36)] })).toEqual(['a', 'c', 'd', 'e']);
  });
  it('shows locked ones to someone without a membership', () => {
    expect(keys({ member: false, videos: [v('locked', 30, false), v('a', 31)] })).toEqual(['locked', 'a']);
  });
  it('always shows everything from the last 24 hours, newest first', () => {
    expect(keys({ member: true, progress: seen, videos: ['1', '2', '3', '4', '5'].map((id, i) => v(id, i + 1, id !== '2')).concat(v('b', 23), v('old', 25)) })).toEqual(['1', '2', '3', '4', '5', 'b']);
  });
  it('adds new lessons of a course once, even when the same video is in the library', () => {
    const lesson = (id: string, title: string, hours: number) => ({ id, title, duration_seconds: 60, published_at: at(hours), course: { slug: 'risk', title: 'Risk First' } });
    const list = newVideos({ now: NOW, member: true, videos: [v('Same title', 3)], lessons: [lesson('l1', 'Stops', 2), lesson('l2', 'same title ', 1), lesson('l3', 'Old', 30)] });
    expect(list.map((x) => x.key)).toEqual(['l1', 'Same title']);
    expect(list[0]).toMatchObject({ to: '/courses/risk/lessons/l1', course: 'Risk First' });
  });
});

it('shows time left in plain words', () => {
  const now = Date.parse('2027-01-02T12:00:00Z');
  expect(['2027-01-02T18:20:00Z', '2027-01-02T14:00:00Z', '2027-01-02T12:03:30Z', '2027-01-02T12:00:00Z'].map((t) => timeLeft(t, now))).toEqual(['6 h 20 min left', '2 h left', '4 min left', 'Closed']);
});
