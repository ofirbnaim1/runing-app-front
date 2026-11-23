// Pure helpers for the coach's capture attached to a message: the encode budget and the file name.
// Kept free of DOM so they run under node --test; the canvas work lives in preview/phoneFrame.ts.

import { appName } from '../brand.ts';

/** Server limit (WorkoutCommentLimits.ImageMaxBytes) — stay under it with a small margin. */
export const SCREENSHOT_MAX_BYTES = 3 * 1024 * 1024;
export const SCREENSHOT_TARGET_BYTES = SCREENSHOT_MAX_BYTES - 64 * 1024;

/** Encoder qualities tried in order until the image fits the budget. */
export const SCREENSHOT_QUALITIES = [0.9, 0.82, 0.74, 0.66, 0.56, 0.46];

/** Next encode attempt after one that came out `bytes` big at `quality`; null when out of options. */
export function nextScreenshotAttempt(
  quality: number,
  bytes: number,
  scale: number,
): { quality: number; scale: number } | null {
  if (bytes <= SCREENSHOT_TARGET_BYTES) return null;
  const index = SCREENSHOT_QUALITIES.indexOf(quality);
  if (index >= 0 && index < SCREENSHOT_QUALITIES.length - 1) return { quality: SCREENSHOT_QUALITIES[index + 1], scale };
  // Lowest quality and still too big (a very long whole-scroll capture): shrink the pixels instead.
  const nextScale = scale * Math.max(0.5, Math.sqrt(SCREENSHOT_TARGET_BYTES / bytes) * 0.95);
  if (nextScale < 0.2) return null;
  return { quality: SCREENSHOT_QUALITIES[SCREENSHOT_QUALITIES.length - 1], scale: nextScale };
}

export function screenshotExtension(contentType: string): string {
  if (contentType === 'image/webp') return 'webp';
  if (contentType === 'image/png') return 'png';
  return 'jpg';
}

const slugOf = (text: string) => text.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');

/** Download name: the app's name, the athlete and the time, e.g. "ofir-s-running-club-noa-2026-10-25-0712.webp". */
export function screenshotFileName(athleteName: string, now: Date, contentType: string, app: string = appName()): string {
  const slug = slugOf(athleteName) || 'athlete';
  const prefix = slugOf(app) || 'app';
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `${prefix}-${slug}-${stamp}.${screenshotExtension(contentType)}`;
}
