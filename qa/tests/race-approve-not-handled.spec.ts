import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-03: the coach marked Ofir's inbox card "טופל" and two races Ofir suggested on the calendar disappeared
// from the coach's inbox for the rest of the week, still unconfirmed. A race to approve closes only when the coach
// confirms or deletes it: "handled" is not offered for it and the server ignores such a mark. Writes one suggested
// race for Noa ("QA race approve"), removed after.
const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const noa = athlete('noa');
const TITLE = 'QA race approve';
// Tests and projects run in parallel on the same athlete: each one removes only its own race.
const title = () => `${TITLE} ${test.info().testId.slice(-6)}`;

function session(who: string) {
  const state = JSON.parse(fs.readFileSync(authFile(who), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  const read = (name: string) => items.find((item) => item.name === name)?.value ?? '';
  return { headers: { Authorization: `Bearer ${read('runcompare_access_token')}`, 'Content-Type': 'application/json' }, clubId: read('runcompare_planning_club_id'), coachEmail: read('runcompare_planning_coach_email') };
}

type Row = { athleteId: string; attentionItems?: { reason: string; handled?: boolean }[] };
async function raceRow() {
  const { headers } = session('coach');
  const body = await (await fetch(`${API_URL}/api/coach/dashboard`, { headers })).json() as { needsAttention: Row[] };
  return body.needsAttention.find((row) => row.athleteId === noa.athleteId)?.attentionItems?.find((item) => item.reason === 'race_to_approve');
}

async function cleanup() {
  const { headers } = session('noa');
  const list = await (await fetch(`${API_URL}/api/athlete/calendar-events`, { headers })).json() as { items: { eventId: string; title: string }[] };
  for (const item of list.items.filter((entry) => entry.title === title()))
    await fetch(`${API_URL}/api/athlete/calendar-events/${encodeURIComponent(item.eventId)}`, { method: 'DELETE', headers });
}

test.afterEach(cleanup);

test('a race the athlete suggested stays in the coach inbox after "handled"', async () => {
  await cleanup();
  const date = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  const made = await fetch(`${API_URL}/api/athlete/calendar-events`, { method: 'POST', headers: session('noa').headers, body: JSON.stringify({ type: 'race', title: title(), date, distanceKm: 10 }) });
  expect(made.ok).toBe(true);
  expect((await made.json() as { status: string }).status).toBe('suggested');
  await expect.poll(async () => (await raceRow())?.handled).toBe(false);

  const coach = session('coach');
  const mark = await fetch(`${API_URL}/api/coach/attention/handled`, { method: 'POST', headers: coach.headers, body: JSON.stringify({ clubId: coach.clubId, coachEmail: coach.coachEmail, athleteId: noa.athleteId, reason: 'race_to_approve', handled: true }) });
  expect(mark.ok).toBe(true);
  expect((await mark.json() as { handledAt: string | null }).handledAt).toBeNull();
  expect((await raceRow())?.handled).toBe(false);
});

// 2026-11-04: Yuval's card led with a pain report, so "מרוץ לאישור" was a grey tag with nothing to press: the coach had no
// way to the three races waiting. Every reason on a Today card has its own action; this one opens the race to confirm.
test('a race behind a pain report on the Today card opens the race to confirm', async ({ browser }) => {
  await cleanup();
  const date = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  const made = await fetch(`${API_URL}/api/athlete/calendar-events`, { method: 'POST', headers: session('noa').headers, body: JSON.stringify({ type: 'race', title: title(), date, distanceKm: 10 }) });
  expect(made.ok).toBe(true);

  const context = await browser.newContext({ storageState: authFile('coach') });
  const page = await context.newPage();
  await page.route('**/api/coach/dashboard*', async (route) => {
    const response = await route.fetch();
    const body = await response.json() as { needsAttention: (Row & { attentionItems: object[] })[] };
    body.needsAttention.find((row) => row.athleteId === noa.athleteId)?.attentionItems.unshift({ reason: 'pain_reported', detail: 'QA pain', occurredAt: new Date().toISOString(), handled: false });
    await route.fulfill({ response, json: body });
  });
  await page.goto('/');
  const race = page.locator('[data-today-more="race_to_approve"]');
  await expect(race).toContainText(TITLE);
  await race.locator('xpath=ancestor::*[.//*[@data-today-action]][1]').screenshot({ path: `test-results/today-race-row-${test.info().project.name}.png` });
  await race.getByRole('link').click();
  await expect(page).toHaveURL(/focus=race/);
  await expect(page.getByRole('button', { name: 'אישור המרוץ' })).toBeVisible();
  await context.close();
});
