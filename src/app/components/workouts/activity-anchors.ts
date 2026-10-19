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
