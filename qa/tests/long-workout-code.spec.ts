import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-03: a 16 km fartlek with an 8-step sequence would not save to the Library: its generated code (the
// suggested name too) passed the server's 80-character code limit and the coach got an English 400. The code is
// internal and now allows 200. Writes one template ("QA long code"), deleted after.
const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const NAME = 'QA long code';

function session(who: string) {
  const state = JSON.parse(fs.readFileSync(authFile(who), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  const read = (name: string) => items.find((item) => item.name === name)?.value ?? '';
  return { headers: { Authorization: `Bearer ${read('runcompare_access_token')}`, 'Content-Type': 'application/json' }, clubId: read('runcompare_planning_club_id'), coachEmail: read('runcompare_planning_coach_email') };
}

async function cleanup() {
  const coach = session('coach');
  const query = `clubId=${encodeURIComponent(coach.clubId)}&coachEmail=${encodeURIComponent(coach.coachEmail)}`;
  const body = await (await fetch(`${API_URL}/api/coach/workout-templates?${query}`, { headers: coach.headers })).json() as { items?: { templateId: string; name: string }[] } | { templateId: string; name: string }[];
  const list = Array.isArray(body) ? body : body.items ?? [];
  for (const item of list.filter((entry) => entry.name === NAME))
    await fetch(`${API_URL}/api/coach/workout-templates/${encodeURIComponent(item.templateId)}?${query}`, { method: 'DELETE', headers: coach.headers });
}

test.afterAll(cleanup);

test('a Library workout with an 8-step sequence code longer than 80 characters saves', async () => {
  await cleanup();
  const coach = session('coach');
  const feel = ['fast', 'medium', 'fast', 'easy', 'fast', 'medium', 'fast', 'easy'];
  const children = feel.map((word, index) => ({
    stepKey: `seq-${index}`, stepType: 'run', advancementType: 'automatic', durationKind: 'time', durationValue: index + 1, durationUnit: 'minutes', plannedNotes: word, children: [],
  }));
  const code = `FRTK·2×(${feel.map((word, index) => `${index + 1}m@${word}`).join('+')})·~16.0KM`;
  expect(code.length).toBeGreaterThan(80);
  const made = await fetch(`${API_URL}/api/coach/workout-templates`, {
    method: 'POST',
    headers: coach.headers,
    body: JSON.stringify({
      clubId: coach.clubId, coachEmail: coach.coachEmail, name: NAME, notes: '', workoutType: 'fartlek', code,
      steps: [{ stepKey: 'seq', stepType: 'repeat', advancementType: 'automatic', durationKind: '', durationUnit: '', plannedNotes: '', repeatCount: 2, children }],
    }),
  });
  expect(made.status, await made.clone().text()).toBe(200);
  expect((await made.json() as { code: string }).code).toBe(code);
});

// The server takes names as long as codes (200, back #156); the builder still keeps its own suggestions to 120.
test('a name over 200 characters is refused', async () => {
  const coach = session('coach');
  const made = await fetch(`${API_URL}/api/coach/workout-templates`, {
    method: 'POST',
    headers: coach.headers,
    body: JSON.stringify({
      clubId: coach.clubId, coachEmail: coach.coachEmail, name: 'x'.repeat(201), notes: '', workoutType: 'fartlek', code: 'FRTK·16.0KM',
      steps: [{ stepKey: 'run', stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 16, durationUnit: 'km', plannedNotes: '', children: [] }],
    }),
  });
  expect(made.status).toBe(400);
});
