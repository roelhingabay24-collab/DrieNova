// Cloudflare R2 through its S3 API (ADR 0018). The keys live only in the Edge Function secrets.
import { AwsClient } from 'npm:aws4fetch@1.0.20';
import { env } from './http.ts';

let client: AwsClient | undefined;
const r2 = () => client ??= new AwsClient({ accessKeyId: env('R2_ACCESS_KEY_ID'), secretAccessKey: env('R2_SECRET_ACCESS_KEY'), service: 's3', region: 'auto' });

function objectUrl(path: string): URL {
  return new URL(`https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com/${env('R2_BUCKET')}/${path.split('/').map(encodeURIComponent).join('/')}`);
}

async function presign(method: 'GET' | 'PUT', path: string, seconds: number, headers: Record<string, string> = {}): Promise<string> {
  const url = objectUrl(path);
  url.searchParams.set('X-Amz-Expires', String(seconds));
  // allHeaders: the size and type become part of the signature, so the link accepts only that file.
  const signed = await r2().sign(new Request(url, { method, headers }), { aws: { signQuery: true, allHeaders: true } });
  return signed.url;
}

export const r2ReadUrl = (path: string, seconds: number) => presign('GET', path, seconds);

/** The link must be used within ten minutes; an upload already running may finish after that. */
export const r2UploadUrl = (path: string, size: number, type: string) => presign('PUT', path, 600, { 'content-length': String(size), 'content-type': type });

/** True when the file is gone, also when it was never there. */
export async function r2Delete(path: string): Promise<boolean> {
  const res = await r2().fetch(objectUrl(path), { method: 'DELETE' });
  await res.body?.cancel();
  return res.ok || res.status === 404;
}
