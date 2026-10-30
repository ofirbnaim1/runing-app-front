import type { LucideIcon } from 'lucide-react';

/** A nav item's icon, with an unread count on its corner when there is one (Messages, or the coach's Today). */
export function NavItemIcon({ icon: Icon, badge = 0 }: { icon: LucideIcon; badge?: number }) {
  if (badge <= 0) return <Icon aria-hidden="true" />;
  return (
    <span className="g-nav-icon">
      <Icon aria-hidden="true" />
      <span className="g-nav-badge" aria-hidden="true" data-testid="nav-unread-badge">{badge > 99 ? '99+' : badge}</span>
    </span>
  );
}
