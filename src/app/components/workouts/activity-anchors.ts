// Ids of the activity-details sections, shared by the page, the anchor bar and the streams section.
export const ACTIVITY_SECTION_IDS = {
  summary: 'workout-summary',
  analysis: 'workout-analysis',
  segments: 'workout-segments',
  zones: 'workout-zones',
  chat: 'workout-conversation',
} as const;

export type ActivitySectionKey = keyof typeof ACTIVITY_SECTION_IDS;

/** Window event fired when an anchor is chosen; a folded section listens and opens itself. */
export const ACTIVITY_ANCHOR_EVENT = 'rc:activity-anchor';

/** Room between the bottom of the stuck anchor bar and the top of the section it scrolled to. */
export const ANCHOR_LANDING_GAP = 12;

/**
 * Where a section's top should land: just under the anchor bar once it is stuck. The bar's sticky `top` already
 * holds the title bar and the phone's safe-area inset, which a fixed scroll margin could not know.
 */
export function anchorLandingOffset(stickyTop: number, barHeight: number): number {
  return Math.max(0, stickyTop) + Math.max(0, barHeight) + ANCHOR_LANDING_GAP;
}

/** Slack under the landing line, so a section that landed a pixel short still counts as current. */
export const ANCHOR_SPY_TOLERANCE = 24;

/**
 * Which section the bar marks while the user scrolls: the last one whose top has reached the landing line. At the
 * very bottom the last section wins, since a short closing section can never reach the line by itself.
 * `tops` holds each section's top relative to the viewport (null when it is not rendered).
 */
export function pickCurrentSection(tops: ReadonlyArray<number | null>, landingOffset: number, atBottom: boolean): number {
  if (tops.length === 0) return -1;
  if (atBottom) return tops.length - 1;
  let current = 0;
  tops.forEach((top, index) => {
    if (top !== null && top <= landingOffset + ANCHOR_SPY_TOLERANCE) current = index;
  });
  return current;
}
