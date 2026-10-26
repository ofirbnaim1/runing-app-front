import { useLayoutEffect, useRef, type HTMLAttributes, type RefObject } from 'react';
import { cn } from '../ui/utils';

/**
 * Keeps one line of text whole (the club name above all): when it is wider than its box the font shrinks until
 * it fits. It never wraps and never truncates with an ellipsis.
 */
export function useFitOneLine<T extends HTMLElement>(ref: RefObject<T | null>, content: unknown) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const fit = () => {
      node.style.fontSize = '';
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
  }, [ref, content]);
}

/** A single line that shrinks to fit instead of wrapping or truncating. */
export function FitOneLine({ className, children, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useFitOneLine(ref, children);
  return <span ref={ref} className={cn('block min-w-0 max-w-full whitespace-nowrap', className)} {...rest}>{children}</span>;
}
