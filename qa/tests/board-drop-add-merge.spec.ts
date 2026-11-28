import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// Dragging an easy run on the board (owner 2026-11-28): a day that already holds a run, the same workout too, takes
// the dragged one next to it; a drop right on another easy run makes one run of the two lengths, and "ביטול" in the
// toast separates them again. Writes only Itay's workouts eight weeks ahead and the "QA drop EASY" Library workout,
// removed after. Computer only (a mouse drag). Run with --workers=1.
test.use({ storageState: authFile('coach') });
test.describe.configure({ mode: 'serial' });

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const sunday = (() => {
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() + 56);
})();
const WEEK = iso(sunday);
const day = (offset: number) => iso(new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + offset));
const FROM = day(1);
const TO = day(3);
const itay = athlete('itay');
const TEMPLATE = {
  name: 'QA drop EASY',
  code: 'EASY·6K',
  workoutType: 'easy',
  steps: [{ stepKey: 'run6', stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 6, durationUnit: 'km', plannedNotes: 'vdot_easy', repeatCount: null, children: [] as unknown[] }],
};

function ctx() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  const read = (name: string) => items.find((item) => item.name === name)?.value ?? '';
  return { headers: { Authorization: `Bearer ${read('runcompare_access_token')}`, 'Content-Type': 'application/json' }, owner: { clubId: read('runcompare_planning_club_id'), coachEmail: read('runcompare_planning_coach_email') } };
}
type Item = { assignedWorkoutId: string; athleteId?: string; scheduledDate?: string; name?: string; code?: string; status?: string };
async function itayWeek(): Promise<Item[]> {
  const { headers, owner } = ctx();
  const query = new URLSearchParams({ clubId: owner.clubId, dateFrom: day(0), dateTo: day(6) });
  const list = await fetch(`${API_URL}/api/coach/assignments?${query}`, { headers });
  if (!list.ok) throw new Error(`list ${list.status}`);
  const body = await list.json() as { items: Item[] };
  return body.items.filter((item) => item.athleteId === itay.athleteId && item.status !== 'cancelled');
}
const onDay = async (date: string) => (await itayWeek()).filter((item) => (item.scheduledDate ?? '').slice(0, 10) === date);
async function templates() {
  const { headers, owner } = ctx();
  const list = await (await fetch(`${API_URL}/api/coach/workout-templates?clubId=${encodeURIComponent(owner.clubId)}`, { headers })).json() as { items: { templateId: string; name?: string }[] };
  return list.items.filter((item) => item.name === TEMPLATE.name);
}
async function cleanup() {
  const { headers, owner } = ctx();
  for (const item of await itayWeek()) {
    const response = await fetch(`${API_URL}/api/coach/assignments/${item.assignedWorkoutId}/cancel`, { method: 'POST', headers, body: JSON.stringify(owner) });
    if (!response.ok) throw new Error(`cancel ${response.status}`);
  }
  for (const item of await templates()) {
    await fetch(`${API_URL}/api/coach/workout-templates/${item.templateId}?${new URLSearchParams(owner)}`, { method: 'DELETE', headers });
  }
}

test.beforeAll(async () => {
  await cleanup();
  const { headers, owner } = ctx();
  const created = await fetch(`${API_URL}/api/coach/workout-templates`, { method: 'POST', headers, body: JSON.stringify({ ...owner, notes: '', ...TEMPLATE }) });
  if (!created.ok) throw new Error(`create ${created.status} ${await created.text()}`);
  const templateId = (await templates())[0].templateId;
  // The same Library workout on two days of the week.
  for (const date of [FROM, TO]) {
    const r = await fetch(`${API_URL}/api/coach/workout-templates/${templateId}/assignments`, {
      method: 'POST', headers, body: JSON.stringify({ ...owner, scheduledDate: date, athleteIds: [itay.athleteId] }),
    });
    if (!r.ok) throw new Error(`assign ${r.status} ${await r.text()}`);
  }
});
test.afterAll(cleanup);

test('phone: "העברה ליום אחר" on the card offers the merge when the picked day holds an easy run', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the phone has no drag: the same merge sits in the move sheet of the card');
  test.setTimeout(120_000);
  const [dragged] = await onDay(FROM);
  expect(dragged, `Itay's run on ${FROM}`).toBeTruthy();
  await page.goto(`/planning/assignments?week=${WEEK}&workout=${encodeURIComponent(dragged.assignedWorkoutId)}`);
  await page.waitForLoadState('networkidle');
  const card = page.getByTestId('board-workout-card');
  await expect(card).toBeVisible({ timeout: 20_000 });
  await card.getByTestId('board-workout-card-move').click();
  const sheet = page.getByTestId('board-workout-move');
  await sheet.getByTestId('day-picker').locator(`[data-date="${TO}"]`).click();
  const merge = sheet.getByTestId('board-workout-merge');
  await expect(merge).toContainText('איחוד לריצה אחת');
  await page.screenshot({ path: info.outputPath('move-sheet-merge.png') });
  // The sheet stays inside the screen with the extra button.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await merge.click();
  await expect(page.getByTestId('board-toast')).toContainText('אוחדו לריצה אחת', { timeout: 20_000 });
  await expect.poll(async () => (await itayWeek()).map((item) => item.code ?? item.name).join('|'), { timeout: 20_000 }).toMatch(/^EASY·12K[^|]*$/);
});

const cell = (page: Page, date: string) => page.locator(`[data-board-cell="${itay.athleteId}|${date}"]`);
const chips = (page: Page, date: string) => cell(page, date).locator('[data-board-chip]');

async function openBoard(page: Page) {
  await page.goto(`/planning/assignments?week=${WEEK}`);
  await page.waitForLoadState('networkidle');
  await expect(chips(page, TO).first()).toBeVisible({ timeout: 20_000 });
}
/** A mouse drag from the middle of `from` to a point, in small moves so the board takes it for a drag. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 6, from.y + 6, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.move(to.x, to.y);
}
const middle = (box: { x: number; y: number; width: number; height: number }) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

test('a drop on a day that already holds the same easy run adds it next to that run', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'a mouse drag: the computer board only');
  test.setTimeout(120_000);
  await openBoard(page);
  await cell(page, TO).scrollIntoViewIfNeeded();
  const from = (await chips(page, FROM).first().boundingBox())!;
  const target = (await cell(page, TO).boundingBox())!;
  // The empty part of the day, under the run that is already there.
  await drag(page, middle(from), { x: target.x + target.width / 2, y: target.y + target.height - 8 });
  await expect(page.getByText(/^העברה ל/).first(), 'the drag tooltip should offer the move, not refuse it').toBeVisible();
  await page.mouse.up();
  await expect(chips(page, TO)).toHaveCount(2, { timeout: 20_000 });
  await expect(chips(page, FROM)).toHaveCount(0);
  await expect.poll(async () => (await onDay(TO)).length, { timeout: 20_000 }).toBe(2);
});

test('a drop right on the other easy run makes one run of both lengths, and ביטול separates them', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'a mouse drag: the computer board only');
  test.setTimeout(150_000);
  await openBoard(page);
  await cell(page, TO).scrollIntoViewIfNeeded();
  await expect(chips(page, TO)).toHaveCount(2);
  const first = (await chips(page, TO).nth(0).boundingBox())!;
  const second = (await chips(page, TO).nth(1).boundingBox())!;
  await drag(page, middle(second), middle(first));
  await expect(page.getByText('איחוד לריצה אחת').first()).toBeVisible();
  await expect(cell(page, TO).locator('[data-merge-target]')).toHaveCount(1);
  await page.screenshot({ path: info.outputPath('merge-hover.png') });
  await page.mouse.up();

  const toast = page.getByTestId('board-toast');
  await expect(toast).toContainText('אוחדו לריצה אחת', { timeout: 20_000 });
  await expect(chips(page, TO)).toHaveCount(1);
  // The click that ends the drag must not pick the day (the "N cells picked" bar).
  await expect(page.getByTestId('board-selection-bar')).toHaveCount(0);
  await expect.poll(async () => (await onDay(TO)).map((item) => item.code ?? item.name).join('|'), { timeout: 20_000 }).toMatch(/^EASY·12K/);
  await page.screenshot({ path: info.outputPath('merged.png') });

  await toast.getByRole('button', { name: 'ביטול' }).click();
  await expect(toast).toContainText('נפרדות', { timeout: 30_000 });
  await expect(chips(page, TO)).toHaveCount(2);
  await expect.poll(async () => (await onDay(TO)).map((item) => (item.code ?? item.name ?? '').slice(0, 7)).sort().join('|'), { timeout: 20_000 }).toBe('EASY·6K|EASY·6K');
});
