// The page Back control steps back through browser history when it knows where that goes, so the
// previous screen comes back with its query string and scroll position. Without that knowledge
// (direct entry, a deep link, a reload in a fresh tab) it falls back to a route push.
//
// The router does not expose the previous history entry, so the app keeps a small trail:
// for each entry (location.key) the in-app entry that came before it. Pure functions here,
// the browser store at the bottom; the recorder lives in the root layout route (routes.tsx).
import { routePath, type BackNavigationTarget } from './backNavigation.ts';

export type NavigationKind = 'PUSH' | 'REPLACE' | 'POP';

export type TrailLocation = {
  key: string;
  pathname: string;
  search: string;
};

export type TrailEntry = {
  pathname: string;
  search: string;
};

/** location.key -> the entry before it. */
export type HistoryTrail = Record<string, TrailEntry>;

export type BackAction = { kind: 'history' } | { kind: 'route'; to: string };

export const TRAIL_LIMIT = 60;

// Never a sensible place to step back to: sign-in and one-shot flows.
const TRANSIENT_PATHS = new Set([
  '/login',
  '/welcome',
  '/change-password',
  '/connect-garmin',
  '/garmin-loading',
  '/garmin-success',
  '/garmin-error',
]);

function trimTrail(trail: HistoryTrail): HistoryTrail {
  const keys = Object.keys(trail);
  if (keys.length <= TRAIL_LIMIT) {
    return trail;
  }

  const kept: HistoryTrail = {};
  keys.slice(keys.length - TRAIL_LIMIT).forEach((key) => {
    kept[key] = trail[key];
  });
  return kept;
}

/**
 * The trail after a navigation. PUSH: the new entry's predecessor is the screen we left.
 * REPLACE: the new entry takes over the replaced entry's predecessor. POP: unchanged.
 */
export function recordNavigation(
  trail: HistoryTrail,
  kind: NavigationKind,
  current: TrailLocation,
  previous: TrailLocation | null,
): HistoryTrail {
  if (!previous || previous.key === current.key || kind === 'POP') {
    return trail;
  }

  if (kind === 'PUSH') {
    const next = { ...trail };
    delete next[current.key];
    next[current.key] = { pathname: previous.pathname, search: previous.search };
    return trimTrail(next);
  }

  const inherited = trail[previous.key];
  if (!inherited) {
    return trail;
  }

  const next = { ...trail };
  delete next[current.key];
  next[current.key] = inherited;
  return trimTrail(next);
}

export function previousEntryFor(trail: HistoryTrail, key: string): TrailEntry | null {
  return Object.prototype.hasOwnProperty.call(trail, key) ? trail[key] : null;
}

/**
 * History back only when the entry before this one is the screen the Back label names, so the
 * label never lies. Anything else (unknown, a sign-in page, another screen) goes to the target.
 */
export function resolveBackAction(target: BackNavigationTarget, previous: TrailEntry | null): BackAction {
  const targetPath = routePath(target.to);
  if (previous && targetPath && !TRANSIENT_PATHS.has(previous.pathname) && previous.pathname === targetPath) {
    return { kind: 'history' };
  }

  return { kind: 'route', to: target.to };
}

/**
 * Same-screen URL updates (a filter, tab or selection written to the query string) keep the
 * scroll position; <ScrollRestoration> would otherwise jump to the top on every new entry.
 * A hash still scrolls to its element.
 */
export function keepsScrollPosition(
  kind: NavigationKind,
  previous: { pathname: string } | null,
  current: { pathname: string; hash?: string },
): boolean {
  return kind !== 'POP' && Boolean(previous) && previous?.pathname === current.pathname && !current.hash;
}

// ---------------------------------------------------------------------------------------------
// Late scroll restore. <ScrollRestoration> restores right after render, but these screens load
// their data after mount, so the page is still short and the position gets clamped. After a
// history step back the shell keeps nudging the window to the saved position while content grows.

export const SCROLL_SETTLE_MS = 2500;

export type ScrollSettleInput = {
  targetY: number;
  currentY: number;
  maxY: number;
  elapsedMs: number;
  userInteracted: boolean;
};

export type ScrollSettleStep = 'scroll' | 'wait' | 'done';

export function nextScrollSettleStep({ targetY, currentY, maxY, elapsedMs, userInteracted }: ScrollSettleInput): ScrollSettleStep {
  if (userInteracted || elapsedMs > SCROLL_SETTLE_MS || targetY <= 0) {
    return 'done';
  }

  if (Math.abs(currentY - targetY) <= 2) {
    return 'done';
  }

  return maxY >= targetY ? 'scroll' : 'wait';
}

// ---------------------------------------------------------------------------------------------
// Browser store (sessionStorage, per tab like browser history). Every access is guarded: private
// windows and blocked storage just fall back to memory.

const TRAIL_STORAGE_KEY = 'runningapp.history-trail';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

let memoryTrail: HistoryTrail | null = null;

function sessionStore(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function parseTrail(raw: string | null): HistoryTrail {
  if (!raw) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    const trail: HistoryTrail = {};
    Object.entries(parsed as Record<string, unknown>).forEach(([key, value]) => {
      const entry = value as Partial<TrailEntry> | null;
      if (entry && typeof entry.pathname === 'string' && typeof entry.search === 'string') {
        trail[key] = { pathname: entry.pathname, search: entry.search };
      }
    });
    return trail;
  } catch {
    return {};
  }
}

export function readTrail(storage: StorageLike | null = sessionStore()): HistoryTrail {
  if (memoryTrail) {
    return memoryTrail;
  }

  let raw: string | null = null;
  try {
    raw = storage?.getItem(TRAIL_STORAGE_KEY) ?? null;
  } catch {
    raw = null;
  }
  memoryTrail = parseTrail(raw);
  return memoryTrail;
}

export function writeTrail(trail: HistoryTrail, storage: StorageLike | null = sessionStore()) {
  memoryTrail = trail;
  try {
    storage?.setItem(TRAIL_STORAGE_KEY, JSON.stringify(trail));
  } catch {
    // Memory still has it for this page load.
  }
}

/** Test hook: forget the in-memory copy. */
export function resetTrailMemory() {
  memoryTrail = null;
}
