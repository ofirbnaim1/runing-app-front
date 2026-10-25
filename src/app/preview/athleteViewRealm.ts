// Coach screenshot preview: the coach's conversation opens the real athlete app inside a same-origin iframe
// with ?rcAthleteView=<email>. That iframe is the "athlete view realm":
// - every GET carries X-RC-View-As-Athlete, so the server answers as that athlete (read-only on the server too);
// - anything else is refused before it leaves the browser;
// - localStorage is an in-memory copy, so nothing the previewed app stores (the athlete's email, saved
//   accounts, dismissed notices) can leak into the coach's own session in the parent window.
// This module must be imported first in main.tsx, before any module reads localStorage.

export const ATHLETE_VIEW_PARAM = 'rcAthleteView';
export const ATHLETE_VIEW_HEADER = 'X-RC-View-As-Athlete';

function readAthleteViewEmail(): string {
  if (typeof window === 'undefined') return '';
  try {
    // Only ever inside a frame: a shared link with the parameter opens the normal app.
    if (window.self === window.top) return '';
    const email = new URLSearchParams(window.location.search).get(ATHLETE_VIEW_PARAM)?.trim().toLowerCase() ?? '';
    return email.includes('@') ? email : '';
  } catch {
    return '';
  }
}

const athleteViewEmail = readAthleteViewEmail();

/** The athlete the previewed app runs as, or '' in the normal app. */
export function getAthleteViewEmail(): string {
  return athleteViewEmail;
}

export function isAthleteViewRealm(): boolean {
  return athleteViewEmail !== '';
}

/** A Storage that lives only in this frame, seeded from the real one (the coach's token signs the reads). */
export function createMemoryStorage(seed?: Storage | null): Storage {
  const data = new Map<string, string>();
  if (seed) {
    for (let index = 0; index < seed.length; index += 1) {
      const key = seed.key(index);
      if (key !== null) data.set(key, seed.getItem(key) ?? '');
    }
  }
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => (data.has(key) ? (data.get(key) as string) : null),
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, String(value));
    },
  };
}

if (athleteViewEmail) {
  try {
    const memory = createMemoryStorage(window.localStorage);
    Object.defineProperty(window, 'localStorage', { configurable: true, value: memory });
  } catch {
    // Without the swap the preview would write into the coach's storage: refuse to boot it.
    throw new Error('Athlete preview is not supported in this browser.');
  }
}
