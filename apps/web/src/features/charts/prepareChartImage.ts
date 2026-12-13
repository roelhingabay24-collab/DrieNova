/**
 * Prepares a chart for the library in the admin's browser (free, no server processing):
 * shrinks it to at most 2000 px wide or tall, stamps a small "DrieNova · Education only"
 * watermark in the bottom-right corner, and re-encodes it under the 2 MB bucket cap.
 */
export const MAX_CHART_SIDE = 2000;
export const MAX_CHART_BYTES = 2 * 1024 * 1024;
export const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
export const CHART_WATERMARK = 'DrieNova · Education only';
export const CHART_SOURCE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** Scales width and height down (never up) so the longer side is at most `max`. */
export function fitWithin(width: number, height: number, max = MAX_CHART_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Returns a message when the picked file cannot be used, otherwise null. */
export function chartSourceError(file: Pick<File, 'type' | 'size'>): string | null {
  if (!CHART_SOURCE_TYPES.includes(file.type)) return 'Use a PNG, JPEG or WebP image.';
  if (file.size > MAX_SOURCE_BYTES) return 'Use an image under 15 MB.';
  return null;
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function drawWatermark(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const size = Math.max(12, Math.round(Math.min(width, height) * 0.022));
  const pad = Math.round(size * 0.6);
  const margin = Math.round(size * 0.9);
  ctx.font = `600 ${size}px Inter, "Segoe UI", system-ui, sans-serif`;
  const textWidth = ctx.measureText(CHART_WATERMARK).width;
  const boxW = textWidth + pad * 2;
  const boxH = size + pad * 1.4;
  const x = width - boxW - margin;
  const y = height - boxH - margin;
  ctx.fillStyle = 'rgba(8, 12, 20, 0.55)';
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, Math.round(size * 0.4));
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.textBaseline = 'middle';
  ctx.fillText(CHART_WATERMARK, x + pad, y + boxH / 2);
}

export interface PreparedChart { blob: Blob; extension: 'webp' | 'jpg'; width: number; height: number }

export async function prepareChartImage(file: File): Promise<PreparedChart> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot prepare images.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  drawWatermark(ctx, width, height);

  // WebP keeps chart text sharp at small sizes; browsers that cannot encode it return PNG, so fall back to JPEG.
  for (const quality of [0.92, 0.85, 0.75, 0.65]) {
    const webp = await encode(canvas, 'image/webp', quality);
    if (webp?.type === 'image/webp' && webp.size <= MAX_CHART_BYTES) return { blob: webp, extension: 'webp', width, height };
    if (webp && webp.type !== 'image/webp') break;
  }
  for (const quality of [0.9, 0.8, 0.7, 0.6]) {
    const jpeg = await encode(canvas, 'image/jpeg', quality);
    if (jpeg && jpeg.size <= MAX_CHART_BYTES) return { blob: jpeg, extension: 'jpg', width, height };
  }
  throw new Error('The image is still over 2 MB after resizing. Crop it and try again.');
}
