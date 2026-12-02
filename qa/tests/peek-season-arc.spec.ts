import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-12-02: the roster peek shows the season arc (goal · days to it, this week marked) in place of the 13 weeks
// of planned vs done, so the coach sees where the athlete stands on the way to the goal. With no approved season the
// 13 weeks stay. Itay gets a race and an approved season for the run (QA data only), removed at the end.
test.use({ storageState: authFile('coach') });
test.describe.configure({ mode: 'serial' });

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const RACE_TITLE = 'מרוץ בדיקה חלונית';
const itay = athlete('itay');
const noa = athlete('noa');
const season = `/api/coach/athletes/${itay.athleteId}/season-plan`;

function token() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  return state.origins.flatMap((o) => o.localStorage).find((item) => item.name === 'runcompare_access_token')!.value;
}

async function api<T = unknown>(method: string, url: string, body?: unknown) {
  const response = await fetch(`${API_URL}${url}`, {
    method,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${url}: ${response.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : null) as T;
}

type Event = { eventId?: string; id?: string; title?: string; type?: string };

async function cleanUp() {
  await api('DELETE', season).catch(() => undefined);
  const result = await api<Event[] | { items?: Event[] }>('GET', `/api/coach/calendar-events?athleteId=${itay.athleteId}`);
  const events = Array.isArray(result) ? result : result?.items ?? [];
  for (const event of events.filter((item) => item.type === 'race' && item.title === RACE_TITLE))
    await api('DELETE', `/api/coach/calendar-events/${encodeURIComponent(event.eventId ?? event.id ?? '')}`);
}

/** A Saturday about ten weeks away, and the Sunday four weeks back: a season already in its fifth week. */
function dates() {
  const race = new Date();
  race.setUTCDate(race.getUTCDate() + 70);
  race.setUTCDate(race.getUTCDate() + ((6 - race.getUTCDay() + 7) % 7));
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - start.getUTCDay() - 28);
  return { race: race.toISOString().slice(0, 10), start: start.toISOString().slice(0, 10) };
}

test.beforeAll(async () => {
  await cleanUp();
  const { race, start } = dates();
  const added = await api<Event>('POST', '/api/coach/calendar-events', {
    athleteId: itay.athleteId, type: 'race', title: RACE_TITLE, date: race, distanceKm: 21.1, goalTime: '01:45:00', racePriority: 'A', status: 'confirmed',
  });
  const context = await api<{ draft: Record<string, unknown> | null }>('GET', season);
  const draft = context.draft!;
  // The season is built on this race (the draft takes the nearest one, which may be a short QA race).
  await api('PUT', season, { ...draft, raceGoalId: added.eventId ?? added.id, raceDistanceKm: 21.1, startWeek: start, weeks: [], targetFollowsPlan: false });
  await api('POST', `${season}/approve`);
});

test.afterAll(cleanUp);

async function openPeek(page: Page, who: { athleteId: string; name: string }, phone: boolean) {
  const row = phone
    ? page.getByTestId('athletes-mobile').getByRole('button', { name: new RegExp(`^${who.name}`) }).first()
    : page.locator(`[data-athlete-row="${who.athleteId}"]`).first();
  await row.click();
  const peek = page.getByTestId('athlete-peek');
  await expect(peek).toBeVisible();
  await expect(peek.getByTestId('peek-season-loading')).toHaveCount(0);
  return peek;
}

test('the peek shows the season arc with this week marked, and the 13 weeks with no season', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');

  const peek = await openPeek(page, itay, phone);
  const arc = peek.getByTestId('peek-season');
  await expect(arc).toBeVisible();
  await expect(arc.getByTestId('peek-season-week')).toContainText(/שבוע 5 מתוך \d+/);
  await expect(arc.locator('.g-season-bar[data-current="true"]')).toHaveCount(1);
  // As on the athlete page's season card: the race, its distance and the days to it.
  await expect(arc.getByTestId('peek-season-goal')).toContainText(RACE_TITLE);
  await expect(arc.getByTestId('peek-season-goal')).toContainText(/21\.1 ק"מ · בעוד \d+ ימים/);
  await expect(arc.getByTestId('peek-season-legend').locator('.g-season-key').first()).toBeVisible();
  expect(await peek.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await expect(peek.getByTestId('peek-planned-vs-done')).toHaveCount(0);
  await page.screenshot({ path: `test-results/peek-season-${info.project.name}.png` });

  await page.keyboard.press('Escape');
  await expect(peek).toHaveCount(0);
  const other = await openPeek(page, noa, phone);
  await expect(other.getByTestId('peek-planned-vs-done')).toBeVisible();
  await expect(other.getByTestId('peek-season')).toHaveCount(0);
});
