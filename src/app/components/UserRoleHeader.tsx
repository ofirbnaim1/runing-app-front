import type { Ref } from 'react';
import { GlassAvatar } from './glass/GlassAvatar';
import { getFirstName } from './glass/glass-utils.ts';
import { CoachTopBar } from './shell/CoachTopBar';
import { t } from '../i18n/i18n.ts';

type UserRoleHeaderProps = {
  name: string;
  email?: string;
  profileImageUrl?: string | null;
  role: 'Coach' | 'Owner' | 'Athlete';
  /** Always shown at 1024px+ (floating top bar); below that only when true (coach / owner header). */
  showOnMobile?: boolean;
  /** Desktop action slot, filled through <ShellTopbarActions>. */
  actionsRef?: Ref<HTMLDivElement>;
  /** Coach / owner only: unread conversations for the inbox counter. */
  unreadCount?: number;
};

export function UserRoleHeader({ name, email = '', profileImageUrl = '', role, showOnMobile = true, actionsRef, unreadCount }: UserRoleHeaderProps) {
  if (role !== 'Athlete') {
    return (
      <CoachTopBar
        name={name}
        email={email}
        profileImageUrl={profileImageUrl}
        fallbackTitle={t(role)}
        unreadCount={unreadCount}
        actionsRef={actionsRef}
      />
    );
  }

  const firstName = getFirstName(name, email);

  return (
    <header className={`g-topbar ${showOnMobile ? 'flex' : 'hidden lg:flex'}`} data-glass="topbar">
      <GlassAvatar name={name} email={email} imageUrl={profileImageUrl} />

      <div className="min-w-0">
        <p className="g-topbar-title truncate">
          {firstName ? t('Welcome, {name}', { name: firstName }) : t(role)}
        </p>
        <p className="g-small g-muted m-0 truncate">{t(role)}</p>
      </div>

      <div ref={actionsRef} className="g-topbar-actions hidden lg:flex" />
    </header>
  );
}
