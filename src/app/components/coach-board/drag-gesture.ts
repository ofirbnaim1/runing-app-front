// B15: when a pointer press on a board chip or a Library item becomes a drag. Pure, so the
// rules are tested without a DOM.
//
// - Mouse and pen: the drag starts once the pointer moved a few pixels (a plain click stays a click).
// - Touch: the finger holds still for a moment first (long press). Moving earlier is a scroll of
//   the board, so the press is let go and the browser scrolls as usual.

export const MOUSE_DRAG_DISTANCE_PX = 6;
export const TOUCH_SLOP_PX = 10;
export const LONG_PRESS_MS = 280;
/** Distance from the scroll container's edge where a drag scrolls the board sideways. */
export const EDGE_SCROLL_ZONE_PX = 48;
export const EDGE_SCROLL_STEP_PX = 14;

export type GestureDecision = 'start' | 'wait' | 'cancel';

export type GestureInput = {
  pointerType: string;
  dx: number;
  dy: number;
  elapsedMs: number;
};

export function decideDragStart({ pointerType, dx, dy, elapsedMs }: GestureInput): GestureDecision {
  const distance = Math.hypot(dx, dy);
  if (pointerType === 'touch') {
    if (elapsedMs >= LONG_PRESS_MS) return distance > TOUCH_SLOP_PX * 2 ? 'cancel' : 'start';
    return distance > TOUCH_SLOP_PX ? 'cancel' : 'wait';
  }
  return distance >= MOUSE_DRAG_DISTANCE_PX ? 'start' : 'wait';
}

/** Sideways scroll step while dragging near the edge of the board (negative = left). */
export function edgeScrollStep(pointerX: number, left: number, right: number): number {
  if (right - left <= EDGE_SCROLL_ZONE_PX * 2) return 0;
  if (pointerX < left + EDGE_SCROLL_ZONE_PX) return -EDGE_SCROLL_STEP_PX;
  if (pointerX > right - EDGE_SCROLL_ZONE_PX) return EDGE_SCROLL_STEP_PX;
  return 0;
}
