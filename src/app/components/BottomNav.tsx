import { useEffect, useState } from 'react';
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
    let wasOpen = false;
    const sync = () => {
      if (viewport) {
        // A rotation or resize starts a new baseline; otherwise remember the tallest (keyboard closed) height.
        if (Math.abs(viewport.width - width) > 1) { width = viewport.width; tallest = viewport.height; }
        tallest = Math.max(tallest, viewport.height);
      }
      const active = document.activeElement;
      const fieldFocused = isKeyboardField(active) && Boolean(active?.isConnected);
      const next = isKeyboardOpen(fieldFocused, viewport ? viewport.height : null, tallest);
      // iOS can leave the page shifted after the keyboard closes: fixed bars sit mid-screen and taps land on
      // the wrong element. Re-setting the scroll position puts the layout back under the finger.
      if (viewport && !next && (wasOpen || viewport.offsetTop > 0)) window.scrollTo(window.scrollX, window.scrollY);
      wasOpen = next;
      setOpen(next);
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
 * Mobile / tablet primary navigation: a milky glass tab bar pinned edge to edge to the bottom of the viewport.
 * Items and role rules come from navigation/primaryNavigation.ts (shared with the desktop SideRail).
 */
export function BottomNav() {
  // The assign flow is desktop-only for now: the phone dock keeps the board's own scheduling.
  const navItems = usePrimaryNav().filter((item) => item.key !== 'assign');
  const keyboardOpen = useKeyboardOpen();

  return (
    <nav
      aria-label={t('Primary')}
      className={`fixed inset-x-0 bottom-0 z-40 [transform:translateZ(0)] lg:hidden${keyboardOpen ? ' invisible opacity-0' : ''}`}
      data-glass="nav-dock"
      data-keyboard-open={keyboardOpen ? 'true' : undefined}
    >
      {/* Items share the width, so five or six labelled items fit a 360px phone. */}
      <div className="g-glass g-tabbar">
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
