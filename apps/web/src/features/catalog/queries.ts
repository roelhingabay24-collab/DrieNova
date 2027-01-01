import type { Chapter, Course, Lesson, Plan } from '@drienova/shared';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { db, isConfigured } from '@/lib/supabase';

/** The catalog changes rarely, and checkout always takes its price from the database. */
const CATALOG_FRESH_MS = 5 * 60_000;

export function useCourses() {
  return useQuery({
    queryKey: ['courses'],
    staleTime: CATALOG_FRESH_MS,
    enabled: isConfigured,
    queryFn: async () => {
      const { data, error } = await db()
        .from('courses')
        .select('id, slug, title, summary, description, price_minor, currency, status, thumbnail_path, published_at, chapters(id, lessons(id, duration_seconds, is_preview, status))')
        .eq('status', 'published')
        .order('published_at', { ascending: false });
      if (error) throw error;
      return data as unknown as CourseCard[];
    },
  });
}

export type CourseOutline = Course & { chapters: (Chapter & { lessons: Lesson[] })[] };
export type CourseCard = Course & { chapters?: { id: string; lessons?: Pick<Lesson, 'id' | 'duration_seconds' | 'is_preview' | 'status'>[] }[] };

/** Lesson count, total running time and free previews, from whatever lesson rows the query returned. */
export function courseStats(chapters: CourseCard['chapters']) {
  const lessons = (chapters ?? []).flatMap((c) => c.lessons ?? []).filter((l) => !l.status || l.status === 'published');
  return {
    chapters: chapters?.length ?? 0,
    lessons: lessons.length,
    seconds: lessons.reduce((sum, l) => sum + (l.duration_seconds ?? 0), 0),
    previews: lessons.filter((l) => l.is_preview).length,
  };
}

/** "1 h 24 min" / "38 min": total running time for a course or chapter. */
export function formatRunTime(seconds: number): string | null {
  if (!seconds) return null;
  const m = Math.round(seconds / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

export function useCourse(slug: string | undefined) {
  return useQuery({
    queryKey: ['course', slug],
    staleTime: CATALOG_FRESH_MS,
    enabled: isConfigured && Boolean(slug),
    queryFn: async () => {
      const { data, error } = await db()
        .from('courses')
        .select('id, slug, title, summary, description, price_minor, currency, status, thumbnail_path, published_at, chapters(id, course_id, title, sort_order, lessons(id, chapter_id, title, summary, sort_order, is_preview, duration_seconds, status))')
        .eq('slug', slug!)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const course = data as unknown as CourseOutline;
      course.chapters.sort((a, b) => a.sort_order - b.sort_order);
      course.chapters.forEach((c) => c.lessons.sort((a, b) => a.sort_order - b.sort_order));
      return course;
    },
  });
}

export function useCourseAccess(courseId: string | undefined, userId: string | null) {
  return useQuery({
    queryKey: ['course-access', courseId, userId],
    enabled: isConfigured && Boolean(courseId),
    queryFn: async () => {
      const { data, error } = await db().rpc('my_course_access', { p_course_id: courseId });
      if (error) throw error;
      return data as { has_access: boolean; via_entitlement: boolean };
    },
  });
}

/** The price a plan has for this person right now, when a promotion lowers it. */
export interface PlanSale { total_minor: number; ends_at: string | null }
type WithSale = { price_minor: number; sale?: PlanSale | null };
/** What someone pays now. Checkout still decides the price in the database. */
export const planPrice = (p: WithSale) => p.sale?.total_minor ?? p.price_minor;
const current = (sale: PlanSale | null) => (sale && (!sale.ends_at || new Date(sale.ends_at).getTime() > Date.now()) ? sale : null);

export function usePlans() {
  const { userId } = useAuth();
  return useQuery({
    // By person: each one gets a sale price once.
    queryKey: ['plans', userId],
    staleTime: 60_000,
    // While a sale runs, an open page goes back to the normal price by itself.
    refetchInterval: (query) => (query.state.data?.some((p) => p.sale) ? 60_000 : false),
    enabled: isConfigured,
    select: (plans) => plans.map((p) => ({ ...p, sale: current(p.sale) })),
    queryFn: async () => {
      const [{ data, error }, offers] = await Promise.all([
        db().from('plans')
          .select('id,slug,name,description,price_minor,currency,duration_days,includes_trade_feed,includes_community,enabled,plan_courses(courses(id,title,status))')
          .eq('enabled', true).order('price_minor').order('id'),
        db().rpc('plan_offers'),
      ]);
      if (error) throw error;
      // Without the offers the normal prices show; the order itself still gets the sale price.
      const sales = new Map((Array.isArray(offers.data) ? offers.data as (PlanSale & { plan_id: string })[] : []).map((o) => [o.plan_id, { total_minor: o.total_minor, ends_at: o.ends_at }]));
      return (data as unknown as (Plan & { plan_courses?: { courses: { id: string; title: string; status: string } | null }[] })[]).map(({ plan_courses, ...plan }) => ({
        ...plan,
        sale: sales.get(plan.id) ?? null,
        courseTitles: (plan_courses ?? []).flatMap(({ courses }) => courses?.status === 'published' ? [courses.title] : []).sort(),
      }));
    },
  });
}

export function formatDuration(seconds: number | null): string | null {
  if (!seconds) return null;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
