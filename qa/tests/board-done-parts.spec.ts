import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { athlete, authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-12-18: a workout already run, opened on the coach's board, was a wide table of "חזרה 1…N" columns that scrolled
// sideways (28 columns for a 7-round fartlek) with no total. The owner approved the sketch (RFbEXEGZ…): the assign
// flow's parts table with what was run — a row per part in the workout's order, the main part amber and opening to its
// rounds, then the main part and the whole workout apart; pace, time, km and heart rate. Read only: Noa's seeded run.
test.use({ storageState: authFile('coach') });

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const noa = athlete('noa');

function ctx() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  const read = (name: string) => items.find((item) => item.name === name)?.value ?? '';
  return { headers: { Authorization: `Bearer ${read('runcompare_access_token')}` }, clubId: read('runcompare_planning_club_id') };
}

async function seededRun(): Promise<{ id: string; week: string }> {
  const { headers, clubId } = ctx();
  const today = new Date();
  const query = new URLSearchParams({
    clubId,
    dateFrom: iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 60)),
    dateTo: iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7)),
  });
  const response = await fetch(`${API_URL}/api/coach/assignments?${query}`, { headers });
  if (!response.ok) throw new Error(`list ${response.status}`);
  const body = await response.json() as { items: { assignedWorkoutId: string; athleteId: string; scheduledDate: string; garminActivityId?: string | null }[] };
  const item = body.items.find((entry) => entry.athleteId === noa.athleteId && entry.garminActivityId === RUN_WITH_PLAN);
  if (!item) throw new Error('the seeded run is not linked to its workout');
  const date = new Date(`${item.scheduledDate.slice(0, 10)}T12:00:00`);
  return { id: item.assignedWorkoutId, week: iso(new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay())) };
}

test('a run already done on the board reads as the parts table: amber main part, its rounds, main part and whole workout', async ({ page }, info) => {
  test.setTimeout(90_000);
  const { id, week } = await seededRun();
  // The seeded run is five single steps: it is answered as a warm-up, three rounds of one repeat and a cool-down.
  await page.route(new RegExp(`/api/workouts/${RUN_WITH_PLAN}(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    (body.plannedVsActual?.groups ?? []).forEach((group: Record<string, unknown>, index: number) => {
      if (index === 0) group.intensity = 'Warmup';
      else if (index === 4) group.intensity = 'Cooldown';
      else Object.assign(group, { isInsideRepeat: true, repeatParentStepIndex: 1, repeatCount: 3, repeatChildIndex: 0, repeatChildCount: 1, repeatIterationIndex: index });
    });
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/planning/assignments?week=${week}&workout=${encodeURIComponent(id)}`);
  const card = page.getByTestId('board-workout-card');
  await expect(card).toBeVisible({ timeout: 20_000 });

  const parts = card.getByTestId('done-parts');
  await expect(parts).toBeVisible({ timeout: 20_000 });
  // Pace · time · km · heart rate; no column per rep any more.
  await expect(parts.locator('thead')).toContainText('קצב');
  await expect(parts.locator('thead')).toContainText('דופק');
  await expect(card.getByText('חזרה 1', { exact: true })).toHaveCount(0);
  // The workout's order: warm-up first, cool-down last, the reps in one amber row in between.
  const kinds = await parts.locator('tbody > tr[data-part]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-part')));
  expect(kinds[0]).toBe('warmup');
  expect(kinds[kinds.length - 1]).toBe('cooldown');
  const main = parts.locator('tr[data-part="main"]');
  await expect(main.first()).toContainText('3×');
  await expect(main.first()).toHaveClass(/is-main/);

  // The main row opens to its rounds: a list on the phone, one line of cells on the computer.
  await main.first().getByRole('button').click();
  if (info.project.name === 'phone') await expect(parts.locator('tr[data-part="item"]').first()).toContainText('סבב 1');
  else await expect(parts.locator('tr[data-part="rounds"] .g-done-rounds > span')).toHaveCount(3);

  const sums = card.getByTestId('done-sums');
  await expect(sums.locator('tr[data-sum="main"]')).toContainText('חלק מרכזי');
  await expect(sums.locator('tr[data-sum="whole"]')).toContainText('כל האימון');

  // Nothing scrolls sideways in the card.
  const wide = await card.evaluate((element) => [...element.querySelectorAll('.g-done-card')].some((node) => node.scrollWidth > node.clientWidth + 1));
  expect(wide, 'the parts card scrolls sideways').toBe(false);
  await card.screenshot({ path: `test-results/board-done-parts-${info.project.name}.png` });

  // No number runs into the one beside it, on a narrow phone too ("22.01" and "1:50:25" in the whole workout).
  const overflowing = () => card.evaluate((element) => [...element.querySelectorAll('.g-done-parts td')]
    .filter((cell) => cell.scrollWidth > cell.clientWidth + 1).map((cell) => cell.textContent));
  expect(await overflowing(), 'a cell is wider than its column').toEqual([]);
  if (info.project.name === 'phone') {
    await page.setViewportSize({ width: 360, height: 780 });
    expect(await overflowing(), 'a cell is wider than its column at 360').toEqual([]);
    await card.screenshot({ path: 'test-results/board-done-parts-phone-360.png' });
  }
});
