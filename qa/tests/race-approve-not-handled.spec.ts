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
  for (const item of list.items.filter((entry) => entry.title === TITLE))
    await fetch(`${API_URL}/api/athlete/calendar-events/${encodeURIComponent(item.eventId)}`, { method: 'DELETE', headers });
}

test.afterAll(cleanup);

test('a race the athlete suggested stays in the coach inbox after "handled"', async () => {
  await cleanup();
  const date = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  const made = await fetch(`${API_URL}/api/athlete/calendar-events`, { method: 'POST', headers: session('noa').headers, body: JSON.stringify({ type: 'race', title: TITLE, date, distanceKm: 10 }) });
  expect(made.ok).toBe(true);
  expect((await made.json() as { status: string }).status).toBe('suggested');
  await expect.poll(async () => (await raceRow())?.handled).toBe(false);

  const coach = session('coach');
  const mark = await fetch(`${API_URL}/api/coach/attention/handled`, { method: 'POST', headers: coach.headers, body: JSON.stringify({ clubId: coach.clubId, coachEmail: coach.coachEmail, athleteId: noa.athleteId, reason: 'race_to_approve', handled: true }) });
  expect(mark.ok).toBe(true);
  expect((await mark.json() as { handledAt: string | null }).handledAt).toBeNull();
  expect((await raceRow())?.handled).toBe(false);
});
