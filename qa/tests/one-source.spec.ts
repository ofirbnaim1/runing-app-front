import fs from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { athlete, authFile, seed } from './qa-env';

// One source: a value shown in several places lives in one place, so a change made anywhere reaches all of them.
// For each value in VALUES, every way of editing it runs in turn, and after each edit every screen that shows the
// value must show the new one, on the phone and on the computer. consistency.spec only compares what is already
// there; two copies of a value that happen to match pass it, and fail here the first time one of them changes.
//
// New shared value or a new screen showing one: add it to VALUES. Writes only to the QA athlete "source" (no other
// test reads him) and puts everything back. Never run on production.
const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const source = athlete('source');
const VIEW = `/planning/athlete-view?athleteId=${encodeURIComponent(source?.athleteId ?? '')}`;

type Who = 'source' | 'coach';
// `row`: look only inside the athlete's own row of a list, not at the whole screen.
type Surface = { name: string; who: Who; path: string; testId?: string; row?: boolean; desktopOnly?: boolean };
type Edit = { by: string; apply: (value: any) => Promise<unknown> };
type SharedValue = {
  name: string;
  values: unknown[];
  shown: (value: any) => string;
  edits: Edit[];
  surfaces: Surface[];
  restore: () => Promise<unknown>;
};

function token(who: Who) {
  const state = JSON.parse(fs.readFileSync(authFile(who), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  return state.origins.flatMap((o) => o.localStorage).find((item) => item.name === 'runcompare_access_token')!.value;
}

async function api<T = unknown>(who: Who, method: string, url: string, body?: unknown) {
  const response = await fetch(`${API_URL}${url}`, {
    method,
    headers: { Authorization: `Bearer ${token(who)}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${url}: ${response.status} ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : null) as T;
}

type AthleteRow = Record<string, unknown> & { athleteId: string };

async function coachAthlete() {
  const list = await api<{ items: AthleteRow[] }>('coach', 'GET', '/api/coach/athletes');
  return list.items.find((item) => item.athleteId === source.athleteId)!;
}

const coachSaves = async (fields: Record<string, unknown>) =>
  api('coach', 'PUT', `/api/coach/athletes/${source.athleteId}`, { ...(await coachAthlete()), ...fields });
const athleteSaves = (fields: Record<string, unknown>) => api('source', 'PUT', '/api/profile/me', fields);

// The athlete's edit of a core metric is a proposal; the value changes when the coach approves it.
async function athleteProposes(metric: string, value: number) {
  const { proposal } = await api<{ proposal: { proposalId: string } }>('source', 'POST', '/api/athlete/metric-proposals', { metric, value });
  await api('coach', 'POST', `/api/coach/metric-proposals/${encodeURIComponent(proposal.proposalId)}/approve`, {});
}

const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const dayIn = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const QA_RACE = 'QA מקור';

async function removeRaces() {
  const list = await api<{ items: { eventId: string; title: string }[] }>('source', 'GET', '/api/athlete/calendar-events');
  for (const item of list.items.filter((entry) => entry.title.startsWith(QA_RACE)))
    await api('source', 'DELETE', `/api/athlete/calendar-events/${encodeURIComponent(item.eventId)}`);
}

const coachProfile = (section: string) => `${VIEW}&tab=profile&section=${section}`;
const performanceTab = `${VIEW}&tab=performance`;
const FIRST = 'רון';
const LAST = 'מקור';
const fullNameOf = (first: string) => `${first} ${LAST}`;

const VALUES: SharedValue[] = [
  {
    name: 'athlete name',
    values: ['רוני', 'רונן'],
    shown: fullNameOf,
    edits: [
      { by: 'the athlete', apply: (first: string) => athleteSaves({ firstName: first, lastName: LAST, fullName: fullNameOf(first) }) },
      { by: 'the coach', apply: (first: string) => coachSaves({ firstName: first, lastName: LAST, displayName: fullNameOf(first) }) },
    ],
    surfaces: [
      { name: 'athlete: You', who: 'source', path: '/me' },
      { name: 'coach: athletes', who: 'coach', path: '/planning/athletes' },
      { name: 'coach: athlete page', who: 'coach', path: VIEW },
      { name: 'coach: board', who: 'coach', path: '/planning/assignments', desktopOnly: true },
    ],
    restore: async () => {
      await coachSaves({ firstName: FIRST, lastName: LAST, displayName: fullNameOf(FIRST) });
      await athleteSaves({ firstName: FIRST, lastName: LAST, fullName: fullNameOf(FIRST) });
    },
  },
  {
    name: 'threshold pace',
    values: [253, 247],
    shown: mmss,
    edits: [
      { by: 'the coach', apply: (pace: number) => coachSaves({ base10kPaceSeconds: pace }) },
      { by: 'the athlete', apply: (pace: number) => athleteProposes('thresholdPaceSeconds', pace) },
    ],
    surfaces: [
      { name: 'athlete: You', who: 'source', path: '/me', testId: 'me-paces' },
      { name: 'coach: athlete paces', who: 'coach', path: coachProfile('paces'), testId: 'athlete-paces-card' },
      // T in the table, not only the entered value: the latest of threshold and personal record sets the paces.
      { name: 'coach: pace table', who: 'coach', path: coachProfile('paces'), testId: 'paces-table' },
    ],
    restore: () => coachSaves({ base10kPaceSeconds: 270 }),
  },
  {
    name: 'max heart rate',
    values: [191, 193],
    shown: String,
    edits: [
      { by: 'the coach', apply: (maxHr: number) => coachSaves({ maxHr }) },
      { by: 'the athlete', apply: (maxHr: number) => athleteProposes('maxHr', maxHr) },
    ],
    surfaces: [
      { name: 'athlete: You', who: 'source', path: '/me', testId: 'me-zones' },
      { name: 'coach: athlete metrics', who: 'coach', path: coachProfile('metrics') },
    ],
    restore: () => coachSaves({ maxHr: 188 }),
  },
  {
    name: 'weekly km target',
    values: [63],
    shown: String,
    edits: [{ by: 'the coach', apply: (targetKm: number) => api('coach', 'PUT', `/api/weekly-running-target/coach/athletes/${source.athleteId}`, { targetKm }) }],
    surfaces: [
      { name: 'athlete: Home', who: 'source', path: '/dashboard' },
      { name: 'coach: athlete performance', who: 'coach', path: performanceTab, testId: 'week-target-tile' },
      // The phone row is compact: it shows neither the target nor the goal.
      { name: 'coach: athletes', who: 'coach', path: '/planning/athletes', row: true, desktopOnly: true },
    ],
    restore: () => api('coach', 'PUT', `/api/weekly-running-target/coach/athletes/${source.athleteId}`, { targetKm: 40 }),
  },
  {
    name: 'nearest goal',
    values: [`${QA_RACE} א`],
    shown: String,
    edits: [{
      by: 'the athlete',
      apply: async (title: string) => {
        await removeRaces();
        await api('source', 'POST', '/api/athlete/calendar-events', { type: 'race', title, date: dayIn(60), distanceMeters: 10000 });
      },
    }],
    surfaces: [
      { name: 'athlete: Home', who: 'source', path: '/dashboard' },
      { name: 'athlete: You', who: 'source', path: '/me' },
      // The phone row is compact: it shows neither the target nor the goal.
      { name: 'coach: athletes', who: 'coach', path: '/planning/athletes', row: true, desktopOnly: true },
      { name: 'coach: athlete goals', who: 'coach', path: coachProfile('goals') },
    ],
    restore: removeRaces,
  },
  {
    name: 'heart-rate zones',
    values: [[120, 139, 151, 166, 178]],
    shown: (lows: number[]) => `${lows[3]}`,
    edits: [{
      by: 'the coach',
      apply: (lows: number[]) => api('coach', 'PUT', `/api/coach/athletes/${source.athleteId}/hr-zones`, {
        zones: lows.map((lowBpm, index) => ({ zone: index + 1, lowBpm, highBpm: (lows[index + 1] ?? 189) - 1 })),
      }),
    }],
    surfaces: [
      { name: 'athlete: You', who: 'source', path: '/me', testId: 'me-zones' },
      { name: 'coach: athlete metrics', who: 'coach', path: coachProfile('metrics') },
    ],
    restore: () => api('coach', 'DELETE', `/api/coach/athletes/${source.athleteId}/hr-zones`),
  },
  {
    name: '5 km personal best',
    values: [1277],
    shown: mmss,
    edits: [
      {
        by: 'the coach',
        apply: async (timeSeconds: number) => {
          const row = await coachAthlete();
          const records = row.personalRecords as Record<string, unknown>;
          await coachSaves({ personalRecords: { ...records, fiveKm: { timeSeconds, date: dayIn(-10), eventLocation: '', notes: '' } } });
        },
      },
    ],
    surfaces: [
      { name: 'athlete: You', who: 'source', path: '/me', testId: 'me-bests' },
      { name: 'coach: athlete paces', who: 'coach', path: coachProfile('paces'), testId: 'paces-bests' },
    ],
    restore: async () => {
      const row = await coachAthlete();
      const records = row.personalRecords as Record<string, unknown>;
      await coachSaves({ personalRecords: { ...records, fiveKm: { timeSeconds: null, date: '', eventLocation: '', notes: '' } } });
    },
  },
];

async function lookFor(page: Page, surface: Surface, expected: string) {
  await page.goto(surface.path);
  const scope = surface.row
    ? page.locator('li, tr').filter({ hasText: source.name, visible: true }).first()
    : surface.testId ? page.getByTestId(surface.testId).filter({ visible: true }).first() : page.locator('body');
  try {
    await expect(scope).toContainText(expected, { timeout: 12_000 });
    return null;
  } catch {
    const seen = await scope.innerText({ timeout: 1000 }).catch(async () => `card not found on ${page.url()}: ${await page.locator('body').innerText()}`);
    return seen.replace(/\s+/g, ' ').slice(0, 240);
  }
}

async function openAll(browser: Browser) {
  const open = async (who: Who, viewport: { width: number; height: number }) => {
    const context = await browser.newContext({ storageState: authFile(who), viewport, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
    return context.newPage();
  };
  const phone = { width: 390, height: 844 };
  const desktop = { width: 1440, height: 900 };
  return {
    phone: { source: await open('source', phone), coach: await open('coach', phone) },
    desktop: { source: await open('source', desktop), coach: await open('coach', desktop) },
  };
}

test.describe('one source', () => {
  // In order, one at a time (they edit the same athlete), and one failure does not stop the next value.
  test.describe.configure({ mode: 'default', timeout: 240_000 });

  for (const shared of VALUES) {
    test(`${shared.name}: an edit from any place reaches every screen`, async ({ browser }, info) => {
      test.skip(info.project.name !== 'desktop', 'one run opens both widths: two at once would edit the same athlete');
      expect(seed.athletes.some((a) => a.key === 'source'), 'reseed: seed_qa_club.py adds the athlete "source"').toBe(true);
      const pages = await openAll(browser);
      const misses: string[] = [];
      try {
        for (const [turn, edit] of shared.edits.entries()) {
          const value = shared.values[turn % shared.values.length];
          await edit.apply(value);
          const expected = shared.shown(value);
          for (const surface of shared.surfaces) {
            for (const width of ['phone', 'desktop'] as const) {
              if (surface.desktopOnly && width === 'phone') continue;
              const seen = await lookFor(pages[width][surface.who], surface, expected);
              if (seen !== null) misses.push(`${edit.by} set "${expected}", ${surface.name} (${width}) shows: ${seen}`);
            }
          }
        }
      } finally {
        await shared.restore();
        for (const set of Object.values(pages)) for (const page of Object.values(set)) await page.context().close();
      }
      expect(misses).toEqual([]);
    });
  }
});
