import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';
import {
  keepsScrollPosition,
  nextScrollSettleStep,
  readTrail,
  recordNavigation,
  writeTrail,
  type TrailLocation,
} from './historyTrail.ts';
import { onPageScroll, pageMaxScroll, pageScrollTop, pageScroller, scrollPageTo } from './pageScroll.ts';

const SCROLL_MEMORY_LIMIT = 100;
const STOP_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

// Last known page scroll position per history entry (location.key), for this page load.
const scrollPositions = new Map<string, number>();

function rememberScroll(key: string, y: number) {
  scrollPositions.delete(key);
  scrollPositions.set(key, y);
  if (scrollPositions.size > SCROLL_MEMORY_LIMIT) {
    const oldest = scrollPositions.keys().next().value;
    if (oldest !== undefined) {
      scrollPositions.delete(oldest);
    }
  }
}

/**
 * Rendered once by the root layout route, after <ScrollRestoration />. It records the history
 * trail used by the page Back control, keeps the scroll position on same-screen URL updates and,
 * after a step back, keeps nudging the window to the saved position while late data renders.
 */
export function NavigationMemory() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const previousRef = useRef<TrailLocation | null>(null);
  const keyRef = useRef(location.key);
  const settlingRef = useRef(false);

  useEffect(() => {
    const onScroll = () => {
      if (!settlingRef.current) {
        rememberScroll(keyRef.current, pageScrollTop());
      }
    };
    return onPageScroll(onScroll);
  }, []);

  // Layout effect: runs after <ScrollRestoration>'s own one (an earlier sibling) and before paint.
  useLayoutEffect(() => {
    const previous = previousRef.current;
    const current: TrailLocation = { key: location.key, pathname: location.pathname, search: location.search };
    const trail = readTrail();
    const nextTrail = recordNavigation(trail, navigationType, current, previous);
    if (nextTrail !== trail) {
      writeTrail(nextTrail);
    }
    previousRef.current = current;
    keyRef.current = location.key;

    if (previous && keepsScrollPosition(navigationType, previous, location)) {
      const y = scrollPositions.get(previous.key) ?? 0;
      scrollPageTo(y);
      rememberScroll(location.key, y);
      return undefined;
    }

    const targetY = navigationType === 'POP' ? scrollPositions.get(location.key) ?? 0 : 0;
    if (targetY <= 0) {
      // <ScrollRestoration> only moves the window; in the installed app the page scrolls inside the shell, so a new
      // screen starts at the top here (a #hash target is scrolled into view by the screen itself).
      if (previous && !location.hash && pageScroller() !== document.scrollingElement) {
        scrollPageTo(0);
      }
      return undefined;
    }

    let frame = 0;
    let interacted = false;
    let stopped = false;
    const started = performance.now();
    const onInput = () => {
      interacted = true;
    };
    // record=false when leaving the entry mid-settle: the window already shows the next screen.
    const stop = (record: boolean) => {
      if (stopped) {
        return;
      }
      stopped = true;
      settlingRef.current = false;
      cancelAnimationFrame(frame);
      STOP_EVENTS.forEach((name) => window.removeEventListener(name, onInput, true));
      if (record) {
        rememberScroll(location.key, pageScrollTop());
      }
    };
    const tick = () => {
      const step = nextScrollSettleStep({
        targetY,
        currentY: pageScrollTop(),
        maxY: pageMaxScroll(),
        elapsedMs: performance.now() - started,
        userInteracted: interacted,
      });
      if (step === 'done') {
        stop(true);
        return;
      }
      if (step === 'scroll') {
        scrollPageTo(targetY);
      }
      frame = requestAnimationFrame(tick);
    };

    settlingRef.current = true;
    STOP_EVENTS.forEach((name) => window.addEventListener(name, onInput, { capture: true, passive: true }));
    frame = requestAnimationFrame(tick);
    return () => stop(false);
    // location.key identifies the entry; the other fields change with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  return null;
}
