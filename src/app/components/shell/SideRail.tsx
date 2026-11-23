import { useRef } from 'react';
import { Link } from 'react-router';
import { usePrimaryNav } from './usePrimaryNav';
import { NavItemIcon } from './NavItemIcon';
import { t } from '../../i18n/i18n.ts';
import { useAppName } from '../../useAppName';
import { useFitOneLine } from '../brand/FitOneLine';
import { navBadge, type NavBadges } from '../../navigation/primaryNavigation.ts';

/** Desktop (1024px+) side menu: the club's name and the screens by name. Below 1024px the BottomNav dock is used instead. */
export function SideRail({ badges = {} }: { badges?: NavBadges }) {
  const navItems = usePrimaryNav();
  const clubName = useAppName();
  const brandRef = useRef<HTMLSpanElement | null>(null);
  // The club's name is always whole and on one line: it shrinks to the menu's width.
  useFitOneLine(brandRef, clubName);

  return (
    <nav aria-label={t('Primary')} className="g-glass g-rail hidden lg:flex" data-glass="side-rail">
      <span ref={brandRef} className="g-rail-brand" data-testid="rail-brand"><bdi>{clubName}</bdi></span>
      {navItems.map(({ key, icon, label, title, path, active }) => {
        const badge = navBadge(key, badges);
        return (
          <Link
            key={path}
            to={path}
            title={title}
            aria-label={badge > 0 ? t('{label}, {count} unread', { label, count: badge }) : undefined}
            aria-current={active ? 'page' : undefined}
            className={`g-nav-link${active ? ' is-on' : ''}`}
          >
            <NavItemIcon icon={icon} badge={badge} />
            <span className="g-nav-label">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
