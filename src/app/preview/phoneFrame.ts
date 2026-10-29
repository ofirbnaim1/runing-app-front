// Encoding for the coach's capture attached to a message: WebP (JPEG where the browser cannot encode WebP,
// e.g. Safari) under the server's 3 MB limit.
import { SCREENSHOT_QUALITIES, nextScreenshotAttempt } from '../utils/screenshotImage.ts';

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function scaled(canvas: HTMLCanvasElement, scale: number): HTMLCanvasElement {
  if (scale >= 0.999) return canvas;
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(canvas.width * scale));
  out.height = Math.max(1, Math.round(canvas.height * scale));
  const context = out.getContext('2d');
  if (!context) return canvas;
  context.imageSmoothingQuality = 'high';
  context.drawImage(canvas, 0, 0, out.width, out.height);
  return out;
}

/** Smallest good-looking encoding that fits the upload limit. */
export async function encodeScreenshot(canvas: HTMLCanvasElement): Promise<Blob> {
  const probe = await toBlob(canvas, 'image/webp', SCREENSHOT_QUALITIES[0]);
  const type = probe?.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  let attempt: { quality: number; scale: number } | null = { quality: SCREENSHOT_QUALITIES[0], scale: 1 };
  let blob = type === 'image/webp' ? probe : null;
  let source = canvas;
  // JPEG has no alpha: paint any transparent pixels dark before encoding.
  if (type === 'image/jpeg') source = flatten(canvas);
  while (attempt) {
    if (!blob) blob = await toBlob(scaled(source, attempt.scale), type, attempt.quality);
    if (!blob) throw new Error('Could not encode the screenshot.');
    const next = nextScreenshotAttempt(attempt.quality, blob.size, attempt.scale);
    if (!next) return blob;
    attempt = next;
    blob = null;
  }
  throw new Error('Could not encode the screenshot.');
}

function flatten(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const context = out.getContext('2d');
  if (!context) return canvas;
  context.fillStyle = '#0b0d12';
  context.fillRect(0, 0, out.width, out.height);
  context.drawImage(canvas, 0, 0);
  return out;
}
