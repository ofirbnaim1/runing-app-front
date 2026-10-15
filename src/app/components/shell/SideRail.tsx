import { Link } from 'react-router';
import { usePrimaryNav } from './usePrimaryNav';

/** Desktop (1024px+) floating glass icon rail. Below 1024px the BottomNav dock is used instead. */
export function SideRail() {
  const navItems = usePrimaryNav();

  return (
    <nav aria-label="Primary" className="g-glass g-rail hidden lg:flex" data-glass="side-rail">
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
    </nav>
  );
}
