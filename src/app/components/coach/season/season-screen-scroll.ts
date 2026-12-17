// Where the season sheet scrolls when its screen changes (a step of the wizard, or one week opened from the review).

/** One key per screen: the wizard step, or the week that is open over it. */
export function seasonScreenKey(step: number, week: { weekStart: string } | null): string {
  return week ? `week:${week.weekStart}` : `step:${step}`;
}

/**
 * A new screen opens at its top. Back from a week to the review table returns to where the coach was in the table.
 */
export function seasonScreenScrollTop(previous: string, next: string, reviewTop: number): number {
  return previous.startsWith('week:') && next === 'step:2' ? reviewTop : 0;
}

/** The element that scrolls around `el` inside the sheet (the phone sheet's body, or the computer dialog). */
export function sheetScroller(el: HTMLElement | null): HTMLElement | null {
  for (let node = el?.parentElement ?? null; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) return node;
    if (node.classList.contains('g-sheet')) return null;
  }
  return null;
}
