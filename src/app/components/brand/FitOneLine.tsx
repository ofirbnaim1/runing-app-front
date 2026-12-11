import { useLayoutEffect, useRef, type HTMLAttributes, type RefObject } from 'react';
import { cn } from '../ui/utils';

/**
 * Keeps one line of text whole (the club name above all): when it is wider than its box the font shrinks until
 * it fits. It never wraps and never truncates with an ellipsis.
 */
export function useFitOneLine<T extends HTMLElement>(ref: RefObject<T | null>, content: unknown, lines = 1, minPx?: number) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const fit = () => {
      node.style.fontSize = '';
      if (minPx != null) {
        // A narrow board cell (owner, 2026-11-08): one line that shrinks down to `minPx`; only below that it may
        // wrap, and it never goes below `minPx`, so the name stays readable.
        node.style.whiteSpace = 'nowrap';
        node.style.overflowWrap = '';
        const room = node.clientWidth;
        const need = node.scrollWidth;
        if (room <= 0 || need <= room) return;
        const base = parseFloat(getComputedStyle(node).fontSize);
        const scaled = Math.floor(base * (room / need) * 10) / 10;
        if (scaled >= minPx) {
          node.style.fontSize = `${scaled}px`;
          return;
        }
        node.style.whiteSpace = 'normal';
        node.style.overflowWrap = 'anywhere';
        node.style.fontSize = `${minPx}px`;
        return;
      }
      if (lines > 1) {
        // A narrow cell: up to `lines` lines; the font shrinks only when the whole text needs more.
        let size = parseFloat(getComputedStyle(node).fontSize);
        const tall = () => node.scrollHeight > Math.ceil(parseFloat(getComputedStyle(node).lineHeight) * lines) + 1;
        while (size > 8 && tall()) {
          size -= 0.5;
          node.style.fontSize = `${size}px`;
        }
        return;
      }
      const room = node.clientWidth;
      const need = node.scrollWidth;
      if (room <= 0 || need <= room) return;
      const base = parseFloat(getComputedStyle(node).fontSize);
      node.style.fontSize = `${Math.floor(base * (room / need) * 10) / 10}px`;
    };
    fit();
    // The box follows its parent and the window; web fonts can change the width after the first paint.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(node.parentElement ?? node);
    window.addEventListener('resize', fit);
    void document.fonts?.ready.then(fit);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [ref, content, lines, minPx]);
}

/**
 * A single line that shrinks to fit instead of wrapping or truncating. With `lines` (narrow cells, athlete names)
 * the text may wrap onto that many lines and shrinks only when it needs more.
 */
export function FitOneLine({ className, children, lines = 1, minPx, ...rest }: HTMLAttributes<HTMLSpanElement> & { lines?: number; minPx?: number }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useFitOneLine(ref, children, lines, minPx);
  return <span ref={ref} className={cn('block min-w-0 max-w-full', lines > 1 ? '[overflow-wrap:anywhere]' : 'whitespace-nowrap', className)} {...rest}>{children}</span>;
}

/**
 * A workout code may wrap before its joints (+, ›, ·, /, →), never inside a word or a number: "3×(10m+2m)@T".
 * A step and its pace stay together: "1.5K@3:35" never splits before the @ (owner 2026-12-11, home card).
 * A minus ("T-10s") is shown as a non-breaking hyphen, so the browser never breaks a pace offset in two.
 */
export function breakAtJoints(code: string): string {
  return code.replace(/-/g, '‑').replace(/([+›·/→])/g,'​$1');
}
