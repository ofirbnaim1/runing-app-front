import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-21: the long run by its shape. The coach picks a shape tile (each with its pace strip), the pace of its fast
// part and the fast km for the block; the preview reads the long as the athlete runs it, names its Library family,
// and lists the long of every week of the block (the lighter week easy). A 15K plan's long used to become an easy long.
// 2026-11-28: the fast km chips gave way to the segments card: km and pace of every segment, the coach's own pace,
// a segment that grows across the block, add and remove, and "חסר" when the segments run past the week's long.
// Every server answer is given here, so nothing is written.
test.use({ storageState: authFile('coach') });

const iso = (date: Date) => date.toISOString().slice(0, 10);
const START = new Date(Date.UTC(2026, 10, 15));
const weekStart = (n: number) => iso(new Date(START.getTime() + (n - 1) * 7 * 86_400_000));
const COUNT = 6;
const weeks = Array.from({ length: COUNT }, (_, index) => ({
  number: index + 1, weekStart: weekStart(index + 1), phase: 'build', deload: index + 1 === 4, deloadByCoach: false, postRace: false,
  plannedKm: 40 + index * 2, longKm: index + 1 === 4 ? 13 : 14 + index, sources: {}, keySessionDay: 1, secondSessionDay: 3, keySessionKm: 5, secondSessionKm: 4,
  keySessionTurn: 'tempo_t', secondSessionTurn: 'intervals', longRunTurn: index + 1 === 4 ? 'easy' : 'part_15k', races: [],
}));
// An old plan: its long is still "part at 15K pace", and it reads as a fast finish at HM.
const blocks = [
  { phase: 'build', weeks: COUNT, keySession: 'tempo_t', secondSession: 'intervals', longRun: 'part_15k', longRunInLightWeek: 'easy' },
  { phase: 'specific', weeks: 0, keySession: 'tempo_t', secondSession: 'intervals', longRun: 'easy' },
  { phase: 'taper', weeks: 0, keySession: 'tempo_t', secondSession: 'intervals', longRun: 'easy' },
];
const plan = {
  clubId: 'c', athleteId: 'a', status: 'draft', raceGoalId: 'g', raceName: 'מירוץ 15 ק"מ', raceDate: weekStart(COUNT + 1), raceDistanceKm: 15,
  startWeek: weekStart(1), deloadEvery: 4, peakWeeklyKm: 55, blocks, weeks, updatedAt: '', updatedByEmail: '',
};

test('the coach picks the long run by its shape, and sees it in every week of the block', async ({ page }, info) => {
  const who = athlete('noa');
  const sent: Array<{ blocks?: Array<Record<string, unknown>> }> = [];
  await page.route(`**/api/coach/athletes/${who.athleteId}/season-plan`, (route) => {
    if (route.request().method() !== 'GET') sent.push(route.request().postDataJSON());
    return route.fulfill({
      json: route.request().method() === 'GET'
        ? { races: [{ goalId: 'g', name: 'מירוץ 15 ק"מ', date: weekStart(COUNT + 1), distanceKm: 15, priority: 'A', daysUntil: 45 }], startingPoint: { vdot: 45 }, warnings: [], today: iso(new Date()), plan }
        : { plan, warnings: [] },
    });
  });
  await page.route('**/season-plan/preview', (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: { plan, warnings: [] } });
  });

  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(who.athleteId)}&tab=board`);
  await page.locator('.g-season-open').click();
  const sheet = page.getByTestId('season-plan-sheet');
  await expect(sheet).toBeVisible();
  const block = page.getByTestId('season-block-build');
  for (let i = 0; i < 3 && !(await block.isVisible()); i++) {
    const next = page.getByTestId('season-next');
    if (await next.isVisible()) await next.click();
    else await sheet.getByRole('button', { name: /איכות|בלוקים/ }).first().click();
  }
  await expect(block).toBeVisible();

  // The old kind reads as its shape.
  const longRow = block.getByRole('button', { name: /ריצה ארוכה/ }).first();
  await expect(longRow).toContainText('סיום מהיר · HM');
  await longRow.click();
  const tiles = block.getByTestId('long-shape-tiles');
  await expect(tiles.getByRole('radio')).toHaveCount(7);
  await expect(tiles.getByRole('radio', { name: 'סיום מהיר' })).toHaveAttribute('aria-checked', 'true');

  // Before any change: the shape's own segments, and its Library family.
  const preview = block.getByTestId('long-preview');
  await expect(preview).toContainText('ק"מ בקצב HM');
  await expect(preview).toContainText('מהספרייה:');
  // "@HM" stays one Latin run: it read "HM@" in the right-to-left line.
  await expect(preview).toContainText('⁦@HM⁩');
  const card = block.getByTestId('long-segments');
  const rows = card.getByTestId('long-segment');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('השאר');
  await expect(rows.nth(0).getByRole('button', { name: /הסרת/ })).toHaveCount(0);

  // The HM segment: 4 km, growing to 6 across the block, the lighter week easy.
  const fast = rows.nth(1);
  const distance = fast.getByRole('group', { name: 'מרחק' });
  for (let i = 0; i < 20; i++) {
    const now = parseFloat(await distance.locator('output').innerText());
    if (now === 4) break;
    await distance.getByRole('button', { name: now > 4 ? /פחות/ : /יותר/ }).click();
  }
  await expect(distance.locator('output')).toContainText('4');
  await fast.getByRole('button', { name: 'גדל' }).click();
  const upTo = fast.getByRole('group', { name: 'עד' });
  await expect(upTo).toBeVisible();
  await expect(upTo.locator('output')).toContainText('6');
  await expect(card).toContainText('מקטעים');
  await expect(preview).toContainText('קוד האימון:');
  await expect(preview).not.toContainText('מהספרייה:');
  // 2026-11-29: the summary under the segments, one row per segment and the whole run, each with its km and pace.
  const summary = card.getByTestId('long-segments-summary');
  await expect(summary).toContainText('סיכום הריצה');
  await expect(summary).toContainText('קצב ממוצע לק"מ');
  await expect(summary.getByTestId('long-segments-summary-row')).toHaveCount(2);
  // Sized for the sample week, where the HM segment has grown to 6 km; its pace reads m:ss.
  await expect(summary.getByTestId('long-segments-summary-row').nth(1)).toContainText(/HM.*6 ק"מ.*\d:\d\d/);
  const whole = summary.getByTestId('long-segments-summary-total');
  await expect(whole).toContainText('כל הריצה');
  await expect(whole).toContainText(/\d:\d\d|—/);  const list = block.getByTestId('long-weeks');
  if (info.project.name === 'phone') await block.locator('.g-lshape-fold > summary').click();
  await expect(list.locator('li')).toHaveCount(COUNT);
  await expect(list.locator('li').nth(0)).toContainText('4 ק"מ בקצב HM');
  await expect(list.locator('li').nth(COUNT - 1)).toContainText('6 ק"מ בקצב HM');
  await expect(list.locator('li').nth(3)).toContainText('הפחתה');
  await expect(list.locator('li').nth(3)).not.toContainText('בקצב');

  // The coach's own pace: 5 s faster than HM, tagged "משלי". On the phone the pace opens on tap.
  if (info.project.name === 'phone') await fast.locator('.g-lseg-pace-open').click();
  await fast.getByRole('radio', { name: 'הקצב שלי' }).first().click();
  const clock = fast.getByRole('textbox', { name: /הקצב שלי/ });
  const before = await clock.inputValue();
  await fast.getByRole('button', { name: '5 שניות מהר יותר' }).click();
  await expect(clock).not.toHaveValue(before);
  await expect(fast).toContainText('משלי');
  await clock.fill('4:20');
  await expect(preview).toContainText('4:20');

  // Add a segment, then remove it; a long the segments cannot fit says how much is short.
  await card.getByRole('button', { name: '+ הוספת מקטע' }).click();
  await expect(rows).toHaveCount(3);
  await rows.nth(2).getByRole('button', { name: /הסרת/ }).click();
  await expect(rows).toHaveCount(2);
  const reps = fast.getByRole('radio', { name: 'חזרות' });
  await reps.click();
  const count = fast.getByRole('group', { name: 'חזרות' });
  for (let i = 0; i < 12; i++) await count.getByRole('button', { name: /יותר/ }).click();
  await expect(card.locator('.g-lseg-over')).toContainText('חסר');
  // What the sheet sends: the segments on the block.
  await expect.poll(() => JSON.stringify(sent.at(-1)?.blocks?.[0]?.longRunSegments ?? null)).toContain('"kind":"repeats"');
  // Back to the shape's own segments: they fit again, and the sheet sends none.
  await card.locator('.g-lseg-top .g-lseg-link').click();
  await expect(card.locator('.g-lseg-over')).toHaveCount(0);
  await expect(rows).toHaveCount(2);
  await expect.poll(() => sent.at(-1)?.blocks?.[0]?.longRunSegments ?? null).toBeNull();
  await page.screenshot({ path: `test-results/season-long-shapes-${info.project.name}.png`, fullPage: true });
  // 2026-11-28: in a narrow computer window the week list sat on top of the shape tiles. Narrow or wide,
  // the tiles and the list never overlap: the list moves under the tiles when the row has no room.
  // Each tile is measured: a squeezed tile column overflows its own box, so the column's box alone misses it.
  const apart = () => block.evaluate((root) => {
    const b = root.querySelector('[data-testid="long-weeks"]')!.getBoundingClientRect();
    return [...root.querySelectorAll('[data-testid="long-shape-tiles"] [role="radio"]')].every((tile) => {
      const a = tile.getBoundingClientRect();
      return a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
    });
  });
  expect(await apart()).toBe(true);
  if (info.project.name !== 'phone') {
    await page.setViewportSize({ width: 800, height: 900 });
    await expect.poll(apart).toBe(true);
    await page.screenshot({ path: `test-results/season-long-shapes-narrow-${info.project.name}.png`, fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  // Another shape: a block in the middle, at M.
  await tiles.getByRole('radio', { name: 'גוש באמצע' }).click();
  await expect(block.getByTestId('long-pace')).toContainText('קצב הגוש');
  await expect(preview).toContainText('ק"מ בקצב M');
  await block.getByTestId('long-preview').screenshot({ path: `test-results/season-long-preview-${info.project.name}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});
