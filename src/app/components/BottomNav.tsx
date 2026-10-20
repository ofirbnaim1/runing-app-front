import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useLocation } from 'react-router';
import { usePrimaryNav } from './shell/usePrimaryNav';
import { isKeyboardField, isKeyboardOpen } from './shell/keyboard-field';
import { t } from '../i18n/i18n.ts';

/**
 * While a field is focused the keyboard covers the bottom of the screen and iOS/Android re-flow fixed
 * elements around it, so the dock jumps over the form. The dock steps aside while the keyboard is really up,
 * and comes back when the keyboard closes, the field leaves the page, or the route changes.
 */
function useKeyboardOpen(): boolean {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport ?? null;
    let tallest = viewport?.height ?? 0;
    let width = viewport?.width ?? 0;
    const sync = () => {
      if (viewport) {
        // A rotation or resize starts a new baseline; otherwise remember the tallest (keyboard closed) height.
        if (Math.abs(viewport.width - width) > 1) { width = viewport.width; tallest = viewport.height; }
        tallest = Math.max(tallest, viewport.height);
      }
      const active = document.activeElement;
      const fieldFocused = isKeyboardField(active) && Boolean(active?.isConnected);
      setOpen(isKeyboardOpen(fieldFocused, viewport ? viewport.height : null, tallest));
    };
    const onFocusOut = () => window.setTimeout(sync, 0);
    sync();
    document.addEventListener('focusin', sync);
    document.addEventListener('focusout', onFocusOut);
    viewport?.addEventListener('resize', sync);
    return () => {
      document.removeEventListener('focusin', sync);
      document.removeEventListener('focusout', onFocusOut);
      viewport?.removeEventListener('resize', sync);
    };
  }, [pathname]);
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
