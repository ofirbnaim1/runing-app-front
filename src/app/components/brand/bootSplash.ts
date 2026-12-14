// The boot splash runs once per start of the app (owner 2026-12-13: it played twice, "it should be smooth, once").
// A new version that takes over waits until the app is in the background, so the person never sees the app restart in
// front of them. That holds under the splash too (owner 2026-12-14: on the sign-in screen the logo showed, went away
// and showed again): the page takes about half a second to come back after a reload, and the splash is gone meanwhile.
// A reload that does happen under the splash (the boot guard in index.html) carries on from where the fill was.

const KEY = 'rc.splash.at';
/** A splash start older than this is a closed app, not a reload under the splash. */
const RESUME_MS = 8000;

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
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

/**
 * A new version took over (the service worker activated): reload now only when the app is in the background;
 * otherwise on the next time it goes there. Never in front of the person, the splash included.
 */
export function reloadWhenUnseen(reload: () => void = () => window.location.reload()) {
  if (document.visibilityState === 'hidden') {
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
