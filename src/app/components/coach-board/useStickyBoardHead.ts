import { useLayoutEffect, type RefObject } from 'react';

/**
 * How far the board's day row moves down to stay just under the computer's sticky top bar (2026-12-18, the coach:
 * "in the sticky row I want the day/date row too"). The table sits in a sideways scroller, so CSS sticky would
 * stick to that box and never to the page: the row is moved instead. Never above its place, never past the
 * table's last row.
 */
export function stickyHeadShift(tableTop: number, tableHeight: number, headHeight: number, barHeight: number): number {
  const shift = barHeight - tableTop;
  const room = Math.max(0, tableHeight - headHeight);
  return Math.max(0, Math.min(shift, room));
}

/** Keeps `headRef` (the board's thead) under the top bar while the page scrolls. Computer only. */
export function useStickyBoardHead(headRef: RefObject<HTMLTableSectionElement | null>, enabled: boolean): void {
  useLayoutEffect(() => {
    const head = headRef.current;
    const table = head?.closest('table');
    if (!enabled || !head || !table) return undefined;
    let frame = 0;
    const update = () => {
      frame = 0;
      const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--g-desk-bar-h')) || 0;
      const box = table.getBoundingClientRect();
      const shift = stickyHeadShift(box.top, box.height, head.offsetHeight, bar);
      head.style.transform = shift > 0 ? `translateY(${Math.round(shift)}px)` : '';
      if (shift > 0) head.setAttribute('data-stuck', 'true');
      else head.removeAttribute('data-stuck');
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    // Capture: whichever element scrolls the page (the document on a computer) reaches this listener.
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    observer?.observe(table);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
      observer?.disconnect();
      head.style.transform = '';
      head.removeAttribute('data-stuck');
    };
  }, [enabled, headRef]);
}
