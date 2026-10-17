import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { usePrimaryNav } from './shell/usePrimaryNav';
import { isKeyboardField } from './shell/keyboard-field';
import { t } from '../i18n/i18n.ts';

/**
 * While a field is focused the keyboard covers the bottom of the screen and iOS/Android re-flow fixed
 * elements around it, so the dock jumps over the form. The dock steps aside until the field loses focus.
 */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const sync = () => setOpen(isKeyboardField(document.activeElement));
    const onFocusOut = () => window.setTimeout(sync, 0);
    document.addEventListener('focusin', sync);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', sync);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);
  return open;
}

/**
 * Mobile / tablet primary navigation: a floating glass dock pinned to the bottom of the viewport.
 * Items and role rules come from navigation/primaryNavigation.ts (shared with the desktop SideRail).
 */
export function BottomNav() {
  const navItems = usePrimaryNav();
  const keyboardOpen = useKeyboardOpen();

  return (
    <nav
      aria-label={t('Primary')}
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[var(--g-dock-bottom)] [transform:translateZ(0)] lg:hidden${keyboardOpen ? ' invisible opacity-0' : ''}`}
      data-glass="nav-dock"
      data-keyboard-open={keyboardOpen ? 'true' : undefined}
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
