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
 * The splash's own height in the installed iPhone app, else null (it fills the window).
 * Owner's screen recording 2026-12-14: half a second into the fill the logo jumped about 32pt lower. iOS 26.0 makes
 * the window shorter by the top safe area until the app's first screen is built (glass.css cures it then), and the
 * splash was centred in whatever the window was at each moment. The screen's height never changes, and the cut is at
 * the bottom, so a splash that tall keeps the logo where it is.
 */
export function splashStillHeight(env: {
  standalone: boolean | undefined;
  screenHeight: number;
  innerWidth: number;
  innerHeight: number;
}): number | null {
  // navigator.standalone exists only on iOS; elsewhere the screen is taller than the app (system bars).
  if (env.standalone !== true) return null;
  // The screen's height is the portrait one whichever way the phone is held.
  if (!(env.innerHeight > env.innerWidth)) return null;
  const gap = env.screenHeight - env.innerHeight;
  // The window is the screen, or the screen less the top safe area. Anything else is not the case this is for.
  if (!(env.screenHeight > 0) || gap < 0 || gap > 120) return null;
  return env.screenHeight;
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
