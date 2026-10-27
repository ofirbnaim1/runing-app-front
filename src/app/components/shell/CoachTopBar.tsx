import { useEffect, type Ref } from 'react';
import { Link } from 'react-router';
import { GlassAvatar } from '../glass/GlassAvatar';
import { usePageTitle } from './pageTitle';
import { t } from '../../i18n/i18n.ts';
import { FitOneLine } from '../brand/FitOneLine';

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

  useEffect(() => {
    document.documentElement.dataset.coachBar = 'true';
    return () => { delete document.documentElement.dataset.coachBar; };
  }, []);

  return (
    <header className="g-topbar flex" data-glass="topbar" data-variant="coach">
      <div className="min-w-0 flex-1">
        <FitOneLine className="g-topbar-title" data-testid="coach-topbar-title">{title || fallbackTitle}</FitOneLine>
      </div>

      <div ref={actionsRef} className="g-topbar-actions hidden lg:flex" />

      <Link to="/me" className="flex-none rounded-full" aria-label={t('Open profile')}>
        <GlassAvatar name={name} email={email} imageUrl={profileImageUrl} />
      </Link>
    </header>
  );
}
