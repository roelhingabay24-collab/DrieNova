import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLibrary } from '@/features/learning/queries';

const fixtures = vi.hoisted(() => ({ responses: {} as Record<string, { data: unknown; error: unknown }> }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ userId: 'fixture-member' }) }));
vi.mock('@/lib/supabase', () => ({
  isConfigured: true,
  db: () => ({ from: (table: string) => {
    const builder = {
      select: () => builder, eq: () => builder, order: () => builder,
      is: () => builder, in: () => builder, not: () => builder,
      then: (resolve: (response: unknown) => unknown) => Promise.resolve(fixtures.responses[table]).then(resolve),
    };
    return builder;
  } }),
}));
afterEach(cleanup);
function setup() {
  fixtures.responses = {
    memberships: { data: [], error: null },
    entitlements: { data: [{ ends_at: null, courses: { id: 'course', slug: 'fixture-course', title: 'Fixture course', summary: '' } }], error: null },
    lessons: { data: [
      { id: 'second', sort_order: 2, chapters: { course_id: 'course', sort_order: 1 } },
      { id: 'first', sort_order: 1, chapters: { course_id: 'course', sort_order: 1 } },
    ], error: null },
    lesson_progress: { data: [{ lesson_id: 'first', completed_at: '2026-01-01T00:00:00Z' }], error: null },
  };
}
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(useLibrary, { wrapper });
}
describe('member library secondary reads', () => {
  it.each(['lessons', 'lesson_progress'])('exposes %s failure instead of successful zero progress', async (table) => {
    setup();
    const error = { message: 'fixture read denied', code: '42501' };
    fixtures.responses[table] = { data: null, error };
    const { result } = mount();
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.isError).toBe(true);
    expect(result.current.error).toEqual(error);
    expect(result.current.data).toBeUndefined();
  });
  it('preserves lesson order, totals, completion and next lesson on success', async () => {
    setup();
    const { result } = mount();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toMatchObject([{ id: 'course', source: 'purchase', lessonCount: 2, completed: 1, nextLessonId: 'second' }]);
  });
  it('keeps a genuine empty library successful', async () => {
    setup();
    fixtures.responses.entitlements = { data: [], error: null };
    const { result } = mount();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([]);
  });
  it('keeps genuinely empty lesson and progress reads successful', async () => {
    setup();
    fixtures.responses.lessons = { data: [], error: null };
    fixtures.responses.lesson_progress = { data: [], error: null };
    const { result } = mount();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toMatchObject([{ lessonCount: 0, completed: 0, nextLessonId: null }]);
  });
});
