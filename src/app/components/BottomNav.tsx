import { Link } from 'react-router';
import { usePrimaryNav } from './shell/usePrimaryNav';

/**
 * Mobile / tablet primary navigation: a floating glass dock pinned to the bottom of the viewport.
 * Items and role rules come from navigation/primaryNavigation.ts (shared with the desktop SideRail).
 */
export function BottomNav() {
  const navItems = usePrimaryNav();

  return (
    <nav
      aria-label="Primary"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[var(--g-dock-bottom)] lg:hidden"
      data-glass="nav-dock"
    >
      <div className="g-glass g-nav-dock">
        {navItems.map(({ icon: Icon, label, path, active }) => (
          <Link
            key={path}
            to={path}
            title={label}
            aria-current={active ? 'page' : undefined}
            className={`g-nav-link${active ? ' is-on' : ''}`}
          >
            <Icon aria-hidden="true" className={label === 'Workouts' ? 'h-[22px] w-[22px]' : undefined} />
            <span className="sr-only">{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
