import type { Order } from '@drienova/shared';
import { useQuery } from '@tanstack/react-query';
import { readPage } from '@/components/ui/pages';
import { useAuth } from '@/lib/auth';
import { db, isConfigured } from '@/lib/supabase';

export type MemberOrder = Pick<Order, 'id' | 'status' | 'total_minor' | 'discount_minor' | 'created_at'> & {
  provider: string;
  order_items: { title_snapshot: string }[];
  payment_submissions: { status: string; created_at: string }[];
};

const tones = { paid: 'long', pending: 'warn', failed: 'short', expired: 'neutral', cancelled: 'neutral', refunded: 'neutral', disputed: 'short' } as const;

export function memberPaymentState(order: MemberOrder): { label: string; tone: (typeof tones)[keyof typeof tones]; action: string } {
  if (order.status === 'pending' && order.provider === 'manual') {
    const latest = [...(order.payment_submissions ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (latest?.status === 'submitted') return { label: 'Under review', tone: 'warn', action: 'View payment' };
    if (latest?.status === 'rejected') return { label: 'Needs new proof', tone: 'short', action: 'Review and resubmit' };
    return { label: 'Awaiting payment', tone: 'warn', action: 'Continue payment' };
  }
  return { label: order.status[0]!.toUpperCase() + order.status.slice(1), tone: tones[order.status], action: 'View payment' };
}

export function useMemberOrders({ page = 0, size = 15, pendingOnly = false } = {}) {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['member-purchase-status', userId, pendingOnly, page, size],
    enabled: isConfigured && Boolean(userId),
    queryFn: async () => {
      let query = db().from('orders')
        .select('id,status,provider,discount_minor,total_minor,created_at,order_items(title_snapshot),payment_submissions(status,created_at)', { count: 'exact' })
        .eq('user_id', userId!).order('created_at', { ascending: false }).order('id').range(page * size, (page + 1) * size);
      if (pendingOnly) query = query.eq('status', 'pending').eq('provider', 'manual');
      const rows = readPage<MemberOrder>(await query);
      return { rows: rows.slice(0, size), hasNext: rows.length > size, total: rows.total };
    },
  });
}
