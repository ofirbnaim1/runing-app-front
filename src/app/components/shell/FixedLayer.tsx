import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Renders `position: fixed` UI (floating docks, toasts, bars) straight into <body>.
 *
 * A fixed element is positioned against the nearest ancestor that has a transform, filter or
 * backdrop-filter, not against the screen. The glass cards and the desktop main panel are blurred, so a
 * fixed bar left inside one of them scrolls with the page instead of staying put. Outside a browser
 * (server render, unit tests) there is no document and the children render in place.
 */
export function FixedLayer({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return <>{children}</>;
  return createPortal(children, document.body);
}
