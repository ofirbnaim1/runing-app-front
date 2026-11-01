import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// The board's picked cells and its cell menu (2026-10-31): "שיבוץ ל־N" opens the one assign flow with the picked
// athletes (and their day when it is one), and the right-click menu offers only "שיבוץ אימון" and a rest day; no
// brush, no command palette, no picker sheet; a side-panel workout's "שיבוץ" opens the flow at עריכה. Only opens screens:
// nothing is saved. Run with --workers=1.
test.use({ storageState: authFile('coach') });
test.describe.configure({ mode: 'serial' });

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Five weeks ahead: no other spec writes there.
const sunday = (() => {
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() + 35);
})();
const WEEK = iso(sunday);
const DAY = iso(new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + 2));
const seeded = ['noa', 'itay', 'maya'].map(athlete);

function ctx() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  const read = (name: string) => items.find((item) => item.name === name)?.value ?? '';
  return { headers: { Authorization: `Bearer ${read('runcompare_access_token')}` }, clubId: read('runcompare_planning_club_id') };
}
/** Two seeded athletes with nothing on DAY, so both cells count as free. */
async function freeOnDay() {
  const { headers, clubId } = ctx();
  const query = new URLSearchParams({ clubId, dateFrom: DAY, dateTo: DAY });
  const response = await fetch(`${API_URL}/api/coach/assignments?${query}`, { headers });
  if (!response.ok) throw new Error(`list ${response.status}`);
  const body = await response.json() as { items: { athleteId?: string; status?: string }[] };
  const busy = new Set(body.items.filter((item) => item.status !== 'cancelled').map((item) => item.athleteId));
  const free = seeded.filter((item) => !busy.has(item.athleteId)).slice(0, 2);
  expect(free, `two seeded athletes must be free on ${DAY}`).toHaveLength(2);
  return free;
}
async function openBoard(page: Page) {
  await page.goto(`/planning/assignments?week=${WEEK}`);
  await page.waitForLoadState('networkidle');
}
/** In the flow: a Library workout, then on to ספורטאים, where the picked athletes are the ones marked. */
async function expectMarked(page: Page, marked: ReadonlyArray<{ name: string }>) {
  await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  await page.getByTestId('lr-type-easy').click();
  await page.getByTestId('lr-row').first().click();
  const review = page.getByTestId('assign-flow-review');
  for (let i = 0; i < 3 && !(await review.isVisible()); i += 1) {
    await page.getByTestId('assign-flow-next').filter({ visible: true }).click();
    await review.waitFor({ timeout: 5_000 }).catch(() => undefined);
  }
  await expect(review).toBeVisible();
  for (const item of seeded) {
    const box = review.getByRole('checkbox', { name: item.name });
    if (marked.some((m) => m.name === item.name)) await expect(box, `${item.name} should be marked`).toBeChecked();
    else if (await box.count()) await expect(box, `${item.name} should not be marked`).not.toBeChecked();
  }
}

test('"שיבוץ ל־N": the picked cells open the assign flow with those athletes and that day', async ({ page }, info) => {
  test.setTimeout(120_000);
  const free = await freeOnDay();
  await openBoard(page);

  if (info.project.name === 'phone') {
    await page.locator(`[data-testid="mboard-day"][data-date="${DAY}"]`).click();
    for (const item of free) await page.getByTestId('mboard-empty').and(page.getByRole('button', { name: new RegExp(`בחירת ${item.name} `) })).click();
    await expect(page.getByTestId('day-pick-assign')).toHaveText('שיבוץ ל־2');
    await page.getByTestId('day-pick-assign').click();
  } else {
    for (const item of free) {
      await page.locator(`[data-board-cell="${item.athleteId}|${DAY}"]`).click({ modifiers: ['ControlOrMeta'], position: { x: 6, y: 6 } });
    }
    const bar = page.getByTestId('board-selection-bar');
    await expect(bar).toBeVisible();
    await expect(bar.getByTestId('board-selection-assign')).toHaveText('שיבוץ ל־2');
    // One way to pick a workout: no picker sheet, palette or brush beside it.
    await expect(page.getByTestId('board-selection-pick')).toHaveCount(0);
    await expect(page.getByTestId('board-brush-bar')).toHaveCount(0);
    await bar.getByTestId('board-selection-assign').click();
  }

  await expect(page).toHaveURL(/\/planning\/assign\?/);
  const url = new URL(page.url());
  expect(url.searchParams.get('athletes')?.split(',').sort()).toEqual(free.map((item) => item.athleteId).sort());
  expect(url.searchParams.get('date')).toBe(DAY);
  await expectMarked(page, free);
});

// The QA coach's Library is empty, so the families tab (its built-in workouts) stands in for a Library card: both
// call the same "שיבוץ" with the picked athletes.
test('the side panel: a workout\'s "שיבוץ" opens the flow at עריכה with that workout and the picked athletes', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'the side panel is desktop only; the phone picks a workout inside the flow');
  test.setTimeout(120_000);
  const free = await freeOnDay();
  await openBoard(page);
  for (const item of free) {
    await page.locator(`[data-board-cell="${item.athleteId}|${DAY}"]`).click({ modifiers: ['ControlOrMeta'], position: { x: 6, y: 6 } });
  }
  const rail = page.getByTestId('coach-board-library-rail');
  if (await rail.isVisible()) await rail.click();
  const panel = page.getByTestId('coach-board-library');
  // No drag onto the board any more: nothing in the panel is draggable.
  await expect(panel.locator('[draggable="true"], .cursor-grab')).toHaveCount(0);
  await panel.getByRole('tab', { name: 'משפחות' }).click();
  // A type shows its catalog shapes even with nothing saved.
  await panel.getByRole('navigation', { name: 'עץ הספרייה' }).getByRole('button', { name: 'קל', exact: true }).click();
  await panel.locator('.g-lf-card').first().click();
  await panel.getByTestId('family-cell').first().click();
  await panel.getByTestId('family-assign').click();
  await expect(page).toHaveURL(/\/planning\/assign\?/);
  const url = new URL(page.url());
  expect(url.searchParams.get('template') ?? url.searchParams.get('cell')).toBeTruthy();
  expect(url.searchParams.get('athletes')?.split(',').sort()).toEqual(free.map((item) => item.athleteId).sort());
  expect(url.searchParams.get('date')).toBe(DAY);
  await expect(page.getByTestId('assign-flow-step-2')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
});

test('the cell menu: "שיבוץ אימון" opens the flow for that athlete and day, and a rest day is offered', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'a right-click menu is desktop only; the phone has the cell "+"');
  test.setTimeout(120_000);
  const [first] = await freeOnDay();
  await openBoard(page);
  await page.locator(`[data-board-cell="${first.athleteId}|${DAY}"]`).click({ button: 'right', position: { x: 6, y: 6 } });
  await expect(page.getByTestId('board-cell-assign')).toHaveText('שיבוץ אימון');
  await expect(page.getByTestId('board-cell-rest-day')).toHaveText('יום מנוחה השבוע');
  await expect(page.getByTestId('board-cell-assign-from-library')).toHaveCount(0);
  await page.getByTestId('board-cell-assign').click();
  await expect(page).toHaveURL(/\/planning\/assign\?/);
  const url = new URL(page.url());
  expect(url.searchParams.get('athleteId')).toBe(first.athleteId);
  expect(url.searchParams.get('date')).toBe(DAY);
  await expect(page.getByTestId('assign-flow-for')).toContainText(first.name);
});
