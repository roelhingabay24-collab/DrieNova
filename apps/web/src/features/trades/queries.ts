import type { TradeOutcome, TradePost, TradeUpdate } from '@drienova/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { callFunction, db, isConfigured } from '@/lib/supabase';

export type TradeWithUpdates = TradePost & { trade_updates: TradeUpdate[] };

const PAGE = 10;
const columns = 'id, instrument, direction, timeframe, entry_price, target_prices, stop_price, rationale, chart_path, status, published_at, expires_at, created_at, trade_updates(id, trade_id, kind, outcome, notes, chart_path, created_at)';

/** Member feed. RLS returns only posts inside their visibility window, and only to active members. */
export function useTradeFeed(filters: { instrument: string; since: string; outcome: TradeOutcome | '' }) {
  const { userId } = useAuth();
  return useInfiniteQuery({
    queryKey: ['trade-feed', userId, filters],
    enabled: isConfigured && Boolean(userId),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      let query = db()
        .from('trade_posts')
        .select(filters.outcome ? `${columns},matched_outcome:trade_updates!inner(id)` : columns)
        .not('published_at', 'is', null)
        .gt('expires_at', new Date().toISOString())
        .order('published_at', { ascending: false }).order('id')
        .range(pageParam, pageParam + PAGE);
      if (filters.instrument) query = query.ilike('instrument', `%${filters.instrument.replace(/[\\%_]/g, '\\$&')}%`);
      if (filters.since) query = query.gte('published_at', `${filters.since}T00:00:00+08:00`);
      if (filters.outcome) query = query.eq('matched_outcome.outcome', filters.outcome);
      const { data, error } = await query;
      if (error) throw error;
      const rows = data as unknown as TradeWithUpdates[];
      rows.forEach((r) => r.trade_updates.sort((a, b) => a.created_at.localeCompare(b.created_at)));
      return { rows: rows.slice(0, PAGE), hasMore: rows.length > PAGE };
    },
    getNextPageParam: (last, all) => (last.hasMore ? all.length * PAGE : undefined),
  });
}

export function useRecentTrades(limit = 3) {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['recent-trades', userId, limit],
    enabled: isConfigured && Boolean(userId),
    queryFn: async () => {
      const { data, error } = await db()
        .from('trade_posts').select(columns)
        .not('published_at', 'is', null)
        .gt('expires_at', new Date().toISOString())
        .order('published_at', { ascending: false }).limit(limit);
      if (error) throw error;
      return data as unknown as TradeWithUpdates[];
    },
  });
}

export async function openSignedMedia(kind: 'lesson' | 'trade_chart' | 'trade_update_chart' | 'video' | 'library_chart', id: string) {
  return callFunction<{ url: string; mediaType: string; expiresIn: number }>('get-signed-media', { kind, id });
}
