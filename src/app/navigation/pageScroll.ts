import { useLayoutEffect } from 'react';

/**
 * Where the page scrolls.
 *
 * In the installed phone app the page scrolls inside the app shell (`.g-shell`), not the document. iOS 26 moves
 * `position: fixed` / `sticky` bars while the document scrolls (the tab bar jumped and rode with the content, the
 * questionnaire footer too), and correcting them from script after every scroll kept coming back. When the document
 * never scrolls there is nothing for iOS to drag the bars along with. In Safari and on the computer the document
 * still scrolls (Safari needs it to fold its own toolbar), so every reader here falls back to the window.
 */
export const SHELL_SCROLL_ATTR = 'data-page-scroll';
const SHELL_SELECTOR = '.g-shell';
const PHONE_MAX_WIDTH = 1023.98;

/** Installed home-screen app (iOS sets navigator.standalone, the rest report display-mode). */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window.navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
  return typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
}

/** The shell scrolls in the installed app below the desktop breakpoint, where the bottom tab bar is on screen. */
export function wantsShellScroll(installed: boolean, width: number): boolean {
  return installed && width <= PHONE_MAX_WIDTH;
}

function shellScroller(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  if (document.documentElement.getAttribute(SHELL_SCROLL_ATTR) !== 'shell') return null;
  return document.querySelector<HTMLElement>(SHELL_SELECTOR);
}

/** The element that scrolls the page: the shell in the installed app, else the document. */
export function pageScroller(): HTMLElement {
  return shellScroller() ?? (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

export function pageScrollTop(): number {
  const shell = shellScroller();
  return shell ? shell.scrollTop : window.scrollY;
}

/** Height of the scrolled area on screen. */
export function pageViewportHeight(): number {
  const shell = shellScroller();
  return shell ? shell.clientHeight : window.innerHeight;
}

export function pageMaxScroll(): number {
  const scroller = pageScroller();
  return Math.max(0, scroller.scrollHeight - pageViewportHeight());
}

export function scrollPageTo(top: number, behavior: ScrollBehavior = 'auto'): void {
  const shell = shellScroller();
  if (shell) shell.scrollTo({ top, behavior });
  else window.scrollTo({ top, behavior });
}

export function scrollPageBy(delta: number): void {
  const shell = shellScroller();
  if (shell) shell.scrollBy(0, delta);
  else window.scrollBy(0, delta);
}

/** Stops the page under a full-screen layer from scrolling (the body and, in the installed app, the shell). */
export function lockPageScroll(): () => void {
  const targets = [document.body, shellScroller()].filter((el): el is HTMLElement => Boolean(el));
  const previous = targets.map((el) => el.style.overflow);
  targets.forEach((el) => { el.style.overflow = 'hidden'; });
  return () => targets.forEach((el, i) => { el.style.overflow = previous[i]; });
}

/**
 * Calls `listener` whenever the page scrolls, wherever it scrolls (the shell may appear after the listener is added).
 * Element scroll events do not bubble, so one capturing listener on the document hears both.
 */
export function onPageScroll(listener: () => void): () => void {
  const handler = (event: Event) => {
    const target = event.target;
    if (target === document || target === document.documentElement || target === document.body) {
      if (!shellScroller()) listener();
      return;
    }
    if (target instanceof Element && target === shellScroller()) listener();
  };
  document.addEventListener('scroll', handler, { capture: true, passive: true });
  return () => document.removeEventListener('scroll', handler, { capture: true });
}

/**
 * Rendered by the app shell: turns shell scrolling on while it is mounted in the installed phone app (screens outside
 * the shell, such as sign-in, keep the document scroll), and follows rotation / resizing across the breakpoint.
 */
export function useShellScroll(): void {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      const on = wantsShellScroll(isInstalledApp(), window.innerWidth);
      const was = root.getAttribute(SHELL_SCROLL_ATTR) === 'shell';
      if (on === was) return;
      // Carry the position over, so a rotation does not jump the reader to the top.
      const top = on ? window.scrollY : pageScrollTop();
      if (on) root.setAttribute(SHELL_SCROLL_ATTR, 'shell');
      else root.removeAttribute(SHELL_SCROLL_ATTR);
      if (on) { window.scrollTo(0, 0); shellScroller()?.scrollTo(0, top); } else window.scrollTo(0, top);
    };
    sync();
    window.addEventListener('resize', sync);
    return () => {
      window.removeEventListener('resize', sync);
      root.removeAttribute(SHELL_SCROLL_ATTR);
    };
  }, []);
}
