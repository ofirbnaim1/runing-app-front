import { APP_MOVED_REPORTED_KEY, isInstalledApp, readFlag, shouldReportAppMoved, writeFlag } from './appMove';

/** Fire-and-forget: reports the move at most once per device; never throws and never surfaces errors. */
export async function maybeReportAppMoved(report: () => Promise<unknown>): Promise<void> {
  try {
    if (typeof window === 'undefined' || typeof Notification === 'undefined' || !('serviceWorker' in navigator)) return;
    if (!shouldReportAppMoved({ hostname: window.location.hostname, installed: isInstalledApp(), permission: Notification.permission, subscribed: true, alreadyReported: readFlag(APP_MOVED_REPORTED_KEY) })) return;
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return;
    await report();
    writeFlag(APP_MOVED_REPORTED_KEY);
  } catch {
    // Silent by design.
  }
}
