import { Link } from 'react-router';
import { usePrimaryNav } from './usePrimaryNav';
import { NavItemIcon } from './NavItemIcon';
import { t } from '../../i18n/i18n.ts';

/** Desktop (1024px+) floating glass icon rail. Below 1024px the BottomNav dock is used instead. */
export function SideRail({ messagesBadge = 0 }: { messagesBadge?: number }) {
  const navItems = usePrimaryNav();

  return (
    <nav aria-label={t('Primary')} className="g-glass g-rail hidden lg:flex" data-glass="side-rail">
      {navItems.map(({ key, icon, label, title, path, active }) => (
        <Link
          key={path}
          to={path}
          title={title}
          aria-label={key === 'messages' && messagesBadge > 0 ? t('{label}, {count} unread', { label, count: messagesBadge }) : undefined}
          aria-current={active ? 'page' : undefined}
          className={`g-nav-link${active ? ' is-on' : ''}`}
        >
          <NavItemIcon icon={icon} badge={key === 'messages' ? messagesBadge : 0} />
          <span className="g-nav-label">{label}</span>
        </Link>
      ))}
    </nav>
  );
}
