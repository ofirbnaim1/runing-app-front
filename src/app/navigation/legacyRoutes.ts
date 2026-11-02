// Legacy routes -> their new homes in the redesigned information architecture (approved report: old URLs
// keep working). Old links from notifications, WhatsApp and bookmarks must never break.
//
// Every row has a `status`:
//   'wired'   the redirect is live: routes.tsx mounts a <LegacyRedirect> at `from`.
//   'pending' the destination screen does not exist yet. The old screen still serves `from`; the screen
//             wave that builds the destination flips the row to 'wired' AND deletes the old route in
//             routes.tsx (legacyRoutes.test.ts fails if both exist).
//   'stays'   the route is kept as is (listed so the table is the whole picture).
//
// Pure module (no React), so the table shape and the URL merging are unit-tested.

export type LegacyRouteStatus = 'wired' | 'pending' | 'stays';

export type LegacyRoute = {
  /** The old path, exactly as mounted in routes.tsx. */
  from: string;
  /** The new location: a path with an optional fixed query and hash. */
  to: string;
  status: LegacyRouteStatus;
  /** Which screen wave makes the destination real (documentation for the flip). */
  wave: string;
  note: string;
};

/** The canonical path of the "You" screen (profile + settings); /profile and /settings redirect here. */
export const ME_PATH = '/me';

export const LEGACY_ROUTES: readonly LegacyRoute[] = [
  { from: '/week', to: '/workouts', status: 'wired', wave: '1', note: 'Workouts, week view (absorbs the "My week" screen); ?week=<day> still picks the week' },
  { from: '/calendar', to: '/workouts', status: 'wired', wave: '5', note: 'Workouts (the calendar and the history list are one athlete screen); ?date= and ?view= carry over' },
  { from: '/weekly', to: '/progress', status: 'wired', wave: '2', note: 'Progress, "Weekly" tab (the old weekly comparison screen)' },
  { from: '/profile', to: ME_PATH, status: 'wired', wave: '2', note: 'You (profile editing opens in a sheet)' },
  { from: '/settings', to: ME_PATH, status: 'wired', wave: '2', note: 'You (profile + settings)' },
  { from: '/planning/day', to: '/planning?tab=day', status: 'wired', wave: '3', note: "Today, 'Today workouts' tab" },
  { from: '/planning/groups', to: '/planning/athletes?tab=groups', status: 'wired', wave: '3', note: 'Athletes, "Groups" tab' },
  { from: '/planning/members', to: `${ME_PATH}?section=club`, status: 'wired', wave: '4', note: 'Club coach management moves into You' },
  { from: '/planning/payments', to: '/planning/athletes?tab=payments', status: 'wired', wave: '3', note: 'Athletes, "Payments" tab (coach only)' },
  { from: '/planning/planned-workouts', to: '/planning/templates', status: 'wired', wave: '4', note: 'Library (the "Planned workouts" screen is removed; older planned workouts sit at the bottom of the Library)' },
  { from: '/dashboard', to: '/', status: 'wired', wave: '-', note: 'Home (the old dashboard path)' },
  { from: '/coach', to: '/planning', status: 'wired', wave: '-', note: 'Today, the coach workspace home (the old coach entry screen)' },
  // Already live before the redesign: the old athletes list moved into Planning.
  { from: '/coach/athletes', to: '/planning/athletes', status: 'wired', wave: '0', note: 'The old athletes list moved into Planning' },
];

export function wiredLegacyRoutes(table: readonly LegacyRoute[] = LEGACY_ROUTES): LegacyRoute[] {
  return table.filter((route) => route.status === 'wired');
}

export function pendingLegacyRoutes(table: readonly LegacyRoute[] = LEGACY_ROUTES): LegacyRoute[] {
  return table.filter((route) => route.status === 'pending');
}

function splitTarget(to: string): { pathname: string; search: string; hash: string } {
  const hashAt = to.indexOf('#');
  const beforeHash = hashAt === -1 ? to : to.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : to.slice(hashAt);
  const queryAt = beforeHash.indexOf('?');
  return {
    pathname: queryAt === -1 ? beforeHash : beforeHash.slice(0, queryAt),
    search: queryAt === -1 ? '' : beforeHash.slice(queryAt),
    hash,
  };
}

/**
 * The URL to open for an old link: the new path with the old link's query and hash carried over.
 * A parameter the destination fixes itself (for example ?tab=payments) wins over the old link's value;
 * a hash on the old link wins over the destination's (it is the anchor the sender meant).
 */
export function resolveLegacyTarget(to: string, current: { search?: string; hash?: string }): string {
  const target = splitTarget(to);
  const merged = new URLSearchParams(current.search ?? '');
  new URLSearchParams(target.search).forEach((value, key) => merged.set(key, value));
  const search = merged.toString();
  const hash = current.hash && current.hash !== '#' ? current.hash : target.hash;
  return `${target.pathname}${search ? `?${search}` : ''}${hash}`;
}

/** The table row for a path, ignoring case and a trailing slash like the router does. */
export function findLegacyRoute(pathname: string, table: readonly LegacyRoute[] = LEGACY_ROUTES): LegacyRoute | null {
  const normalized = (pathname.toLowerCase().replace(/\/+$/, '') || '/');
  return table.find((route) => route.from === normalized) ?? null;
}
