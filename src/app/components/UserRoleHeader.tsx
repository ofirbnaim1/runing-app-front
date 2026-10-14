import type { Ref } from 'react';
import { GlassAvatar } from './glass/GlassAvatar';
import { getFirstName } from './glass/glass-utils.ts';

type UserRoleHeaderProps = {
  name: string;
  email?: string;
  profileImageUrl?: string | null;
  role: 'Coach' | 'Owner' | 'Athlete';
  /** Always shown at 1024px+ (floating top bar); below that only when true (coach / owner header). */
  showOnMobile?: boolean;
  /** Desktop action slot, filled through <ShellTopbarActions>. */
  actionsRef?: Ref<HTMLDivElement>;
};

export function UserRoleHeader({ name, email = '', profileImageUrl = '', role, showOnMobile = true, actionsRef }: UserRoleHeaderProps) {
  const firstName = getFirstName(name, email);

  return (
    <header className={`g-topbar ${showOnMobile ? 'flex' : 'hidden lg:flex'}`} data-glass="topbar">
      <GlassAvatar name={name} email={email} imageUrl={profileImageUrl} />

      <div className="min-w-0">
        <p className="g-topbar-title truncate">
          {firstName ? `Welcome, ${firstName}` : role}
        </p>
        <p className="g-small g-muted m-0 truncate">{role}</p>
      </div>

      <div ref={actionsRef} className="g-topbar-actions hidden lg:flex" />
    </header>
  );
}
