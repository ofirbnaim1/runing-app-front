import { t } from '../i18n/i18n.ts';

// Profile photo pipeline: pick -> validate -> downscale -> crop to a square -> encode a small JPEG.
// The backend accepts only image/jpeg|png|webp up to 2 MB (UserProfileImageUploadService), so the
// client always uploads its own re-encoded JPEG instead of the raw phone photo.

/** Largest original we are willing to decode (phones produce 3-12 MB; this leaves room for big PNGs). */
export const PROFILE_IMAGE_MAX_PICK_BYTES = 40 * 1024 * 1024;
/** What we upload must stay safely under the backend limit of 2 MB. */
export const PROFILE_IMAGE_MAX_UPLOAD_BYTES = 1_800_000;
/** Side of the square we upload. 512 is sharp on every avatar size and encodes to well under 200 KB. */
export const PROFILE_IMAGE_OUTPUT_SIZE = 512;
/** The decoded photo is downscaled so its longest side is at most this before it is shown or cropped. */
export const PROFILE_IMAGE_WORKING_MAX_SIDE = 2048;
export const PROFILE_IMAGE_MAX_ZOOM = 4;
/** accept= for the file input. Leaving HEIC out makes iOS convert camera-roll photos to JPEG itself. */
export const PROFILE_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';

const READABLE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/heic', 'image/heif']);
const READABLE_EXTENSION = /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i;

/** Hebrew message when the picked file cannot be used at all, or '' when decoding should be attempted. */
export function validatePickedImage(file: { name?: string; type?: string; size: number } | null | undefined): string {
  if (!file) return t('Choose an image file.');
  if (file.size <= 0) return t('The selected file is empty.');
  const type = (file.type || '').toLowerCase();
  // iOS and some Android pickers hand over files with an empty type; the extension decides then.
  const knownType = type ? READABLE_TYPES.has(type) : READABLE_EXTENSION.test(file.name || '');
  if (!knownType) return t('Choose a photo (JPEG, PNG or WEBP).');
  if (file.size > PROFILE_IMAGE_MAX_PICK_BYTES) return t('The photo is too large. Choose a photo under 40 MB.');
  return '';
}

export type Size = { width: number; height: number };
export type Point = { x: number; y: number };

/** Scale that fits the whole photo inside `maxSide` (never above 1: small photos are not enlarged). */
export function workingScale(size: Size, maxSide = PROFILE_IMAGE_WORKING_MAX_SIDE): number {
  const longest = Math.max(size.width, size.height);
  if (!(longest > 0)) return 1;
  return Math.min(1, maxSide / longest);
}

export function workingSize(size: Size, maxSide = PROFILE_IMAGE_WORKING_MAX_SIDE): Size {
  const scale = workingScale(size, maxSide);
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
}

/** Pixels-per-source-pixel at which the photo exactly covers the square viewport (zoom 1). */
export function coverScale(image: Size, viewport: number): number {
  const shortest = Math.min(image.width, image.height);
  return shortest > 0 ? viewport / shortest : 1;
}

export function clampZoom(zoom: number, max = PROFILE_IMAGE_MAX_ZOOM): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(max, Math.max(1, zoom));
}

/**
 * Keeps the photo covering the viewport: `offset` is where the photo top-left corner sits inside the
 * viewport, so it can never be positive and never leave the far edge uncovered.
 */
export function clampOffset(offset: Point, image: Size, viewport: number, scale: number): Point {
  const minX = Math.min(0, viewport - image.width * scale);
  const minY = Math.min(0, viewport - image.height * scale);
  return { x: Math.min(0, Math.max(minX, offset.x)), y: Math.min(0, Math.max(minY, offset.y)) };
}

/** Offset that centres the photo in the viewport at the given scale. */
export function centeredOffset(image: Size, viewport: number, scale: number): Point {
  return clampOffset({ x: (viewport - image.width * scale) / 2, y: (viewport - image.height * scale) / 2 }, image, viewport, scale);
}

/** Changes the zoom while keeping the photo point under `focus` (viewport coordinates) where it is. */
export function zoomAround(offset: Point, oldScale: number, newScale: number, focus: Point, image: Size, viewport: number): Point {
  const ratio = oldScale > 0 ? newScale / oldScale : 1;
  const next = { x: focus.x - (focus.x - offset.x) * ratio, y: focus.y - (focus.y - offset.y) * ratio };
  return clampOffset(next, image, viewport, newScale);
}

/** The square of the source photo that is visible in the viewport (what the preview shows). */
export function cropSourceRect(offset: Point, viewport: number, scale: number): { sx: number; sy: number; side: number } {
  return { sx: -offset.x / scale, sy: -offset.y / scale, side: viewport / scale };
}

/** Output side: the configured size, but never larger than the source pixels (no upscaling blur). */
export function outputSide(sourceSide: number, target = PROFILE_IMAGE_OUTPUT_SIZE): number {
  return Math.max(1, Math.min(target, Math.floor(sourceSide)));
}

/** Distance between two touch points, for pinch zoom. */
export function pinchDistance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Encodes with decreasing JPEG quality until the result fits `limit`; returns the first fitting blob,
 * or the smallest one produced when nothing fits (the caller reports an error then).
 */
export async function encodeUnderLimit<T extends { size: number }>(
  encode: (quality: number) => Promise<T | null>,
  limit = PROFILE_IMAGE_MAX_UPLOAD_BYTES,
  qualities: readonly number[] = [0.9, 0.8, 0.7, 0.55, 0.4],
): Promise<{ blob: T | null; fits: boolean }> {
  let smallest: T | null = null;
  for (const quality of qualities) {
    const blob = await encode(quality);
    if (!blob) continue;
    if (!smallest || blob.size < smallest.size) smallest = blob;
    if (blob.size <= limit) return { blob, fits: true };
  }
  return { blob: smallest, fits: false };
}
