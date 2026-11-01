import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// The board's workout card, החלפת אימון and שכפול (2026-10-31): both are the one assign flow. החלפת אימון opens at
// בחירה for the workout's athlete and day and changes that workout (no second one on the day); שכפול opens at ספורטאים
// with "המקור" marked and adds a copy on another day. Closing the flow opens the same card again, and an unchanged
// Library workout is never saved again. Writes only Maya's workouts three weeks ahead and "QA card *" Library
// workouts, removed after. Run with --workers=1.
test.use({ storageState: authFile('coach') });
test.describe.configure({ mode: 'serial' });

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const sunday = (() => {
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() + 21);
})();
const WEEK = iso(sunday);
const day = (offset: number) => iso(new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + offset));
// Phone and desktop each take their own days of the week.
const daysFor = (project: string) => (project === 'phone' ? { original: day(3), copy: day(5) } : { original: day(2), copy: day(4) });
const maya = athlete('maya');

function ctx() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  const read = (name: string) => items.find((item) => item.name === name)?.value ?? '';
  return { headers: { Authorization: `Bearer ${read('runcompare_access_token')}`, 'Content-Type': 'application/json' }, owner: { clubId: read('runcompare_planning_club_id'), coachEmail: read('runcompare_planning_coach_email') } };
}
const step = (type: string, kind: string, value: number, unit: string, notes: string) => ({ stepKey: `${type}${value}${notes}`, stepType: type, advancementType: 'automatic', durationKind: kind, durationValue: value, durationUnit: unit, plannedNotes: notes, repeatCount: null, children: [] as unknown[] });
const wrap = (main: unknown) => [step('warmup', 'time', 20, 'minutes', 'vdot_easy'), main, step('cooldown', 'time', 10, 'minutes', 'vdot_easy')];
const rep = (n: number, work: unknown, rest: unknown) => ({ stepKey: 'r', stepType: 'repeat', advancementType: 'automatic', durationKind: '', durationValue: null, durationUnit: '', plannedNotes: '', repeatCount: n, children: [work, rest] });
const ORIGINAL = { name: 'QA card THR', code: 'THR · 3×(2K@T/2m)', workoutType: 'threshold', steps: wrap(rep(3, step('run', 'distance', 2, 'km', 'vdot_threshold'), step('recover', 'time', 2, 'minutes', 'vdot_easy'))) };
// Seven 600s: no other Library workout has them, so the rail row and the card are told apart by "7×".
const REPLACEMENT = { name: 'QA card INT', code: 'INT · 7×(600m@I/2m)', workoutType: 'intervals', steps: wrap(rep(7, step('run', 'distance', 600, 'meters', 'vdot_interval'), step('recover', 'time', 2, 'minutes', 'vdot_easy'))) };

type Item = { assignedWorkoutId: string; athleteId?: string; scheduledDate?: string; name?: string; code?: string; status?: string };
async function mayaWeek(): Promise<Item[]> {
  const { headers, owner } = ctx();
  const query = new URLSearchParams({ clubId: owner.clubId, dateFrom: day(0), dateTo: day(6) });
  const list = await fetch(`${API_URL}/api/coach/assignments?${query}`, { headers });
  if (!list.ok) throw new Error(`list ${list.status}`);
  const body = await list.json() as { items: Item[] };
  return body.items.filter((item) => item.athleteId === maya.athleteId && item.status !== 'cancelled');
}
async function libraryCards() {
  const { headers, owner } = ctx();
  const list = await (await fetch(`${API_URL}/api/coach/workout-templates?clubId=${encodeURIComponent(owner.clubId)}`, { headers })).json() as { items: { templateId: string; name?: string }[] };
  return list.items.filter((item) => (item.name ?? '').startsWith('QA card '));
}
async function cleanup() {
  const { headers, owner } = ctx();
  for (const item of await mayaWeek()) {
    const response = await fetch(`${API_URL}/api/coach/assignments/${item.assignedWorkoutId}/cancel`, { method: 'POST', headers, body: JSON.stringify(owner) });
    if (!response.ok) throw new Error(`cancel ${response.status}`);
  }
  for (const item of await libraryCards()) {
    await fetch(`${API_URL}/api/coach/workout-templates/${item.templateId}?${new URLSearchParams(owner)}`, { method: 'DELETE', headers });
  }
}

let originalId = '';
test.beforeAll(async () => {
  await cleanup();
  const { headers, owner } = ctx();
  const ids: Record<string, string> = {};
  for (const t of [ORIGINAL, REPLACEMENT]) {
    const r = await fetch(`${API_URL}/api/coach/workout-templates`, { method: 'POST', headers, body: JSON.stringify({ ...owner, notes: '', ...t }) });
    if (!r.ok) throw new Error(`create ${r.status} ${await r.text()}`);
  }
  for (const item of await libraryCards()) ids[item.name!] = item.templateId;
  expect(ids[ORIGINAL.name], 'the original Library workout was not created').toBeTruthy();
});
test.afterAll(cleanup);

/** Maya's original workout on the project's day, from the Library through the API. */
async function placeOriginal(project: string) {
  const { headers, owner } = ctx();
  const templateId = (await libraryCards()).find((item) => item.name === ORIGINAL.name)!.templateId;
  const r = await fetch(`${API_URL}/api/coach/workout-templates/${templateId}/assignments`, {
    method: 'POST', headers, body: JSON.stringify({ ...owner, scheduledDate: daysFor(project).original, athleteIds: [maya.athleteId] }),
  });
  if (!r.ok) throw new Error(`assign ${r.status} ${await r.text()}`);
  const body = await r.json() as { items: Item[] };
  originalId = body.items[0].assignedWorkoutId;
}

async function openCard(page: Page) {
  await page.goto(`/planning/assignments?week=${WEEK}&workout=${encodeURIComponent(originalId)}`);
  await page.waitForLoadState('networkidle');
  const card = page.getByTestId('board-workout-card');
  await expect(card, 'the card in the address (?workout=…) did not open').toBeVisible({ timeout: 20_000 });
  return card;
}
/** Back on the board after the flow: the same week and the same card, open. */
async function expectCardAgain(page: Page) {
  await expect(page).toHaveURL(new RegExp(`/planning/assignments\\?week=${WEEK}&workout=${originalId}`), { timeout: 15_000 });
  await expect(page.getByTestId('board-workout-card')).toBeVisible({ timeout: 20_000 });
}

test('החלפת אימון from the card: בחירה for the same athlete and day, the same workout changes, back on the card', async ({ page }, info) => {
  test.setTimeout(180_000);
  const days = daysFor(info.project.name);
  await placeOriginal(info.project.name);

  // "חזרה" on בחירה goes back to the card.
  await (await openCard(page)).getByTestId('board-workout-card-replace').click();
  await expect(page).toHaveURL(/\/planning\/assign\?.*replace=/);
  await expect(page.getByRole('heading', { level: 1, name: 'החלפת אימון' })).toBeVisible();
  await expect(page.getByTestId('assign-flow-for')).toContainText(maya.name);
  await page.getByTestId('assign-flow-back').filter({ visible: true }).click();
  await expectCardAgain(page);

  await page.getByTestId('board-workout-card-replace').click();
  await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step');
  await page.getByTestId('lr-type-intervals').click();
  await page.getByTestId('lr-row').filter({ hasText: '7×' }).first().click();
  const next = page.getByTestId('assign-flow-next');
  await expect(next).toContainText(`החלפת האימון של ${maya.name}`);
  await next.click();
  const summary = page.getByTestId('assign-flow-summary');
  await expect(summary).toBeVisible({ timeout: 20_000 });
  await expect(summary).toContainText('האימון הוחלף');
  await summary.getByTestId('assign-flow-back-board').click();
  await expectCardAgain(page);
  await expect(page.getByTestId('board-workout-card')).toContainText('7×');

  // One workout on the day, the same one, with the new content; the Library did not get another workout.
  const onDay = (await mayaWeek()).filter((item) => item.scheduledDate?.slice(0, 10) === days.original);
  expect(onDay.map((item) => item.assignedWorkoutId), 'החלפת אימון must change the workout, not add one').toEqual([originalId]);
  expect(`${onDay[0].code ?? ''} ${onDay[0].name ?? ''}`).toContain('7×');
  expect((await libraryCards()).length, 'an unchanged Library workout was saved again').toBe(2);
});

test('שכפול from the card: ספורטאים with המקור marked, a copy on another day, back on the card', async ({ page }, info) => {
  test.setTimeout(180_000);
  const days = daysFor(info.project.name);
  if (!originalId) await placeOriginal(info.project.name);

  await (await openCard(page)).getByTestId('board-workout-card-duplicate').click();
  await expect(page).toHaveURL(/\/planning\/assign\?.*duplicate=/);
  await expect(page.getByRole('heading', { level: 1, name: 'שכפול אימון' })).toBeVisible();
  await expect(page.getByTestId('assign-flow-step-3')).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('.g-af-source').filter({ hasText: 'המקור' })).toBeVisible();
  await expect(page.getByText('למי לשכפל?')).toBeVisible();
  await page.getByTestId('assign-flow-continue-date').click();

  await page.locator(`[data-testid="assign-flow-day"][data-date="${days.copy}"]`).click();
  await page.getByTestId('assign-flow-save').click();
  const summary = page.getByTestId('assign-flow-summary');
  await expect(summary).toBeVisible({ timeout: 20_000 });
  await summary.getByTestId('assign-flow-back-board').click();
  await expectCardAgain(page);

  const week = await mayaWeek();
  const original = week.find((item) => item.assignedWorkoutId === originalId);
  const copy = week.filter((item) => item.scheduledDate?.slice(0, 10) === days.copy);
  expect(original, 'the original workout is gone').toBeTruthy();
  expect(copy, 'שכפול did not add one copy on the chosen day').toHaveLength(1);
  expect(copy[0].code ?? copy[0].name).toBe(original!.code ?? original!.name);
  expect((await libraryCards()).length, 'an unchanged copy was saved in the Library').toBe(2);
});

// 2026-10-31: the card's עריכה named an unchanged workout by a code of its own ("TMPO·3×(2K@T+2m)·~12.5KM").
test('עריכה from the card names the workout as the card does, with no tip over it on opening', async ({ page }, info) => {
  test.setTimeout(120_000);
  if (!originalId) await placeOriginal(info.project.name);
  const code = (await mayaWeek()).find((item) => item.assignedWorkoutId === originalId)?.code ?? '';
  expect(code, 'the workout of Maya has no code').toBeTruthy();
  const card = await openCard(page);
  await expect(card).toContainText(code);
  await card.getByTestId('board-workout-card-edit').click();
  const layer = page.getByTestId('assign-edit-layer');
  await expect(layer.getByTestId('assign-flow-code')).toHaveText(code, { timeout: 10_000 });
  // The desktop dialog focuses the strip's first chapter on opening; that focus opens no tip over the scope line.
  await page.mouse.move(4, 4);
  const tips = await layer.locator('.g-ss [data-tip]').evaluateAll((items) => items.map((item) => getComputedStyle(item, '::after').content).filter((content) => content !== 'none'));
  expect(tips, 'a structure tip is open on opening the editor').toEqual([]);
  await layer.getByTestId('assign-edit-layer-cancel').click();
  await expect(layer).toBeHidden();
});

// 2026-11-01: the card had two lists in no order, with "הצגה ברשימה" in it and a chevron on the toggles; the phone
// day header read only "2" for the focused day. Now one list (פרטי האימון · הזזה · החלפה · שכפול · הוספה · אימון
// מפתח · חזרה לטיוטה), הסרה alone at the end, and the focused day reads "2/11".
test('the card is one list in a logical order with הסרה last and no הצגה ברשימה; the phone focused day reads d/m', async ({ page }, info) => {
  test.setTimeout(120_000);
  if (!originalId) await placeOriginal(info.project.name);
  const card = await openCard(page);
  await expect(card).not.toContainText('הצגה ברשימה');
  // The paces table does not repeat the athlete's name or a "12.1 → 12.1" week line under its heading.
  await expect(card.getByTestId('fit-lens-plan')).not.toContainText(maya.name);
  await expect(card.getByTestId('fit-lens-plan')).not.toContainText('→');
  await expect(card.getByTestId('board-workout-card-more')).toHaveCount(0);
  const ids = await card.getByTestId('board-workout-card-actions').locator('[data-testid^="board-workout-card-"]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-testid')));
  const want = ['board-workout-card-details', 'board-workout-card-move', 'board-workout-card-replace', 'board-workout-card-duplicate', 'board-workout-card-add', 'board-workout-card-key'];
  expect(ids.filter((id) => want.includes(id!)), 'the card rows are out of order').toEqual(want.filter((id) => ids.includes(id)));
  expect(ids).toContain('board-workout-card-details');
  expect(ids).not.toContain('board-workout-card-remove');
  await expect(card.getByTestId('board-workout-card-danger').getByTestId('board-workout-card-remove')).toBeVisible();
  // A toggle acts in place: no chevron.
  await expect(card.getByTestId('board-workout-card-key').locator('svg')).toHaveCount(1);
  if (info.project.name !== 'phone') return;
  await page.keyboard.press('Escape');
  const date = daysFor('phone').original;
  const focused = page.locator(`[data-testid="mboard-day"][data-date="${date}"]`);
  const [, m, d] = date.split('-').map(Number);
  await expect(card).toBeHidden();
  if ((await focused.getAttribute('aria-label'))?.startsWith('הצגת') ?? true) await focused.click();
  await expect(page.locator('[role="columnheader"][aria-selected="true"] [data-testid="mboard-day"]')).toHaveAttribute('data-date', date);
  await expect(focused).toContainText(`${d}/${m}`, { timeout: 10_000 });
});
