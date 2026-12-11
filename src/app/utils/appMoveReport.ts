import { APP_STATE_REPORTED_KEY, appStateToReport, isInstalledApp, type AppState } from './appMove';

function readLast(): string | null {
  try {
    return window.localStorage.getItem(APP_STATE_REPORTED_KEY);
  } catch {
    return null;
  }
}

/** A live push subscription on this device. Asked only with a granted permission, so it never waits on a missing worker. */
async function hasSubscription(permission: string): Promise<boolean> {
  if (permission !== 'granted' || !('serviceWorker' in navigator)) return false;
  const registration = await navigator.serviceWorker.ready;
  return (await registration.pushManager.getSubscription()) != null;
}

/**
 * Fire-and-forget: tells the backend what this device is on coachofir.com (installed? notifications on?),
 * once per state. Never throws and never surfaces errors. A browser tab without the Notification API
 * (iOS Safari) still reports "not installed".
 */
export async function maybeReportAppState(report: (state: AppState) => Promise<unknown>): Promise<void> {
  try {
    if (typeof window === 'undefined') return;
    const permission = typeof Notification === 'undefined' ? 'default' : Notification.permission;
    const lastReported = readLast();
    const env = { hostname: window.location.hostname, installed: isInstalledApp(), permission, lastReported };
    // Nothing to say on another host: skip the subscription lookup too.
    if (!appStateToReport({ ...env, subscribed: false, lastReported: null })) return;
    const state = appStateToReport({ ...env, subscribed: await hasSubscription(permission) });
    if (!state) return;
    await report({ installed: state.installed, pushOn: state.pushOn });
    try {
      window.localStorage.setItem(APP_STATE_REPORTED_KEY, state.key);
    } catch {
      // Storage can be blocked: the report is idempotent, it just repeats.
    }
  } catch {
    // Silent by design.
  }
}
