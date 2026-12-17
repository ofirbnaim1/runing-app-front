// Scrolling inside an edit sheet (the phone sheet's body, the computer dialog). The page itself scrolls only through
// navigation/pageScroll.ts; these helpers never touch it.

/** The element that scrolls around `el` inside its sheet, or null when nothing there scrolls. */
export function sheetScroller(el: Element | null): HTMLElement | null {
  for (let node = el?.parentElement ?? null; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) return node;
    if (node.classList.contains('g-sheet')) return null;
  }
  return null;
}

const GAP = 8;

/**
 * How far to scroll so a row that just opened is read from its top: its header comes down into view when it went
 * above (the row open over it closed), and a panel that runs past the bottom is brought up, never past the header.
 * 0 when the open row is already in view.
 */
export function openRowScrollDelta(row: { top: number; bottom: number }, view: { top: number; bottom: number }): number {
  const toHeader = row.top - (view.top + GAP);
  if (toHeader < 0) return toHeader;
  const overflow = row.bottom - (view.bottom - GAP);
  return overflow > 0 ? Math.min(overflow, toHeader) : 0;
}

/** Brings a row that just opened into view inside its sheet. */
export function revealOpenRow(row: HTMLElement | null): void {
  const scroller = sheetScroller(row);
  if (!row || !scroller) return;
  const delta = openRowScrollDelta(row.getBoundingClientRect(), scroller.getBoundingClientRect());
  // At once, not smooth: a field that docks its keypad measures where it stands right after it opens.
  if (delta !== 0) scroller.scrollTop += delta;
}
