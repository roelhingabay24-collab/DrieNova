/**
 * Supabase refuses any single file over 50 MB on the Free plan, whatever the bucket's own limit says.
 * After moving to a paid plan, raise the limit in Storage settings first, then here and in
 * scripts/compress-video.mjs. The buckets themselves allow 200 MB (community-media: 100 MB).
 */
export const MAX_UPLOAD_MB = 50;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

/** Null when the file fits; otherwise what is wrong and how to fix it. */
export function uploadSizeError(file: { size: number; type: string }, maxMb = MAX_UPLOAD_MB): string | null {
  if (file.size <= maxMb * 1024 * 1024) return null;
  // Rounded up, so a file just over the limit never reads as "50.0 MB".
  const size = (Math.ceil((file.size / 1048576) * 10) / 10).toFixed(1);
  const fix = file.type.startsWith('video/') ? 'Compress it first with "npm run video:compress", then upload the smaller copy.' : 'Make it smaller, then try again.';
  return `This file is ${size} MB. The limit is ${maxMb} MB. ${fix}`;
}
