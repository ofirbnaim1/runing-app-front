import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Desktop shell breakpoint: rail + top bar at 1024px and wider, header + bottom dock below. */
export const DESKTOP_SHELL_QUERY = '(min-width: 1024px)';

const ShellTopbarSlotContext = createContext<HTMLElement | null>(null);

export const ShellTopbarSlotProvider = ShellTopbarSlotContext.Provider;

/**
 * Renders its children into the right-hand action slot of the desktop top bar
 * (e.g. <ShellTopbarActions><Link className="g-btn g-btn-accent" ...>New workout</Link></ShellTopbarActions>).
 * The slot is desktop-only: on mobile put the same action in <PageHeader actions> (use
 * useIsDesktopShell() or `lg:hidden` to avoid showing it twice).
 */
export function ShellTopbarActions({ children }: { children: ReactNode }) {
  const target = useContext(ShellTopbarSlotContext);
  return target ? createPortal(children, target) : null;
}

function subscribe(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const media = window.matchMedia(DESKTOP_SHELL_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function getSnapshot() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(DESKTOP_SHELL_QUERY).matches
    : false;
}

/** True when the desktop shell (side rail + top bar) is showing. */
export function useIsDesktopShell(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
