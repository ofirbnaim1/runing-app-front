// Pure helpers for the coach's athlete screenshot: phone-frame geometry and the encode budget.
// Kept free of DOM so they run under node --test; the canvas work lives in preview/phoneFrame.ts.

/** Server limit (WorkoutCommentLimits.ImageMaxBytes) — stay under it with a small margin. */
export const SCREENSHOT_MAX_BYTES = 3 * 1024 * 1024;
export const SCREENSHOT_TARGET_BYTES = SCREENSHOT_MAX_BYTES - 64 * 1024;

/** Encoder qualities tried in order until the image fits the budget. */
export const SCREENSHOT_QUALITIES = [0.9, 0.82, 0.74, 0.66, 0.56, 0.46];

export type PhoneFrameGeometry = {
  width: number;
  height: number;
  bezel: number;
  outerRadius: number;
  innerRadius: number;
  /** Band above the screen that holds the island (the frame has no safe area, so it must not cover the app). */
  statusBar: number;
  island: { x: number; y: number; width: number; height: number } | null;
};

/**
 * Bezel around a screen of screenWidth × screenHeight (device pixels). All sizes scale with the screen width
 * so a 2× capture gets a 2× frame. The island sits in its own status-bar band above the screen, so it never
 * covers the app's header; a strip too short for it gets no island and no band.
 */
export function phoneFrameGeometry(screenWidth: number, screenHeight: number): PhoneFrameGeometry {
  const unit = screenWidth / 390;
  const bezel = Math.round(14 * unit);
  const innerRadius = Math.round(44 * unit);
  const islandWidth = Math.round(118 * unit);
  const islandHeight = Math.round(34 * unit);
  const width = screenWidth + bezel * 2;
  const withIsland = screenHeight >= islandHeight * 6;
  const statusBar = withIsland ? Math.round(54 * unit) : 0;
  return {
    width,
    height: screenHeight + statusBar + bezel * 2,
    bezel,
    outerRadius: innerRadius + bezel,
    innerRadius,
    statusBar,
    island: withIsland
      ? { x: Math.round((width - islandWidth) / 2), y: bezel + Math.round((statusBar - islandHeight) / 2), width: islandWidth, height: islandHeight }
      : null,
  };
}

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

/** Download name, e.g. "runcompare-noa-2026-10-25-0712.webp". */
export function screenshotFileName(athleteName: string, now: Date, contentType: string): string {
  const slug = athleteName
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'athlete';
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `runcompare-${slug}-${stamp}.${screenshotExtension(contentType)}`;
}
