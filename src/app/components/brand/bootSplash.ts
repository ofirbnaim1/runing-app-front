// The boot splash runs once per start of the app (owner 2026-12-13: it played twice, "it should be smooth, once").
// A new version that takes over while the splash is still up reloads the page under it; the splash after the reload
// carries on from where the first one was instead of starting the fill again. A new version that takes over once the
// app is showing waits until the app is in the background, so the person never sees the app restart in front of them.

const KEY = 'rc.splash.at';
/** A splash start older than this is a closed app, not a reload under the splash. */
const RESUME_MS = 8000;

let up = true;

/** When this run of the splash started (ms since epoch): the start before a reload under it, else now. */
export function splashStartedAt(now = Date.now()): number {
  try {
    const before = Number(sessionStorage.getItem(KEY));
    if (before > 0 && now - before >= 0 && now - before < RESUME_MS) return before;
    sessionStorage.setItem(KEY, String(now));
  } catch {
    // Storage blocked: the splash simply starts now.
  }
  return now;
}

/** The splash is gone: the next start of the app plays it from the beginning. */
export function splashEnded() {
  up = false;
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

/** True until the boot splash has left the screen. */
export function isSplashUp() {
  return up;
}

/**
 * A new version took over (the service worker activated): reload now while the splash still covers the screen or the
 * app is in the background; otherwise on the next time the app goes to the background.
 */
export function reloadWhenUnseen(reload: () => void = () => window.location.reload()) {
  if (isSplashUp() || document.visibilityState === 'hidden') {
    reload();
    return;
  }
  const onHide = () => {
    if (document.visibilityState !== 'hidden') return;
    document.removeEventListener('visibilitychange', onHide);
    reload();
  };
  document.addEventListener('visibilitychange', onHide);
}
