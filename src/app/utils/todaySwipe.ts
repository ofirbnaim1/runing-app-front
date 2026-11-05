/** What a left swipe on a Today row means: it closes the row, or it only says why the row does not close. */
export type SwipeTone = 'handled' | 'locked';

export const SWIPE_PX = 88;
/** The most a right swipe moves the row: enough to feel the row, too little to look like an action. */
const RIGHT_STOP_PX = 14;
/** A locked row opens faster than the finger, so its whole sentence shows on a short swipe. */
const LOCKED_STOP_PX = 160;
const LOCKED_SPEED = 1.4;

export const SWIPE_PEEK_PX = 108;
const PEEK_KEY = 'runcompare_today_swipe_peek_seen';

/** How far the row moves for a finger at `dx` (negative is left). */
export function swipeOffset(dx: number, tone: SwipeTone): number {
  if (dx >= 0) return Math.min(RIGHT_STOP_PX, dx * 0.12);
  return tone === 'locked' ? -Math.min(LOCKED_STOP_PX, -dx * LOCKED_SPEED) : dx;
}

/** Only a left swipe past the line closes a row, and a locked row never closes. */
export function swipeCloses(dx: number, tone: SwipeTone): boolean {
  return tone === 'handled' && dx <= -SWIPE_PX;
}

export function swipePeekSeen(): boolean {
  try {
    return window.localStorage.getItem(PEEK_KEY) === '1';
  } catch {
    return true;
  }
}

export function markSwipePeekSeen() {
  try {
    window.localStorage.setItem(PEEK_KEY, '1');
  } catch { /* It may show once more next time. */ }
}
