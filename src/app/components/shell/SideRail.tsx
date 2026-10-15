import { Link } from 'react-router';
import { usePrimaryNav } from './usePrimaryNav';
import { t } from '../../i18n/i18n.ts';

/** Desktop (1024px+) floating glass icon rail. Below 1024px the BottomNav dock is used instead. */
export function SideRail() {
  const navItems = usePrimaryNav();

  return (
    <nav aria-label={t('Primary')} className="g-glass g-rail hidden lg:flex" data-glass="side-rail">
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
    </nav>
  );
}
