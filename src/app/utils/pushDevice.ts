import { reportAppState, savePushSubscription } from '../api/notifications';
import { maybeReportAppState } from './appMoveReport';
import { t } from '../i18n/i18n.ts';
import { describeDevice, isIosDevice, urlBase64ToUint8Array } from './pushSupport';

// Browser-side Web Push steps shared by the "phone notifications" card and the first-run notifications prompt.

export function readPushEnvironment() {
  const nav = typeof navigator === 'undefined' ? null : navigator;
  const standalone = typeof window !== 'undefined'
    && (((nav as unknown as { standalone?: boolean } | null)?.standalone === true)
      || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches));
  return {
    isIos: nav ? isIosDevice(nav.userAgent, nav.platform, nav.maxTouchPoints) : false,
    isStandalone: standalone,
    hasServiceWorker: !!nav && 'serviceWorker' in nav,
    hasPushManager: typeof window !== 'undefined' && 'PushManager' in window,
    hasNotification: typeof window !== 'undefined' && 'Notification' in window,
    permission: (typeof Notification === 'undefined' ? 'default' : Notification.permission) as 'default' | 'granted' | 'denied',
  };
}

// Turning notifications off in You is remembered on this device, so the app never re-subscribes it by itself.
const optOutKey = "rc.pushOff";

export function pushTurnedOffHere(): boolean {
  try {
    return localStorage.getItem(optOutKey) === "1";
  } catch {
    return false;
  }
}

export function rememberPushTurnedOff(off: boolean) {
  try {
    if (off) localStorage.setItem(optOutKey, "1");
    else localStorage.removeItem(optOutKey);
  } catch {
    // Private mode: nothing to remember.
  }
}

// The endpoint last saved from this device. A browser can drop its subscription and hand out a new endpoint while
// the push service keeps accepting messages for the old one, so the server is told which endpoint to replace.
const savedEndpointKey = "rc.pushEndpoint";

function readSavedEndpoint(): string {
  try {
    return localStorage.getItem(savedEndpointKey) || "";
  } catch {
    return "";
  }
}

function rememberSavedEndpoint(endpoint: string) {
  try {
    localStorage.setItem(savedEndpointKey, endpoint);
  } catch {
    // Private mode: the next open saves it again.
  }
}

/** The previously saved endpoint the server should drop, if this device's endpoint changed. */
export function endpointToReplace(saved: string, current: string): string | undefined {
  return saved && saved !== current ? saved : undefined;
}

/** True when this device's subscription is not the one last saved on the server. */
export function pushEndpointChanged(subscription: PushSubscription): boolean {
  return subscription.endpoint !== readSavedEndpoint();
}

/** Push can work in this browser at all (an iPhone needs the home-screen app). */
export function canUsePush(env: ReturnType<typeof readPushEnvironment>): boolean {
  return env.hasServiceWorker && env.hasPushManager && env.hasNotification && !(env.isIos && !env.isStandalone);
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  try {
    const registration = await navigator.serviceWorker.ready;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

/** Subscribes this browser (permission must already be granted) and stores the subscription on the server. */
export async function subscribeThisDevice(publicKey: string): Promise<void> {
  const registration = await navigator.serviceWorker.ready;
  const subscription = (await registration.pushManager.getSubscription())
    ?? (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
    }));
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) {
    throw new Error(t('Something went wrong. Please try again.'));
  }
  rememberPushTurnedOff(false);
  await savePushSubscription({
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
    deviceLabel: describeDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints),
    replacesEndpoint: endpointToReplace(readSavedEndpoint(), json.endpoint),
  });
  rememberSavedEndpoint(json.endpoint);
  // On coachofir.com the device reports its new state: installed with push on is what the coach is told about.
  void maybeReportAppState(reportAppState);
}
