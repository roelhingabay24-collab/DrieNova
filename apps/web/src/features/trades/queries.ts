import type { TradePost, TradeUpdate } from '@drienova/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { callFunction, db, isConfigured } from '@/lib/supabase';

export type TradeWithUpdates = TradePost & { trade_updates: TradeUpdate[] };

const PAGE = 10;
const columns = 'id, instrument, direction, timeframe, entry_price, target_prices, stop_price, rationale, chart_path, status, published_at, expires_at, created_at, trade_updates(id, trade_id, kind, outcome, notes, created_at)';

/** Member feed. RLS returns only posts inside their visibility window, and only to active members. */
export function useTradeFeed() {
  const { userId } = useAuth();
  return useInfiniteQuery({
    queryKey: ['trade-feed', userId],
    enabled: isConfigured && Boolean(userId),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await db()
        .from('trade_posts')
        .select(columns)
        .not('published_at', 'is', null)
        .gt('expires_at', new Date().toISOString())
        .order('published_at', { ascending: false })
        .range(pageParam, pageParam + PAGE - 1);
      if (error) throw error;
      const rows = data as unknown as TradeWithUpdates[];
      rows.forEach((r) => r.trade_updates.sort((a, b) => a.created_at.localeCompare(b.created_at)));
      return rows;
    },
    getNextPageParam: (last, all) => (last.length === PAGE ? all.length * PAGE : undefined),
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

export async function openSignedMedia(kind: 'lesson' | 'trade_chart' | 'video', id: string) {
  return callFunction<{ url: string; mediaType: string; expiresIn: number }>('get-signed-media', { kind, id });
}
