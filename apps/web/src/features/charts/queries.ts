import type { ChartSetup, ChartTimeframe, LibraryChart } from '@drienova/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { db, isConfigured } from '@/lib/supabase';

export const CHART_COLUMNS = 'id, title, symbol, timeframe, setup, note, image_path, lesson_id, trade_id, published_at, created_at, can_view_chart, lessons(id, title, chapters(courses(slug)))';
export const CHART_PAGE_SIZE = 24;

export interface ChartFilters { setup: ChartSetup | ''; symbol: string; timeframe: ChartTimeframe | '' }

/** Published charts, newest first, filtered on the server. RLS decides what is listed; can_view_chart decides the lock. */
export function useChartLibrary(filters: ChartFilters) {
  const { userId } = useAuth();
  return useInfiniteQuery({
    queryKey: ['chart-library', userId, filters],
    enabled: isConfigured && Boolean(userId),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      let query = db().from('chart_library').select(CHART_COLUMNS)
        .not('published_at', 'is', null)
        .order('published_at', { ascending: false }).order('id', { ascending: false })
        .range(pageParam * CHART_PAGE_SIZE, (pageParam + 1) * CHART_PAGE_SIZE); // one extra row tells us if there is a next page
      if (filters.setup) query = query.eq('setup', filters.setup);
      if (filters.symbol) query = query.eq('symbol', filters.symbol);
      if (filters.timeframe) query = query.eq('timeframe', filters.timeframe);
      const { data, error } = await query;
      if (error) throw error;
      const rows = data as unknown as LibraryChart[];
      return { rows: rows.slice(0, CHART_PAGE_SIZE), next: rows.length > CHART_PAGE_SIZE ? pageParam + 1 : undefined };
    },
    getNextPageParam: (last) => last.next,
  });
}

/** Symbols that have at least one chart, for the filter dropdown. */
export function useChartSymbols() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['chart-library-symbols', userId],
    enabled: isConfigured && Boolean(userId),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db().from('chart_library').select('symbol').not('published_at', 'is', null)
        .order('symbol').limit(1000);
      if (error) throw error;
      return [...new Set((data as { symbol: string }[]).map((r) => r.symbol))];
    },
  });
}

/** A readable download name, e.g. "EURUSD-1H-liquidity-sweep.webp". */
export function chartFileName(chart: Pick<LibraryChart, 'symbol' | 'timeframe' | 'title' | 'image_path'>): string {
  const ext = chart.image_path.split('.').pop()?.toLowerCase() === 'jpg' ? 'jpg' : 'webp';
  const slug = chart.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'chart';
  return `${chart.symbol.replace(/[^A-Za-z0-9]/g, '')}-${chart.timeframe}-${slug}.${ext}`;
}

/** Lesson link for a chart, when its lesson is published and readable. */
export function chartLessonHref(chart: LibraryChart): string | null {
  const slug = chart.lessons?.chapters?.courses?.slug;
  return slug && chart.lessons ? `/courses/${slug}/lessons/${chart.lessons.id}` : null;
}
