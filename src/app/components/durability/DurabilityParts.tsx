import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import type { Explanation } from '../../utils/durability';

/** The numbered lilac pin that ties an element to its explanation below. */
export function Pin({ n }: { n: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--g-accent)] t-caption font-extrabold leading-none text-[#1a1424]"
      data-testid={`durability-pin-${n}`}
    >
      {n}
    </span>
  );
}

/** Width of an element, for SVG charts drawn in real pixels (text never stretches). */
export function useWidth<T extends HTMLElement>(fallback = 320) {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => setWidth(Math.max(200, Math.round(node.getBoundingClientRect().width)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** "What each number says": open at first, folds away once read. Every item has a body and a real example. */
export function ExplanationList({ items, intro, testId }: { items: Explanation[]; intro?: ReactNode; testId: string }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid={testId}>
      <button
        type="button"
        className="inline-flex items-center gap-1.5 self-start border-0 bg-transparent p-0 t-small font-semibold text-g-text-2"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <ChevronDown aria-hidden="true" className={open ? 'h-4 w-4 rotate-180 transition-transform' : 'h-4 w-4 transition-transform'} />
        {t('What each number says')}
      </button>
      {open ? (
        <div className="flex min-w-0 flex-col gap-2">
          {intro}
          {items.map((item) => (
            <div key={item.n} className="grid min-w-0 grid-cols-[20px_minmax(0,1fr)] items-start gap-2.5 rounded-[var(--g-r-md)] border border-[var(--g-hair)] bg-white/[0.03] px-3 py-2.5" data-testid={`durability-explain-${item.n}`}>
              <Pin n={item.n} />
              <div className="min-w-0">
                <p className="m-0 t-small font-semibold text-g-text">{item.title}</p>
                <p className="m-0 t-small text-g-text-2">{item.body}</p>
                {item.example ? <p className="m-0 mt-1.5 t-small text-g-text">{item.example}</p> : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** One legend item: a swatch and its words. */
export function LegendItem({ swatch, label }: { swatch: ReactNode; label: string }) {
  return <span className="inline-flex items-center gap-1.5">{swatch}{label}</span>;
}
