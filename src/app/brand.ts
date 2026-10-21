// The app's display name. The club owner can rename it (You > App name); the last name we saw is cached so the
// boot splash, which runs before sign-in, can write it. Change the default here (and in vite.config.ts /
// index.html for the installed app).
export const DEFAULT_APP_NAME = "Ofir's Running Club";
export const APP_NAME_MAX_LENGTH = 24;

const STORAGE_KEY = 'rc.appName';
const listeners = new Set<() => void>();

function readCached(): string {
  try {
    const value = globalThis.localStorage?.getItem(STORAGE_KEY)?.trim();
    return value ? value.slice(0, APP_NAME_MAX_LENGTH) : DEFAULT_APP_NAME;
  } catch {
    return DEFAULT_APP_NAME;
  }
}

let current = readCached();

/** The name to show right now: the club's chosen name, else the default. */
export function appName(): string {
  return current;
}

/** Apply a name from the server (null / empty = the default) and remember it for the next boot. */
export function setAppName(name: string | null | undefined) {
  const next = (name ?? '').trim() || DEFAULT_APP_NAME;
  if (typeof document !== 'undefined') document.title = next;
  if (next === current) return;
  current = next;
  try {
    if (next === DEFAULT_APP_NAME) globalThis.localStorage?.removeItem(STORAGE_KEY);
    else globalThis.localStorage?.setItem(STORAGE_KEY, next);
  } catch {
    // Private mode: the name still applies for this visit.
  }
  listeners.forEach((listener) => listener());
}

export function subscribeAppName(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
