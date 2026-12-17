import { expect, test, type Locator, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-12-17 (owner): in the season plan, after scrolling down "מבנה" and pressing "הבא", the next step ("איכות לפי
// בלוק") opened where the last one was scrolled to, and he had to scroll up to its top. Each step, and each week opened
// from the review, now opens at its top; back from a week returns to the review table where he left it.
// Every server answer is given here, so nothing is written.
test.use({ storageState: authFile('coach') });

const iso = (date: Date) => date.toISOString().slice(0, 10);
const START = new Date(Date.UTC(2026, 11, 21));
const weekStart = (n: number) => iso(new Date(START.getTime() + (n - 1) * 7 * 86_400_000));
const COUNT = 18;
const weeks = Array.from({ length: COUNT }, (_, index) => ({
  number: index + 1, weekStart: weekStart(index + 1), phase: index < 8 ? 'build' : index < 15 ? 'specific' : 'taper',
  deload: (index + 1) % 4 === 0, deloadByCoach: false, postRace: false,
  plannedKm: 40 + index, longKm: 14 + (index % 6), sources: {}, keySessionDay: 1, secondSessionDay: 3, keySessionKm: 5, secondSessionKm: 4,
  keySessionTurn: 'tempo_t', secondSessionTurn: 'intervals', longRunTurn: 'easy', races: [],
}));
const blocks = [
  { phase: 'build', weeks: 8, keySession: 'tempo_t', secondSession: 'intervals', longRun: 'easy' },
  { phase: 'specific', weeks: 7, keySession: 'tempo_t', secondSession: 'intervals', longRun: 'easy' },
  { phase: 'taper', weeks: 3, keySession: 'tempo_t', secondSession: 'intervals', longRun: 'easy' },
];
const plan = {
  clubId: 'c', athleteId: 'a', status: 'draft', raceGoalId: 'g', raceName: 'מרתון בדיקה', raceDate: weekStart(COUNT + 1), raceDistanceKm: 42.2,
  startWeek: weekStart(1), deloadEvery: 4, peakWeeklyKm: 70, blocks, weeks, updatedAt: '', updatedByEmail: '',
};

/** How far the sheet's scrolling area is scrolled. */
const scrolled = (sheet: Locator) => sheet.evaluate((root) => {
  const all = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))];
  const scroller = all.find((el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight);
  return scroller ? scroller.scrollTop : 0;
});

const scrollToBottom = (sheet: Locator) => sheet.evaluate((root) => {
  const all = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))];
  const scroller = all.find((el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight);
  if (scroller) scroller.scrollTop = scroller.scrollHeight;
  return scroller ? scroller.scrollTop : 0;
});

/** Where a row's header stands against the sheet's visible area (0 = top of the area, inside = 0..height). */
const headerInView = (row: Locator) => row.evaluate((el) => {
  let scroller: HTMLElement | null = el.parentElement;
  while (scroller && !(['auto', 'scroll'].includes(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) scroller = scroller.parentElement;
  const view = (scroller ?? document.documentElement).getBoundingClientRect();
  const header = el.getBoundingClientRect();
  return header.top >= view.top && header.bottom <= view.bottom;
});

async function openSeasonFirstStep(page: Page) {
  const who = athlete('noa');
  await page.route(`**/api/coach/athletes/${who.athleteId}/season-plan`, (route) => route.fulfill({
    json: route.request().method() === 'GET'
      ? { races: [{ goalId: 'g', name: 'מרתון בדיקה', date: weekStart(COUNT + 1), distanceKm: 42.2, priority: 'A', daysUntil: 120 }], startingPoint: { vdot: 45 }, warnings: [], today: iso(new Date()), plan }
      : { plan, warnings: [] },
  }));
  await page.route('**/season-plan/preview', (route) => route.fulfill({ json: { plan, warnings: [] } }));

  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(who.athleteId)}&tab=board`);
  await page.locator('.g-season-open').click();
  const sheet = page.getByTestId('season-plan-sheet');
  await expect(sheet).toBeVisible();
  // A saved plan opens on the review: "עריכת העונה" goes back to the first step.
  const edit = page.getByTestId('season-edit');
  if (await edit.isVisible()) await edit.click();
  await expect(page.getByTestId('season-next')).toBeVisible();
  return sheet;
}

test('each season step opens at its top, and back from a week returns to the same place in the review', async ({ page }) => {
  const sheet = await openSeasonFirstStep(page);
  const next = page.getByTestId('season-next');
  expect(await scrollToBottom(sheet)).toBeGreaterThan(0);
  await next.click();
  await expect(page.getByTestId('season-block-build')).toBeVisible();
  await expect.poll(() => scrolled(sheet)).toBe(0);

  // On to the review: the table opens at its top too.
  await scrollToBottom(sheet);
  await page.getByTestId('season-next').click();
  const row = page.getByTestId('season-week-14');
  await expect(row).toBeVisible();
  await expect.poll(() => scrolled(sheet)).toBe(0);

  // A week far down the table opens at its top; back lands where the table was.
  await row.scrollIntoViewIfNeeded();
  const reviewTop = await scrolled(sheet);
  expect(reviewTop).toBeGreaterThan(0);
  await row.click();
  await expect(page.getByTestId('season-week-14')).toHaveCount(0);
  await expect.poll(() => scrolled(sheet)).toBe(0);
  await sheet.getByRole('button', { name: 'חזרה' }).first().click();
  await expect(row).toBeVisible();
  await expect.poll(() => scrolled(sheet)).toBe(reviewTop);
});

// The same inside a step: a row that opens (the long run of the next block) is read from its header, also when the
// tall row open above it closes and everything moves up.
test('a row that opens inside a season step is shown from its header', async ({ page }) => {
  await openSeasonFirstStep(page);
  await page.getByTestId('season-next').click();
  const longOf = (phase: string) => page.getByTestId(`season-block-${phase}`).locator('.g-glist-row').filter({ hasText: 'ריצה ארוכה' }).first();
  await longOf('build').click();
  await expect(longOf('build')).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => headerInView(longOf('build'))).toBe(true);
  await longOf('specific').scrollIntoViewIfNeeded();
  await longOf('specific').click();
  await expect(longOf('specific')).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => headerInView(longOf('specific'))).toBe(true);
});
