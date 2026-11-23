import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../ui/utils';
import { FixedLayer } from '../shell/FixedLayer';
import { clearPageSubtitle, clearPageTitle, setPageSubtitle, setPageTitle } from '../shell/pageTitle';
import { breakAtJoints, FitOneLine } from '../brand/FitOneLine';

/** The words as typed: the joints' zero-width spaces and non-breaking hyphens go back to plain text. */
function plainTitle(text: string): string {
  return text.replace(/​/g, '').replace(/‑/g, '-').trim();
}

export type PageHeaderProps = {
  /** Same words as the menu item of the screen. */
  title: ReactNode;
  subtitle?: ReactNode;
  /** Small line above the title. */
  eyebrow?: ReactNode;
  /** Buttons / links beside the title (wrap under it on narrow screens). */
  actions?: ReactNode;
  /** Rendered above everything, e.g. <PageBackNavigation />. */
  leading?: ReactNode;
  className?: string;
  titleId?: string;
  /** Workout names: the title stays on one line, the font shrinks to fit instead of wrapping. */
  oneLineTitle?: boolean;
};

/**
 * Large page title that collapses. The title sits in the page (under the safe area); once it scrolls out of
 * view on a phone, a thin sticky bar with the same words takes over. On coach screens the sticky top bar
 * already carries the title, so the large one is kept for screen readers only (CSS, html[data-coach-bar]).
 * Desktop (1024px+) keeps the large title in the page.
 */
export function PageHeader({ title, subtitle, eyebrow, actions, leading, className, titleId, oneLineTitle = false }: PageHeaderProps) {
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [text, setText] = useState('');

  // Publish the words on show (coach top bar, collapsed bar) and keep them in sync with the title.
  useEffect(() => {
    const value = plainTitle(titleRef.current?.textContent ?? '');
    setText(value);
    setPageTitle(value);
    return () => clearPageTitle(value);
  }, [title]);

  // A plain-text subtitle is published too: on the computer the coach's title row shows it beside the title.
  const subtitleText = typeof subtitle === 'string' ? subtitle : '';
  useEffect(() => {
    if (!subtitleText) return undefined;
    setPageSubtitle(subtitleText);
    return () => clearPageSubtitle(subtitleText);
  }, [subtitleText]);

  // The title has scrolled above the viewport: show the thin bar.
  useEffect(() => {
    const node = titleRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setCollapsed(!entry.isIntersecting && entry.boundingClientRect.bottom < 0),
      { threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    // A back control above the title belongs to it (one nav row, then the title close below), so it gets a small gap.
    <header className={cn('flex min-w-0 flex-col', leading ? 'gap-1' : 'gap-3', className)} data-glass="page-header">
      {leading}
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className={cn('g-page-head-text flex min-w-0 flex-col gap-1', oneLineTitle && 'w-full')}>
          {eyebrow ? <FitOneLine className="g-label g-page-eyebrow">{eyebrow}</FitOneLine> : null}
          <h1 ref={titleRef} className={cn('g-h1 g-page-title', !oneLineTitle && 'break-words')} id={titleId}>{oneLineTitle ? <FitOneLine minPx={14} dir="auto">{typeof title === 'string' ? breakAtJoints(title) : title}</FitOneLine> : title}</h1>
          {subtitle ? <p className="g-sub g-body g-page-subtitle m-0" data-in-bar={subtitleText ? 'true' : undefined}>{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex min-w-0 flex-wrap items-center gap-2.5">{actions}</div> : null}
      </div>
      {text ? (
        <FixedLayer>
          <div className="g-collapsed-bar" data-visible={collapsed ? 'true' : 'false'} data-glass="collapsed-bar" aria-hidden="true">
            {/* 2026-11-18: a long workout code shrank here until it could not be read; it stops at 11px and wraps at its joints. */}
            <FitOneLine className="g-h3" minPx={11} dir="auto">{breakAtJoints(text)}</FitOneLine>
          </div>
        </FixedLayer>
      ) : null}
    </header>
  );
}
