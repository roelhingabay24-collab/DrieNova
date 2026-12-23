import { useQuery } from '@tanstack/react-query';
import { db } from '@/lib/supabase';

export type WorkQueue = Partial<Record<'reviews' | 'requests' | 'expiring_setups' | 'reports' | 'pending_orders' | 'courses' | 'trades' | 'revenue' | 'orders', number>>;

/** Counts for the overview, the sidebar and the page tabs: one shared read, checked in Postgres. */
export function useWorkQueue() {
  return useQuery({
    queryKey: ['admin-overview'],
    queryFn: async () => {
      const { data, error } = await db().rpc('admin_work_queue');
      if (error || !data) throw new Error('Work queue figures could not be loaded.');
      return data as WorkQueue;
    },
  });
}
