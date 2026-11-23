import { useEffect, useRef, useState, type RefObject } from 'react';
import { Link, useLocation } from 'react-router';
import { usePrimaryNav } from './shell/usePrimaryNav';
import { NavItemIcon } from './shell/NavItemIcon';
import { dockShift, isKeyboardField, isKeyboardOpen } from './shell/keyboard-field';
import { t } from '../i18n/i18n.ts';
import { navBadge, type NavBadges } from '../navigation/primaryNavigation.ts';
import { pageScroller } from '../navigation/pageScroll.ts';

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
    const sync = (afterFocusOut = false) => {
      if (viewport) {
        // A rotation or resize starts a new baseline; otherwise remember the tallest (keyboard closed) height.
        if (Math.abs(viewport.width - width) > 1) { width = viewport.width; tallest = viewport.height; }
        tallest = Math.max(tallest, viewport.height);
      }
      const active = document.activeElement;
      const fieldFocused = isKeyboardField(active) && Boolean(active?.isConnected);
      const next = isKeyboardOpen(fieldFocused, viewport ? viewport.height : null, tallest);
      // iOS can leave the page shifted after the keyboard closes: fixed bars sit mid-screen and taps land on
      // the wrong element. Re-setting the scroll position puts the layout back under the finger. Only right after
      // the keyboard closes: the viewport also resizes while the page scrolls (browser toolbar), and a scrollTo
      // then stops the momentum and jerks the page.
      // In the installed app the document never scrolls (the shell does), so its right place is the very top.
      if (viewport && !next && (wasOpen || (afterFocusOut && viewport.offsetTop > 0))) {
        window.scrollTo(window.scrollX, pageScroller() === document.scrollingElement ? window.scrollY : 0);
      }
      wasOpen = next;
      setOpen(next);
    };
    const onChange = () => sync();
    const onFocusOut = () => window.setTimeout(() => sync(true), 0);
    sync();
    document.addEventListener('focusin', onChange);
    document.addEventListener('focusout', onFocusOut);
    viewport?.addEventListener('resize', onChange);
    return () => {
      document.removeEventListener('focusin', onChange);
      document.removeEventListener('focusout', onFocusOut);
      viewport?.removeEventListener('resize', onChange);
    };
  }, [pathname]);
  return open;
}

/**
 * Keeps the dock on the bottom of what the user sees. After the keyboard closes iOS can keep the layout viewport
 * at its keyboard-open height, so a plain `bottom: 0` floats mid-screen; the dock is measured against the visual
 * viewport and moved by a keyboard-sized difference whenever the viewport, focus or page visibility changes.
 */
function useDockPinned(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const viewport = window.visualViewport ?? null;
    const nav = ref.current;
    if (!viewport || !nav) return;
    let shift = 0;
    let frame = 0;
    const pin = () => {
      frame = 0;
      if (nav.getClientRects().length === 0) return; // hidden on desktop
      const next = dockShift(nav.getBoundingClientRect().bottom, shift, viewport.offsetTop + viewport.height, viewport.scale);
      if (next === shift) return;
      shift = next;
      nav.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : '';
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(pin); };
    // While the page scrolls the dock is left to the browser; a scroll only re-measures to drop a shift once iOS
    // has put the layout viewport back.
    const onScroll = () => { if (shift) schedule(); };
    // The keyboard animates away over ~300ms, and a resumed app settles its viewport late; measure again after both.
    const settle = () => { schedule(); for (const ms of [350, 800, 1600]) window.setTimeout(schedule, ms); };
    const onVisible = () => { if (document.visibilityState === 'visible') settle(); };
    schedule();
    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', onScroll);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', settle);
    window.addEventListener('pageshow', settle);
    window.addEventListener('focus', settle);
    // A stale measure is corrected by the next touch at the latest.
    window.addEventListener('touchstart', schedule, { passive: true });
    document.addEventListener('focusout', settle);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', settle);
      window.removeEventListener('pageshow', settle);
      window.removeEventListener('focus', settle);
      window.removeEventListener('touchstart', schedule);
      document.removeEventListener('focusout', settle);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [ref]);
}

/**
 * Mobile / tablet primary navigation: a floating, rounded capsule of translucent glass above the bottom edge.
 * Items and role rules come from navigation/primaryNavigation.ts (shared with the desktop SideRail).
 */
export function BottomNav({ badges = {} }: { badges?: NavBadges }) {
  const navItems = usePrimaryNav();
  const keyboardOpen = useKeyboardOpen();
  const navRef = useRef<HTMLElement>(null);
  useDockPinned(navRef);

  return (
    <nav
      ref={navRef}
      aria-label={t('Primary')}
      className={`fixed inset-x-0 bottom-0 z-40 [transform:translateZ(0)] lg:hidden${keyboardOpen ? ' invisible opacity-0' : ''}`}
      data-glass="nav-dock"
      // The coach's screenshot of the athlete view shows the workout, not the app's tab bar.
      data-capture-skip="true"
      data-keyboard-open={keyboardOpen ? 'true' : undefined}
    >
      {/* Items share the width, so five or six labelled items fit a 360px phone. */}
      <div className="g-tabbar">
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
      </div>
    </nav>
  );
}
