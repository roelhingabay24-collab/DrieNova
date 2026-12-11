import { summarizeMembership, type Course, type MembershipPeriod } from '@drienova/shared';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { db, isConfigured } from '@/lib/supabase';

export interface MembershipRow extends MembershipPeriod {
  id: string;
  plan_id: string;
  plans: { name: string; includes_trade_feed: boolean; includes_community: boolean; plan_courses: { courses: Course | null }[] } | null;
}

export function useMemberships() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['memberships', userId],
    enabled: isConfigured && Boolean(userId),
    queryFn: async () => {
      const { data, error } = await db()
        .from('memberships')
        .select('id, plan_id, starts_at, ends_at, revoked_at, plans(name, includes_trade_feed, includes_community, plan_courses(courses(id, slug, title, summary, price_minor, status)))')
        .eq('user_id', userId!)
        .order('starts_at', { ascending: false });
      if (error) throw error;
      const rows = data as unknown as MembershipRow[];
      return { rows, summary: summarizeMembership(rows) };
    },
  });
}

export interface LibraryCourse extends Pick<Course, 'id' | 'slug' | 'title' | 'summary'> {
  source: 'purchase' | 'membership';
  lessonCount: number;
  completed: number;
  /** First incomplete published lesson (or first lesson if all complete) for Coursera-style one-click resume. */
  nextLessonId: string | null;
}

/** Courses the member can open: owned (entitlements) plus those included in an active membership. */
export function useLibrary() {
  const { userId } = useAuth();
  const memberships = useMemberships();
  return useQuery({
    queryKey: ['library', userId, memberships.data?.summary.activeUntil],
    enabled: isConfigured && Boolean(userId) && memberships.isSuccess,
    queryFn: async () => {
      const now = Date.now();
      const { data: ents, error } = await db()
        .from('entitlements')
        .select('course_id, revoked_at, ends_at, courses(id, slug, title, summary)')
        .eq('user_id', userId!)
        .is('revoked_at', null);
      if (error) throw error;

      const byId = new Map<string, LibraryCourse>();
      for (const e of ents as unknown as { ends_at: string | null; courses: Course | null }[]) {
        if (!e.courses || (e.ends_at && new Date(e.ends_at).getTime() <= now)) continue;
        byId.set(e.courses.id, { ...e.courses, source: 'purchase', lessonCount: 0, completed: 0, nextLessonId: null });
      }
      for (const m of memberships.data?.rows ?? []) {
        const live = !m.revoked_at && new Date(m.starts_at).getTime() <= now && new Date(m.ends_at).getTime() > now;
        if (!live) continue;
        for (const pc of m.plans?.plan_courses ?? []) {
          if (pc.courses && pc.courses.status === 'published' && !byId.has(pc.courses.id)) {
            byId.set(pc.courses.id, { ...pc.courses, source: 'membership', lessonCount: 0, completed: 0, nextLessonId: null });
          }
        }
      }
      const ids = [...byId.keys()];
      if (ids.length) {
        const [{ data: lessons, error: lessonsError }, { data: progress, error: progressError }] = await Promise.all([
          db().from('lessons').select('id, sort_order, chapters!inner(course_id, sort_order)').in('chapters.course_id', ids).eq('status', 'published'),
          db().from('lesson_progress').select('lesson_id, completed_at').eq('user_id', userId!).not('completed_at', 'is', null),
        ]);
        if (lessonsError) throw lessonsError;
        if (progressError) throw progressError;
        const done = new Set((progress ?? []).map((p) => p.lesson_id as string));
        const ordered = [...((lessons ?? []) as unknown as { id: string; sort_order?: number; chapters: { course_id: string; sort_order?: number } }[])]
          .sort((a, b) => (a.chapters.sort_order ?? 0) - (b.chapters.sort_order ?? 0) || (a.sort_order ?? 0) - (b.sort_order ?? 0));
        const firstByCourse = new Map<string, string>();
        for (const l of ordered) {
          const c = byId.get(l.chapters.course_id);
          if (!c) continue;
          if (!firstByCourse.has(c.id)) firstByCourse.set(c.id, l.id);
          c.lessonCount++;
          if (done.has(l.id)) {
            c.completed++;
          } else if (!c.nextLessonId) {
            c.nextLessonId = l.id;
          }
        }
        for (const c of byId.values()) {
          if (!c.nextLessonId) c.nextLessonId = firstByCourse.get(c.id) ?? null;
        }
      }
      return [...byId.values()];
    },
  });
}
