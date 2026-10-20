import { useEffect, useRef, useState } from 'react';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import { ACTIVITY_ANCHOR_EVENT, anchorLandingOffset, pickCurrentSection } from './activity-anchors';

export type ActivityAnchor = {
  key: string;
  /** Element id of the section. */
  id: string;
  label: string;
  /** Small count next to the label, e.g. unread messages. */
  badge?: number;
};

/** What the user's own hand does to the page; any of it hands the bar back to the scroll spy. */
const USER_SCROLL_EVENTS = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;

/**
 * Sticky anchor bar of the activity screen (phones only): one scroll, not tabs. Choosing an anchor scrolls to its
 * section; the current section follows the scroll. Hidden from 1024px, where the page has two columns.
 */
export function ActivityAnchorBar({ anchors, className }: { anchors: ReadonlyArray<ActivityAnchor>; className?: string }) {
  const [activeId, setActiveId] = useState<string>(anchors[0]?.id ?? '');
  const barRef = useRef<HTMLElement | null>(null);
  // The anchor the user chose stays marked while the page scrolls to it, and after: a section near the end can't
  // reach the top, and the spy would otherwise hand the mark to whatever ends the page (the conversation).
  const chosenRef = useRef<string | null>(null);
  const idsKey = anchors.map((anchor) => anchor.id).join('|');

  const landingOffset = () => {
    const bar = barRef.current;
    const stickyTop = bar ? parseFloat(window.getComputedStyle(bar).top) || 0 : 0;
    return anchorLandingOffset(stickyTop, bar?.offsetHeight ?? 0);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const ids = idsKey ? idsKey.split('|') : [];
    let frame = 0;
    const update = () => {
      frame = 0;
      if (chosenRef.current) return;
      const tops = ids.map((id) => document.getElementById(id)?.getBoundingClientRect().top ?? null);
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const index = pickCurrentSection(tops, landingOffset(), atBottom);
      if (index >= 0) setActiveId(ids[index]);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    const release = () => {
      chosenRef.current = null;
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    USER_SCROLL_EVENTS.forEach((name) => window.addEventListener(name, release, { passive: true }));
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      USER_SCROLL_EVENTS.forEach((name) => window.removeEventListener(name, release));
    };
  }, [idsKey]);

  const go = (id: string) => {
    window.dispatchEvent(new CustomEvent(ACTIVITY_ANCHOR_EVENT, { detail: id }));
    const node = document.getElementById(id);
    if (!node) return;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Let a folded section open before measuring where it ends up.
    window.requestAnimationFrame(() => {
      chosenRef.current = id;
      window.scrollTo({ top: Math.max(0, window.scrollY + node.getBoundingClientRect().top - landingOffset()), behavior: reduce ? 'auto' : 'smooth' });
    });
    setActiveId(id);
  };

  if (anchors.length < 2) return null;
  return (
    <nav
      ref={barRef}
      aria-label={t('Sections of this activity')}
      className={cn('g-anchor-bar lg:hidden', className)}
      data-testid="activity-anchor-bar"
    >
      <ul className="m-0 flex list-none gap-1 p-0">
        {anchors.map((anchor) => {
          const active = anchor.id === activeId;
          return (
            <li key={anchor.key} className="min-w-0 flex-1">
              <button
                type="button"
                className="g-anchor"
                aria-current={active ? 'true' : undefined}
                data-active={active ? 'true' : 'false'}
                onClick={() => go(anchor.id)}
                data-testid={`activity-anchor-${anchor.key}`}
              >
                <span className="truncate">{anchor.label}</span>
                {anchor.badge && anchor.badge > 0 ? <span className="g-anchor-count" aria-label={t('{count} new', { count: anchor.badge })}>{anchor.badge}</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
