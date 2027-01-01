import { useQuery } from '@tanstack/react-query';
import { db, isConfigured } from '@/lib/supabase';

export const TRAILER_COLUMNS = 'id, course_id, video_path, poster_path, duration_seconds, enabled';
export interface Trailer { id: string; course_id: string | null; video_path: string; poster_path: string | null; duration_seconds: number; enabled: boolean }

/** A path starting with "/media/" ships with the website; the others are in the public trailers bucket. */
export const trailerUrl = (path: string | null) => (!path ? null : path.startsWith('/media/') ? path : db().storage.from('trailers').getPublicUrl(path).data.publicUrl);

/** The home trailer (`courseId` null) or a course's trailer. Null when there is none, or it is switched off. */
export function useTrailer(courseId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ['trailer', courseId ?? 'home'],
    enabled: isConfigured && enabled && courseId !== undefined,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const query = db().from('trailers').select(TRAILER_COLUMNS).eq('enabled', true);
      const { data, error } = await (courseId ? query.eq('course_id', courseId) : query.is('course_id', null)).limit(1);
      if (error) throw error;
      return (data as Trailer[])[0] ?? null;
    },
  });
}
