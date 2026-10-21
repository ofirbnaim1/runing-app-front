// Small in-memory cache for GET requests, shared between screens (no library).
//
// - Entries are partitioned by user: the key includes the user (the access token), and the whole cache is
//   dropped as soon as a different user (or no user) asks for anything. One person's data is never served
//   to another. Without a user nothing is cached.
// - Fresh for FRESH_MS: served from memory, no request. Then, until STALE_MS, stale-while-revalidate: the
//   cached value is returned at once and a background request refreshes it for the next screen. Older
//   entries are a normal request.
// - Concurrent calls for the same key share one request.
// - Any mutation (non-GET) drops the entries of the resource families it can change; a GET that was in
//   flight during the mutation is not stored, so it cannot bring old data back.
// - Errors are never cached.
//
// Pure module (no axios, no env), so it is unit-tested directly; client.ts wires it to the API client.

export const FRESH_MS = 30_000;
// Long stale window: going back to a screen seen in the last 10 minutes is instant, and it refreshes behind the scenes.
export const STALE_MS = 10 * 60_000;
const MAX_ENTRIES = 200;

/** Resource families: "planning" is the coach side, "runs" the athlete-side run and dashboard data. */
export type ResourceFamily = 'planning' | 'runs';

const FAMILY_PREFIXES: Array<[string, ResourceFamily]> = [
  // The coach's own target routes live under /api/weekly-running-target/coach; they feed coach views.
  ['/api/weekly-running-target/coach', 'planning'],
  ['/api/coach', 'planning'],
  ['/api/club', 'planning'],
  ['/api/owner', 'planning'],
  ['/api/athlete', 'runs'],
  ['/api/dashboard', 'runs'],
  ['/api/workouts', 'runs'],
  ['/api/weekly-running-target', 'runs'],
  ['/api/profile', 'runs'],
  ['/api/garmin', 'runs'],
];

// A coach change can also change run data (linking a run to a workout changes the run list), so a planning
// mutation drops both families. A mutation outside the known families drops everything.
const INVALIDATES: Record<ResourceFamily, ResourceFamily[]> = {
  planning: ['planning', 'runs'],
  runs: ['runs'],
};

// POSTs that only read: they never invalidate anything.
const READ_ONLY_POSTS = [/^\/api\/comparisons\//, /preview$/];

/** The path of a request URL, without origin, query or trailing slash. */
export function pathOf(url: string): string {
  let path = (url || '').trim();
  path = path.replace(/^https?:\/\/[^/]+/i, '');
  path = path.split(/[?#]/)[0] ?? '';
  if (!path.startsWith('/')) path = `/${path}`;
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

export function resourceFamily(url: string): ResourceFamily | null {
  const path = pathOf(url);
  for (const [prefix, family] of FAMILY_PREFIXES) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return family;
  }
  return null;
}

/** The families a mutation of `method url` can change; "all" when it is unknown; [] for a read-only POST. */
export function familiesChangedBy(method: string, url: string): ResourceFamily[] | 'all' {
  const verb = (method || 'get').toLowerCase();
  if (verb === 'get' || verb === 'head' || verb === 'options') return [];
  const path = pathOf(url);
  if (verb === 'post' && READ_ONLY_POSTS.some((pattern) => pattern.test(path))) return [];
  const family = resourceFamily(path);
  return family ? INVALIDATES[family] : 'all';
}

type Primitive = string | number | boolean;

function serializeParams(params: unknown): string {
  if (!params || typeof params !== 'object') return '';
  const entries = Object.entries(params as Record<string, unknown>)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => [key, Array.isArray(value) ? value.map(String).join(',') : String(value as Primitive)] as const)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return new URLSearchParams(entries as Array<[string, string]>).toString();
}

/** Cache key of a GET: the path plus its params in a stable order (undefined and empty values dropped). */
export function requestKey(url: string, params?: unknown): string {
  const path = pathOf(url);
  const query = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : '';
  const merged = [query, serializeParams(params)].filter(Boolean).join('&');
  const sorted = merged
    ? new URLSearchParams([...new URLSearchParams(merged).entries()].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))).toString()
    : '';
  return sorted ? `${path}?${sorted}` : path;
}

type Entry = { value: unknown; storedAt: number; family: ResourceFamily | null };
type InFlight = { promise: Promise<unknown>; family: ResourceFamily | null };

export type ApiCacheOptions = { now?: () => number; freshMs?: number; staleMs?: number; maxEntries?: number };

export function createApiCache(options: ApiCacheOptions = {}) {
  const now = options.now ?? (() => Date.now());
  const freshMs = options.freshMs ?? FRESH_MS;
  const staleMs = options.staleMs ?? STALE_MS;
  const maxEntries = options.maxEntries ?? MAX_ENTRIES;
  const entries = new Map<string, Entry>();
  const inFlight = new Map<string, InFlight>();
  const generation: Record<ResourceFamily | 'other', number> = { planning: 0, runs: 0, other: 0 };
  let currentUser = '';

  const genOf = (family: ResourceFamily | null) => generation[family ?? 'other'];

  function clear() {
    entries.clear();
    inFlight.clear();
    generation.planning += 1;
    generation.runs += 1;
    generation.other += 1;
  }

  function switchUser(user: string) {
    if (user !== currentUser) {
      clear();
      currentUser = user;
    }
  }

  function invalidate(families: ResourceFamily[] | 'all') {
    if (families === 'all') {
      clear();
      return;
    }
    if (families.length === 0) return;
    for (const family of families) generation[family] += 1;
    for (const [key, entry] of entries) {
      if (entry.family && families.includes(entry.family)) entries.delete(key);
    }
    for (const [key, flight] of inFlight) {
      if (flight.family && families.includes(flight.family)) inFlight.delete(key);
    }
  }

  function startFetch<T>(fullKey: string, family: ResourceFamily | null, fetcher: () => Promise<T>): Promise<T> {
    const existing = inFlight.get(fullKey);
    if (existing) return existing.promise as Promise<T>;
    const startedGeneration = genOf(family);
    const startedUser = currentUser;
    const promise = fetcher().then(
      (value) => {
        if (inFlight.get(fullKey)?.promise === promise) inFlight.delete(fullKey);
        // Only store what is still valid: same user, and no mutation of this family since the request began.
        if (startedUser === currentUser && startedGeneration === genOf(family)) {
          entries.delete(fullKey);
          entries.set(fullKey, { value, storedAt: now(), family });
          while (entries.size > maxEntries) {
            const oldest = entries.keys().next().value;
            if (oldest === undefined) break;
            entries.delete(oldest);
          }
        }
        return value;
      },
      (error: unknown) => {
        if (inFlight.get(fullKey)?.promise === promise) inFlight.delete(fullKey);
        throw error;
      },
    );
    inFlight.set(fullKey, { promise, family });
    return promise;
  }

  /**
   * Returns the cached value of `key` for `user`, or calls `fetcher`. `user` empty means "do not cache".
   */
  function get<T>(user: string, key: string, fetcher: () => Promise<T>): Promise<T> {
    const normalizedUser = (user || '').trim();
    switchUser(normalizedUser);
    if (!normalizedUser) return fetcher();

    const family = resourceFamily(key);
    const fullKey = `${normalizedUser}\u0000${key}`;
    const entry = entries.get(fullKey);
    if (entry) {
      const age = now() - entry.storedAt;
      if (age < freshMs) return Promise.resolve(entry.value as T);
      if (age < staleMs) {
        // Stale-while-revalidate: answer now, refresh in the background (errors keep the old value).
        startFetch(fullKey, family, fetcher).catch(() => undefined);
        return Promise.resolve(entry.value as T);
      }
      entries.delete(fullKey);
    }
    return startFetch(fullKey, family, fetcher);
  }

  return {
    get,
    invalidate,
    /** Called before and after every non-GET request. */
    noteMutation(method: string, url: string) {
      invalidate(familiesChangedBy(method, url));
    },
    clear,
    size: () => entries.size,
  };
}

export type ApiCache = ReturnType<typeof createApiCache>;
