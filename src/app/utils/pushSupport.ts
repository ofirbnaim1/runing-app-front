// Pure helpers for the "phone notifications" card: what the device can do and what the card should offer.

export type PushSupportState =
  /** Browser has no service worker / Push API / Notification API (e.g. old browser, in-app webview). */
  | 'unsupported'
  /** iPhone/iPad outside the home-screen app: Web Push only works once the app is installed (iOS 16.4+). */
  | 'ios-install'
  /** The server has no VAPID keys configured. */
  | 'server-disabled'
  /** Notification permission was refused; only the browser/OS settings can change that. */
  | 'denied'
  /** Server config is still loading. */
  | 'checking'
  /** Everything is available; the person can turn notifications on. */
  | 'can-enable'
  /** This device is subscribed and permission is granted. */
  | 'enabled';

export interface PushEnvironment {
  isIos: boolean;
  /** Running as an installed app (display-mode: standalone / navigator.standalone). */
  isStandalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  permission: 'default' | 'granted' | 'denied';
  /** null while the config request is in flight. */
  serverEnabled: boolean | null;
  /** This browser already holds a push subscription. */
  subscribed: boolean;
}

export function resolvePushSupportState(env: PushEnvironment): PushSupportState {
  // On iOS the Push API does not even exist in a Safari tab, so the install hint must win over "unsupported".
  if (env.isIos && !env.isStandalone) return 'ios-install';
  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) return 'unsupported';
  if (env.serverEnabled === null) return 'checking';
  if (!env.serverEnabled) return 'server-disabled';
  if (env.permission === 'denied') return 'denied';
  if (env.subscribed && env.permission === 'granted') return 'enabled';
  return 'can-enable';
}

export function isIosDevice(userAgent: string, platform = '', maxTouchPoints = 0): boolean {
  if (/iPad|iPhone|iPod/i.test(userAgent)) return true;
  // iPadOS 13+ reports itself as a Mac with a touch screen.
  return platform === 'MacIntel' && maxTouchPoints > 1;
}

/** Short device name stored with a subscription so a person can recognise it. */
export function describeDevice(userAgent: string, platform = '', maxTouchPoints = 0): string {
  if (isIosDevice(userAgent, platform, maxTouchPoints)) return /iPad/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1) ? 'iPad' : 'iPhone';
  if (/Android/i.test(userAgent)) return 'Android';
  if (/Windows/i.test(userAgent)) return 'Windows';
  if (/Macintosh|Mac OS/i.test(userAgent)) return 'Mac';
  if (/Linux/i.test(userAgent)) return 'Linux';
  return 'Browser';
}

/** applicationServerKey for pushManager.subscribe: the VAPID public key as bytes. */
export function urlBase64ToUint8Array(value: string): Uint8Array {
  const padded = value.trim().replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.trim().length / 4) * 4, '=');
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}
