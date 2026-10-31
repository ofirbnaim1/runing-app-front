import { useEffect, useSyncExternalStore } from 'react';

// P2: while any screen-sized loader is on screen, a thin bar runs along the top edge. Loaders register with
// useTopLoadingBar(); the bar itself is mounted once in App.
let active = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => active > 0;

export function useTopLoadingBar(enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;
    active += 1;
    notify();
    return () => { active -= 1; notify(); };
  }, [enabled]);
}

// Holds the bar from outside React (a screen's code still downloading); call the result once done. The bar
// only shows past its 250ms delay. The count changes after the current render, never during it.
export function holdTopLoadingBar() {
  let held = true;
  queueMicrotask(() => { active += 1; notify(); });
  return () => {
    if (!held) return;
    held = false;
    queueMicrotask(() => { active -= 1; notify(); });
  };
}

export function TopLoadingBar() {
  const show = useSyncExternalStore(subscribe, snapshot, () => false);
  return show ? <div className="rc-topbar rc-delayed" aria-hidden="true" data-testid="top-loading-bar" /> : null;
}
