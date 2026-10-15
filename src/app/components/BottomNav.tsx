import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { usePrimaryNav } from './shell/usePrimaryNav';
import { t } from '../i18n/i18n.ts';

/**
 * Mobile / tablet primary navigation: a floating glass dock pinned to the bottom of the viewport.
 * Items and role rules come from navigation/primaryNavigation.ts (shared with the desktop SideRail).
 */
export function BottomNav() {
  const navItems = usePrimaryNav();

  return (
    <nav
      aria-label={t('Primary')}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[var(--g-dock-bottom)] lg:hidden"
      data-glass="nav-dock"
    >
      {/* The item count sizes the items so five or six labelled items fit a 360px phone. */}
      <div className="g-glass g-nav-dock" style={{ '--g-dock-count': navItems.length } as CSSProperties}>
        {navItems.map(({ icon: Icon, label, title, path, active }) => (
          <Link
            key={path}
            to={path}
            title={title}
            aria-current={active ? 'page' : undefined}
            className={`g-nav-link${active ? ' is-on' : ''}`}
          >
            <Icon aria-hidden="true" />
            <span className="g-nav-label">{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
