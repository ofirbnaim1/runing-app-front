import { useEffect, type Ref } from 'react';
import { Link } from 'react-router';
import { MessageCircle } from 'lucide-react';
import { GlassAvatar } from '../glass/GlassAvatar';
import { usePageTitle } from './pageTitle';
import { t } from '../../i18n/i18n.ts';
import { CONVERSATIONS_PATH } from '../../utils/conversations.ts';
import { FitOneLine } from '../brand/FitOneLine';

export type CoachTopBarProps = {
  name: string;
  email?: string;
  profileImageUrl?: string | null;
  /** Shown under the title when the screen has not published one yet, e.g. "Coach". */
  fallbackTitle: string;
  /** Unread conversations (useCoachUnreadConversations). Hidden when 0 or missing. */
  unreadCount?: number;
  /** Where the inbox button goes (the conversations screen). */
  inboxTo?: string;
  /** Desktop action slot, filled through <ShellTopbarActions>. */
  actionsRef?: Ref<HTMLDivElement>;
};

/**
 * The one top bar of every coach / owner screen: title (same words as the menu item), inbox with a
 * counter, profile avatar. Sticky on phones and desktop. While it is mounted, the large in-page title is
 * visually replaced by this bar on phones (html[data-coach-bar]).
 */
export function CoachTopBar({ name, email = '', profileImageUrl = '', fallbackTitle, unreadCount = 0, inboxTo = CONVERSATIONS_PATH, actionsRef }: CoachTopBarProps) {
  const title = usePageTitle();

  useEffect(() => {
    document.documentElement.dataset.coachBar = 'true';
    return () => { delete document.documentElement.dataset.coachBar; };
  }, []);

  const count = Number.isFinite(unreadCount) && unreadCount > 0 ? Math.floor(unreadCount) : 0;
  const inboxLabel = count > 0
    ? t('Coach inbox, {count} unread', { count })
    : t('Coach inbox');

  return (
    <header className="g-topbar flex" data-glass="topbar" data-variant="coach">
      <div className="min-w-0 flex-1">
        <FitOneLine className="g-topbar-title" data-testid="coach-topbar-title">{title || fallbackTitle}</FitOneLine>
      </div>

      <div ref={actionsRef} className="g-topbar-actions hidden lg:flex" />

      <Link to={inboxTo} className="g-topbar-icon-link" aria-label={inboxLabel} title={t('Coach inbox')} data-testid="coach-inbox-link">
        <MessageCircle aria-hidden="true" />
        {count > 0 ? <span className="g-count-badge" aria-hidden="true">{count > 99 ? '99+' : count}</span> : null}
      </Link>

      <Link to="/me" className="flex-none rounded-full" aria-label={t('Open profile')}>
        <GlassAvatar name={name} email={email} imageUrl={profileImageUrl} />
      </Link>
    </header>
  );
}
