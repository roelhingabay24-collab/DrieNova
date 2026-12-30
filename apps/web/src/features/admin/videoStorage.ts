import { useQuery } from '@tanstack/react-query';
import { callFunction, db } from '@/lib/supabase';
import { MAX_UPLOAD_MB } from './uploadLimits';

const MAX_R2_MB = 1024;

export interface VideoStorage { onR2: boolean; maxMb: number; usedBytes: number; limitBytes: number }
const SUPABASE: VideoStorage = { onR2: false, maxMb: MAX_UPLOAD_MB, usedBytes: 0, limitBytes: 0 };

/** Where new videos go (ADR 0018). Until the answer arrives, or if it fails, the smaller Supabase limit applies. */
export function useVideoStorage(): VideoStorage {
  const { data } = useQuery({
    queryKey: ['admin-video-storage'],
    staleTime: 60_000,
    queryFn: async (): Promise<VideoStorage> => {
      const { data, error } = await db().rpc('admin_video_storage');
      if (error) throw error;
      const s = data as { on_r2: boolean; used_bytes: number; limit_bytes: number };
      return s.on_r2 ? { onR2: true, maxMb: MAX_R2_MB, usedBytes: s.used_bytes, limitBytes: s.limit_bytes } : SUPABASE;
    },
  });
  return data ?? SUPABASE;
}

/** The hint under a video field: what fits, and how much space is left on R2. */
export function videoHint(s: VideoStorage): string {
  if (!s.onR2) return `MP4 or WebM, up to ${s.maxMb} MB.`;
  return `MP4 or WebM, up to 1 GB. Video storage used: ${(s.usedBytes / 1e9).toFixed(1)} of ${(s.limitBytes / 1e9).toFixed(0)} GB.`;
}

function put(url: string, file: File, onProgress?: (percent: number) => void): Promise<void> {
  // XMLHttpRequest, because fetch cannot report how much has been sent.
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.floor((e.loaded / e.total) * 100)); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Cloudflare refused the upload (${xhr.status}).`)));
    xhr.onerror = () => reject(new Error('The connection was lost.'));
    xhr.send(file);
  });
}

/** Uploads one new video and returns the bucket to save with its path. Leaves nothing behind when it fails. */
export async function uploadVideo(storage: VideoStorage, supabaseBucket: 'course-media' | 'library-media', path: string, file: File, onProgress?: (percent: number) => void): Promise<string> {
  if (!storage.onR2) {
    const { error } = await db().storage.from(supabaseBucket).upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw new Error(`Video upload failed: ${error.message}`);
    return supabaseBucket;
  }
  const { url } = await callFunction<{ url: string }>('video-storage', { action: 'upload', path, size: file.size, type: file.type });
  try {
    await put(url, file, onProgress);
  } catch (e) {
    await removeMedia('r2', path).catch(() => undefined);
    throw new Error(`Video upload failed: ${(e as Error).message} Try again.`);
  }
  return 'r2';
}

/** Deletes a file that is no longer used, from whichever store holds it. Throws when it could not. */
export async function removeMedia(bucket: string, path: string): Promise<void> {
  if (bucket === 'r2') return void await callFunction('video-storage', { action: 'delete', path });
  const { error } = await db().storage.from(bucket).remove([path]);
  if (error) throw error;
}
