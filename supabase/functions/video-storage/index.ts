// POST /functions/v1/video-storage  { action: 'upload', path, size, type } | { action: 'delete', path }
// Staff only. The database decides, running as the caller (admin role, two-step verification, storage limit);
// only then does this function sign an upload link or delete a file on Cloudflare R2.
import { json, log, preflight, readJson } from '../_shared/http.ts';
import { withinLimit } from '../_shared/limit.ts';
import { r2Delete, r2UploadUrl } from '../_shared/r2.ts';
import { callerClient, serviceClient } from '../_shared/supabase.ts';

const TYPES: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm' };
const REFUSED: Record<string, [number, string]> = {
  forbidden: [403, 'You do not have permission to do that.'],
  r2_off: [409, 'Uploads to Cloudflare R2 are switched off. Refresh the page and try again.'],
  r2_full: [409, 'There is not enough free video storage left. Delete videos you no longer need, then try again.'],
  r2_file_too_large: [400, 'This video is too large. The limit is 1 GB.'],
};

async function removeFile(path: string): Promise<boolean> {
  if (!(await r2Delete(path))) return false;
  const { error } = await serviceClient().from('r2_files').delete().eq('path', path);
  return !error;
}

/** Clears a few uploads that were never saved or were replaced, so they stop using space. */
async function clean(): Promise<void> {
  const { data } = await serviceClient().rpc('unused_r2_files');
  for (const path of (data ?? []) as string[]) {
    if (!(await removeFile(path))) log('r2_clean_failed');
  }
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json(req, 405, { error: 'method_not_allowed' });
  let body: Record<string, unknown>;
  try {
    body = await readJson(req, 1024);
  } catch {
    return json(req, 400, { error: 'invalid_request' });
  }
  const { action, path, size, type } = body;
  if (typeof path !== 'string' || path.length > 300) return json(req, 400, { error: 'invalid_request' });
  if (!(await withinLimit(serviceClient(), req, 'video-storage', 60, 600))) {
    return json(req, 429, { error: 'rate_limited', message: 'Too many uploads at once. Wait a few minutes, then try again.' }, { 'Retry-After': '600' });
  }
  const caller = callerClient(req);
  const refuse = (message: string) => {
    const code = Object.keys(REFUSED).find((c) => message.includes(c));
    if (!code) log('video_storage_refused', { action: String(action) });
    const [status, text] = code ? REFUSED[code]! : [400, 'The video could not be stored. Try again.'];
    return json(req, status, { error: code ?? 'refused', message: text });
  };

  try {
    if (action === 'upload') {
      if (typeof size !== 'number' || !Number.isInteger(size) || typeof type !== 'string' || TYPES[path.split('.').pop() ?? ''] !== type) {
        return json(req, 400, { error: 'invalid_request' });
      }
      const { error } = await caller.rpc('admin_reserve_r2_file', { p_path: path, p_size_bytes: size });
      if (error) {
        // Free the space of abandoned files, then try once more.
        if (!error.message.includes('r2_full')) return refuse(error.message);
        await clean();
        const again = await caller.rpc('admin_reserve_r2_file', { p_path: path, p_size_bytes: size });
        if (again.error) return refuse(again.error.message);
      }
      return json(req, 200, { url: await r2UploadUrl(path, size, type) });
    }
    if (action === 'delete') {
      const { data, error } = await caller.rpc('admin_r2_deletable', { p_path: path });
      if (error) return refuse(error.message);
      if (data !== true) return json(req, 409, { error: 'file_in_use', message: 'That file is still used, or was already deleted.' });
      const done = await removeFile(path);
      if (done) await clean();
      return done ? json(req, 200, { deleted: true }) : json(req, 502, { error: 'delete_failed', message: 'Cloudflare did not delete the file. It is tried again later.' });
    }
  } catch (e) {
    log('video_storage_failed', { action: String(action), reason: e instanceof Error ? e.message.slice(0, 80) : 'unknown' });
    return json(req, 500, { error: 'storage_unavailable', message: 'Video storage is not available right now. Try again later.' });
  }
  return json(req, 400, { error: 'invalid_request' });
});
