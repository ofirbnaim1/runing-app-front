import { lazy, type ComponentType } from 'react';
import { holdTopLoadingBar } from '../components/brand/TopLoadingBar';

// A route's screen whose code downloads on first render (loaders in routeChunks.ts). Navigations run as
// transitions, so the current screen stays up while the next one downloads; past 250ms the top bar shows.

let screensAwaited = 0;
const reloading = new Promise<never>(() => undefined);

// A chunk that no longer exists (the app was deployed while this page was open) fails to import. When a
// screen is waiting on it, the boot guard in index.html clears the service worker and reloads, once per
// session; a failed prefetch alone never reloads the page.
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    const heal = (window as Window & { __rcHealChunk?: () => boolean }).__rcHealChunk;
    if (screensAwaited > 0 && heal?.()) event.preventDefault();
  });
}

export function lazyScreen<K extends PropertyKey, M extends { [P in K]: ComponentType<any> }>(load: () => Promise<M>, name: K) {
  return lazy(() => {
    screensAwaited += 1;
    const release = holdTopLoadingBar();
    return load()
      // No module means the reload above is on its way: keep the current screen until it happens.
      .then((module) => (module ? { default: module[name] } : reloading))
      .finally(() => {
        screensAwaited -= 1;
        release();
      });
  });
}
