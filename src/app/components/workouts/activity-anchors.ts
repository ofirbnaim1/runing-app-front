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
