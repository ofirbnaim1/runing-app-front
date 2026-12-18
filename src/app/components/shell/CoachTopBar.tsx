import { useEffect, useRef, type Ref } from 'react';
import { Link } from 'react-router';
import { GlassAvatar } from '../glass/GlassAvatar';
import { usePageSubtitle, usePageTitle } from './pageTitle';
import { t } from '../../i18n/i18n.ts';
import { breakAtJoints, FitOneLine } from '../brand/FitOneLine';

export type CoachTopBarProps = {
  name: string;
  email?: string;
  profileImageUrl?: string | null;
  /** Shown under the title when the screen has not published one yet, e.g. "Coach". */
  fallbackTitle: string;
  /** Desktop action slot, filled through <ShellTopbarActions>. */
  actionsRef?: Ref<HTMLDivElement>;
};

/**
 * The one top bar of every coach / owner screen: title (same words as the menu item) and profile avatar
 * (messages have their own button). Sticky on phones and desktop. While it is mounted, the large in-page title is
 * visually replaced by this bar on phones (html[data-coach-bar]).
 */
export function CoachTopBar({ name, email = '', profileImageUrl = '', fallbackTitle, actionsRef }: CoachTopBarProps) {
  const title = usePageTitle();
  const subtitle = usePageSubtitle();

  const barRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.coachBar = 'true';
    // Phones: what sticks under this bar (the activity anchor bar, table headers) sits at its real height, not
    // the 48px of the athlete title bar; otherwise the two sticky glass bars overlap and shake while scrolling.
    const bar = barRef.current;
    const measure = () => {
      if (bar && window.innerWidth < 1024) root.style.setProperty('--g-shell-bar-h', `${bar.offsetHeight}px`);
      else root.style.removeProperty('--g-shell-bar-h');
      // Computer: the board's title row is sticky; its Library panel sticks just under it.
      if (bar && window.innerWidth >= 1024) root.style.setProperty('--g-desk-bar-h', `${bar.offsetHeight}px`);
      else root.style.removeProperty('--g-desk-bar-h');
    };
    measure();
    const observer = typeof ResizeObserver === 'function' && bar ? new ResizeObserver(measure) : null;
    if (bar) observer?.observe(bar);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      root.style.removeProperty('--g-shell-bar-h');
      root.style.removeProperty('--g-desk-bar-h');
      delete root.dataset.coachBar;
    };
  }, []);

  return (
    <header ref={barRef} className="g-topbar flex" data-glass="topbar" data-variant="coach" data-untitled={title ? undefined : 'true'}>
      <div className="g-topbar-head min-w-0 flex-1">
        {/* 2026-11-18: a long workout code on the run page shrank to ~6px; it stops at 12px and wraps at its joints (the bar grows). */}
        <FitOneLine className="g-topbar-title" minPx={12} dir="auto" data-testid="coach-topbar-title">{breakAtJoints(title || fallbackTitle)}</FitOneLine>
        {/* Computer only: the screen's subtitle sits beside its title. */}
        {subtitle ? <span className="g-topbar-sub" data-testid="coach-topbar-sub">{subtitle}</span> : null}
      </div>

      <div ref={actionsRef} className="g-topbar-actions hidden lg:flex" />

      {/* Desktop: the account sits at the bottom of the sidebar, so the bar keeps only the title and the actions. */}
      <Link to="/me" className="g-topbar-avatar flex-none rounded-full" aria-label={t('Open profile')}>
        <GlassAvatar name={name} email={email} imageUrl={profileImageUrl} />
      </Link>
    </header>
  );
}
