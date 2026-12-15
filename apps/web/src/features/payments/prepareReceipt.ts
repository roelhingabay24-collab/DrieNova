import { fitWithin } from '@/features/charts/prepareChartImage';

/**
 * Receipt files: at most 1 MB, PNG, JPEG, WebP or PDF. The same limit is enforced by the
 * payment-receipts bucket and by submit_payment_proof (migration 20261214002300).
 *
 * Phone screenshots are often larger than 1 MB as PNG, so images over the limit are shrunk in the
 * browser (long side at most 2000 px, re-encoded as WebP or JPEG) instead of being refused. Text on
 * a receipt stays readable at that size. PDFs cannot be shrunk here, so a PDF over 1 MB is refused.
 * No library is used; this runs on the canvas the browser already has.
 */
export const MAX_RECEIPT_BYTES = 1024 * 1024;
export const RECEIPT_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
export const RECEIPT_MAX_SIDE = 2000;
/** Larger sources are refused before decoding, so a huge photo cannot exhaust memory on a phone. */
export const MAX_RECEIPT_SOURCE_BYTES = 20 * 1024 * 1024;

export type ReceiptPlan = { ok: false; error: string } | { ok: true; shrink: boolean };

/** Decides what to do with a picked file, without touching it. */
export function planReceipt(file: Pick<File, 'type' | 'size'>): ReceiptPlan {
  if (!RECEIPT_TYPES.includes(file.type)) return { ok: false, error: 'Use a PNG, JPEG, WebP or PDF file.' };
  if (file.size <= MAX_RECEIPT_BYTES) return { ok: true, shrink: false };
  if (file.type === 'application/pdf') return { ok: false, error: 'The PDF must be 1 MB or smaller. Upload a screenshot instead.' };
  if (file.size > MAX_RECEIPT_SOURCE_BYTES) return { ok: false, error: 'The image is too large. Upload a screenshot of the receipt.' };
  return { ok: true, shrink: true };
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Returns a file under 1 MB, shrinking images when needed. Throws a readable message when it cannot. */
export async function prepareReceipt(file: File): Promise<File> {
  const plan = planReceipt(file);
  if (!plan.ok) throw new Error(plan.error);
  if (!plan.shrink) return file;

  const bitmap = await createImageBitmap(file);
  const { width, height } = fitWithin(bitmap.width, bitmap.height, RECEIPT_MAX_SIDE);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot prepare images. Upload a smaller file.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const base = file.name.replace(/\.[^.]+$/, '') || 'receipt';
  for (const quality of [0.9, 0.82, 0.72]) {
    const webp = await encode(canvas, 'image/webp', quality);
    if (webp?.type === 'image/webp' && webp.size <= MAX_RECEIPT_BYTES) return new File([webp], `${base}.webp`, { type: 'image/webp' });
    if (webp && webp.type !== 'image/webp') break; // this browser cannot encode WebP
  }
  for (const quality of [0.88, 0.78, 0.68]) {
    const jpeg = await encode(canvas, 'image/jpeg', quality);
    if (jpeg && jpeg.size <= MAX_RECEIPT_BYTES) return new File([jpeg], `${base}.jpg`, { type: 'image/jpeg' });
  }
  throw new Error('The image is still over 1 MB after resizing. Crop it to the receipt and try again.');
}
