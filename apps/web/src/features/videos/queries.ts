import type { Video } from '@drienova/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { db, isConfigured } from '@/lib/supabase';

export const VIDEO_COLUMNS = 'id, title, description, category, access, course_id, object_path, thumbnail_path, duration_seconds, publish_at, expires_at, created_at, can_watch, courses(slug, title)';

export interface Progress { video_id: string; position_seconds: number; completed_at: string | null; updated_at: string }

export class VideoLibraryReadError extends Error {
  constructor(readonly status: number) {
    super('The video library could not be loaded.');
  }
}

/** Published, unexpired videos (RLS); each says whether the current member can watch it. */
export function useVideos() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['videos', userId],
    enabled: isConfigured && Boolean(userId),
    refetchOnWindowFocus: true, // a video added meanwhile shows when the member comes back to the tab
    queryFn: async () => {
      const { data, error, status } = await db().from('videos').select(VIDEO_COLUMNS)
        .not('publish_at', 'is', null).order('publish_at', { ascending: false }).limit(500);
      if (error) throw new VideoLibraryReadError(status);
      return data as unknown as Video[];
    },
  });
}

export function useVideoProgress() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['video-progress', userId],
    enabled: isConfigured && Boolean(userId),
    queryFn: async () => {
      const { data, error } = await db().from('video_progress').select('video_id, position_seconds, completed_at, updated_at')
        .eq('user_id', userId!).order('updated_at', { ascending: false }).limit(500);
      if (error) throw error;
      return new Map((data as Progress[]).map((p) => [p.video_id, p]));
    },
  });
}

export function useBookmarks() {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const key = ['video-bookmarks', userId];
  const query = useQuery({
    queryKey: key,
    enabled: isConfigured && Boolean(userId),
    queryFn: async () => {
      const { data, error } = await db().from('video_bookmarks').select('video_id').eq('user_id', userId!);
      if (error) throw error;
      return new Set((data as { video_id: string }[]).map((b) => b.video_id));
    },
  });
  const toggle = useMutation({
    mutationFn: async (videoId: string) => {
      const saved = query.data?.has(videoId);
      const { error } = saved
        ? await db().from('video_bookmarks').delete().eq('user_id', userId!).eq('video_id', videoId)
        : await db().from('video_bookmarks').insert({ user_id: userId, video_id: videoId });
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
  return { saved: query.data ?? new Set<string>(), toggle };
}

/** Saves the resume position. Completion is recorded once 95% has been watched. */
export async function saveProgress(userId: string, videoId: string, position: number, duration: number) {
  const done = duration > 0 && position >= duration * 0.95;
  const row = { user_id: userId, video_id: videoId, position_seconds: Math.floor(done ? 0 : position), ...(done ? { completed_at: new Date().toISOString() } : {}) };
  await db().from('video_progress').upsert(row, { onConflict: 'user_id,video_id' });
}

export const thumbUrl = (path: string | null) => (path ? db().storage.from('public-assets').getPublicUrl(path).data.publicUrl : null);
