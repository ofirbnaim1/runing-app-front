// Canvas side of the coach's athlete screenshot: an optional phone bezel around the capture, and encoding
// to WebP (JPEG where the browser cannot encode WebP, e.g. Safari) under the server's 3 MB limit.
import {
  SCREENSHOT_QUALITIES,
  nextScreenshotAttempt,
  phoneFrameGeometry,
} from '../utils/screenshotImage.ts';

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

/** The screen inside a dark titanium-like bezel with the dynamic island; the corners stay transparent. */
export function drawPhoneFrame(screen: HTMLCanvasElement): HTMLCanvasElement {
  const geometry = phoneFrameGeometry(screen.width, screen.height);
  const out = document.createElement('canvas');
  out.width = geometry.width;
  out.height = geometry.height;
  const context = out.getContext('2d');
  if (!context) return screen;

  const body = context.createLinearGradient(0, 0, geometry.width, geometry.height);
  body.addColorStop(0, '#3a3f49');
  body.addColorStop(0.45, '#1b1e24');
  body.addColorStop(1, '#2c3038');
  roundedRect(context, 0, 0, geometry.width, geometry.height, geometry.outerRadius);
  context.fillStyle = body;
  context.fill();
  // A hairline highlight on the rim gives the bezel its depth.
  context.lineWidth = Math.max(1, geometry.bezel / 7);
  context.strokeStyle = 'rgba(255,255,255,0.18)';
  roundedRect(context, context.lineWidth / 2, context.lineWidth / 2, geometry.width - context.lineWidth, geometry.height - context.lineWidth, geometry.outerRadius);
  context.stroke();

  context.save();
  roundedRect(context, geometry.bezel, geometry.bezel, screen.width, screen.height + geometry.statusBar, geometry.innerRadius);
  context.clip();
  if (geometry.statusBar > 0) {
    // The status bar takes the colour of the app's own top edge, so it reads as part of the screen.
    const sample = screen.getContext('2d')?.getImageData(Math.floor(screen.width / 2), 0, 1, 1).data;
    context.fillStyle = sample ? `rgb(${sample[0]}, ${sample[1]}, ${sample[2]})` : '#0b0d12';
    context.fillRect(geometry.bezel, geometry.bezel, screen.width, geometry.statusBar);
  }
  context.drawImage(screen, geometry.bezel, geometry.bezel + geometry.statusBar);
  context.restore();

  if (geometry.island) {
    const { x, y, width, height } = geometry.island;
    roundedRect(context, x, y, width, height, height / 2);
    context.fillStyle = '#000';
    context.fill();
  }
  return out;
}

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
  // JPEG has no alpha: paint the frame's transparent corners white-free (dark) before encoding.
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
