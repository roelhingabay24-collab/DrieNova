import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { db, isConfigured } from '@/lib/supabase';
import { mentorshipError } from './errors';

export const LINK_OPENS_MS = 15 * 60_000;
export const SESSION_PAGE = 10;

export interface UpcomingSession { id: string; topic: string; description: string; price_minor: number; starts_at: string; ends_at: string; seats_left: number }

export interface Booking {
  id: string; status: 'held' | 'confirmed' | 'credit'; moves: number; free_move: boolean; order_id: string;
  mentorship_sessions: { id: string; topic: string; starts_at: string; ends_at: string; cancel_reason: string | null };
  orders: { total_minor: number; status: string; expires_at: string; payment_submissions: { status: string; created_at: string }[] };
}

export interface MentorshipRequest { id: string; topic: string; starts_at: string; status: 'pending' | 'accepted' | 'declined' | 'withdrawn'; decline_reason: string | null }

/** Calls an RPC and turns its error code into plain text. */
export async function mentorshipRpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db().rpc(name, args);
  if (error) throw new Error(mentorshipError(error));
  return data as T;
}

/** Whether to show the menu item. A failed read hides it; the database decides what the member can really do. */
export function useMentorshipAvailable() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['mentorship', userId, 'available'],
    enabled: isConfigured && Boolean(userId),
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () => mentorshipRpc<boolean>('mentorship_available'),
  });
}

export function useUpcomingSessions(page: number) {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['mentorship', userId, 'sessions', page],
    queryFn: async () => {
      const rows = await mentorshipRpc<UpcomingSession[]>('list_mentorship_sessions', { p_offset: page * SESSION_PAGE, p_limit: SESSION_PAGE + 1 });
      return { rows: rows.slice(0, SESSION_PAGE), hasNext: rows.length > SESSION_PAGE };
    },
  });
}

export function useMyMentorship() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['mentorship', userId, 'mine'],
    queryFn: async () => {
      const [bookings, request] = await Promise.all([
        db().from('mentorship_bookings')
          .select('id,status,moves,free_move,order_id,mentorship_sessions(id,topic,starts_at,ends_at,cancel_reason),orders(total_minor,status,expires_at,payment_submissions(status,created_at))')
          .eq('user_id', userId!).in('status', ['held', 'confirmed', 'credit']).order('created_at', { ascending: false }).limit(50),
        db().from('mentorship_requests').select('id,topic,starts_at,status,decline_reason')
          .eq('user_id', userId!).order('created_at', { ascending: false }).limit(1),
      ]);
      if (bookings.error) throw new Error(mentorshipError(bookings.error));
      if (request.error) throw new Error(mentorshipError(request.error));
      return { bookings: bookings.data as unknown as Booking[], request: (request.data[0] ?? null) as MentorshipRequest | null };
    },
  });
}

/** The meeting link. Asked for only while it should be open, and asked again until the mentor has added it. */
export function useMeetingLink(sessionId: string, open: boolean) {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['mentorship-link', userId, sessionId],
    enabled: open,
    retry: false,
    gcTime: 0,
    refetchInterval: (query) => (query.state.data ? false : 30_000),
    queryFn: () => mentorshipRpc<string>('mentorship_link', { p_session_id: sessionId }),
  });
}

/** One member or staff action; every mentorship and payment list is refreshed afterwards. */
export function useMentorshipAction<A, R = unknown>(run: (args: A) => Promise<R>, onSuccess?: (result: R, args: A) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (result, args) => { onSuccess?.(result, args); },
    // Also after a failure: "session is full" means the list on screen is out of date.
    onSettled: () => {
      for (const key of ['mentorship', 'admin-mentorship', 'admin-payments', 'admin-overview', 'member-purchase-status']) void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

export type BookingState = 'pay' | 'review' | 'rejected' | 'confirmed' | 'credit' | 'over';

/** What the member should see for a booking. "over" is not shown: the time to pay or the session has ended. */
export function bookingState(b: Booking, now: number): BookingState {
  if (b.status === 'credit') return 'credit';
  if (b.status === 'confirmed') return new Date(b.mentorship_sessions.ends_at).getTime() > now ? 'confirmed' : 'over';
  const latest = [...b.orders.payment_submissions].sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
  if (latest?.status === 'submitted') return 'review';
  if (b.orders.status !== 'pending' || new Date(b.orders.expires_at).getTime() <= now) return 'over';
  return latest?.status === 'rejected' ? 'rejected' : 'pay';
}

/** Mirrors move_mentorship_booking, so the button only shows when the move can work. */
export function canMove(b: Booking, now: number): boolean {
  if (b.status !== 'confirmed') return false;
  const start = new Date(b.mentorship_sessions.starts_at).getTime();
  return b.free_move ? start > now : b.moves === 0 && start - now >= 24 * 3_600_000;
}
