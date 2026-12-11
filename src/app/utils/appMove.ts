// The app moved from running-app1.pages.dev to coachofir.com. Installed copies and push subscriptions are
// per-origin, so nothing redirects: the old origin shows a notice, the new one reports that it is set up.
// Pure helpers (no React) so they run under `node --test`.

export const OLD_APP_HOST = 'running-app1.pages.dev';
export const NEW_APP_URL = 'https://coachofir.com';
export const OLD_DOMAIN_NOTICE_KEY = 'rc.oldDomainNotice.dismissed';

export function isOldAppHost(hostname: string): boolean {
  return hostname.trim().toLowerCase() === OLD_APP_HOST;
}

export function isNewAppHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return host === 'coachofir.com' || host === 'www.coachofir.com';
}

/** Installed to the home screen: display-mode standalone, or iOS navigator.standalone. */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false;
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true;
  return standalone || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
}

export function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

export function writeFlag(key: string): void {
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // Storage can be blocked; the flag is only a convenience.
  }
}

/** The old-domain notice shows only in the installed app on the old origin, until dismissed. */
export function shouldShowOldDomainNotice(env: { hostname: string; installed: boolean; dismissed: boolean }): boolean {
  return isOldAppHost(env.hostname) && env.installed && !env.dismissed;
}

export const APP_STATE_REPORTED_KEY = 'rc.appState.reported';

export type AppState = { installed: boolean; pushOn: boolean };

/**
 * What this device tells the backend from the new origin, so the coach sees the one step that is missing
 * (not installed / notifications off). Null on any other host, and when this exact state was already reported.
 * Push counts only with a granted permission and a live subscription.
 */
export function appStateToReport(env: { hostname: string; installed: boolean; permission: string; subscribed: boolean; lastReported: string | null }): (AppState & { key: string }) | null {
  if (!isNewAppHost(env.hostname)) return null;
  const pushOn = env.permission === 'granted' && env.subscribed;
  const key = `${env.installed ? 1 : 0}${pushOn ? 1 : 0}`;
  return key === env.lastReported ? null : { installed: env.installed, pushOn, key };
}
