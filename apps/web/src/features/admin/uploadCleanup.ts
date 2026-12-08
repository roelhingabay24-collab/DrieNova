import { db } from '@/lib/supabase';

type Upload = { bucket: string; path: string };
const rejected = new Set(['22001', '22P02', '23502', '23503', '23505', '23514', '42501']);

/** Only use newly generated paths. An ambiguous save might have committed. */
export async function failedUploadMessage(message: string, freshFiles: Upload[], databaseCode?: string) {
  if (!freshFiles.length) return message;
  if (databaseCode !== undefined && !rejected.has(databaseCode)) {
    return `${message} Check the saved record before retrying. Its uploaded files are still available.`;
  }
  const removals = await Promise.allSettled(freshFiles.map(({ bucket, path }) => db().storage.from(bucket).remove([path])));
  return removals.some((result) => result.status === 'rejected' || Boolean(result.value.error))
    ? `${message} Storage could not clear every unused upload.`
    : message;
}
