import { expect, test, type Page } from '@playwright/test';
import { authFile, seed } from './qa-env';

// 2026-11-07: an athlete with an approved season plan gets the week proposal built from it: the plan's volume, its
// long run with the marathon part, its two sessions on their days, and the screen says which week of the plan it is.
// The season week is added to the server's answer: nothing is saved.
test.use({ storageState: authFile('coach') });

const iso = (date: Date) => date.toISOString().slice(0, 10);

/** The Sunday after today. */
function nextWeek() {
  const now = new Date();
  const sunday = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + 7 - now.getDay()));
  return iso(sunday);
}

/** Puts a season week on the first athlete and returns that athlete's id once the screen has asked. */
async function seasonOnFirstAthlete(page: Page) {
  let athleteId = '';
  await page.route(/\/api\/coach\/week-autofill\/context/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const athlete = body.athletes[0];
    athleteId = athlete.athleteId;
    athlete.targetKm = 66;
    athlete.blockedDates = [];
    athlete.restDays = [];
    athlete.restDaysThisWeek = null;
    athlete.rejectedAllThisWeek = false;
    athlete.rejectedDatesThisWeek = [];
    athlete.history = { ...(athlete.history ?? {}), recentWeeksKm: [50, 52, 48], lastLongKm: 16, recentQuality: [], painDates: [], recentFeedback: [], nextRace: null, raceDatesAhead: [] };
    athlete.season = {
      weekNumber: 7, totalWeeks: 24, phase: 'build', deload: false, recovering: false, postRace: false,
      raceName: 'מרתון בדיקה', raceDate: '2027-04-25', raceDistanceKm: 42.2,
      plannedKm: 66, longKm: 22, longRun: 'marathon_part', longFastKm: 6, marathonKmInLong: 6, halfMarathonKmInLong: null,
      keySession: 'tempo_t', keySessionKm: 8, keySessionDay: 1, secondSession: 'intervals', secondSessionKm: 5, secondSessionDay: 3,
      races: [],
    };
    await route.fulfill({ response, json: body });
  });
  return () => athleteId;
}

test('the proposal of a season week is the plan\'s week, and says so', async ({ page }) => {
  const week = nextWeek();
  const athleteId = await seasonOnFirstAthlete(page);
  await page.goto(`/planning/proposal?week=${week}`);
  await expect.poll(athleteId, { timeout: 15_000 }).not.toBe('');
  // 2026-11-15: on the phone the season badge ran over the athlete's name in the list. The badges wrap under it.
  const head = page.getByTestId('proposal-card-head').filter({ has: page.locator('.g-proposal-season') }).first();
  if (await head.isVisible()) {
    const name = await head.locator(':scope > :first-child').boundingBox();
    const badge = await head.locator('.g-proposal-season').boundingBox();
    const apart = name!.x + name!.width <= badge!.x + 1 || badge!.x + badge!.width <= name!.x + 1 || name!.y + name!.height <= badge!.y + 1 || badge!.y + badge!.height <= name!.y + 1;
    expect(apart, 'the name and the season badge do not overlap').toBe(true);
  }
  await page.goto(`/planning/proposal?week=${week}&athlete=${athleteId()}`);

  await expect(page.locator('.g-proposal-season:visible').first()).toContainText('תכנית עונה · שבוע 7 מתוך 24');
  const why = page.getByText('למה השבוע הזה').locator('..');
  await expect(why).toContainText('שבוע 7 מתוך 24 בתכנית העונה');
  await expect(why).toContainText('66 ק"מ: נפח השבוע בתכנית העונה');
  await expect(why).toContainText('ארוכה 22 ק"מ לפי תכנית העונה, 6 ק"מ בקצב M');
  await expect(page.getByText(/^66$/).first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('proposal-from-season.png'), fullPage: true });

  // 2026-11-15: a proposed workout opens with its structure strip above the athlete's paces.
  await page.locator('button.g-wp-dr:visible', { has: page.locator('.g-type-tag-sm') }).first().click();
  const pinned = page.getByTestId('wp-pinned-paces');
  await expect(pinned.getByTestId('proposal-workout-peek')).toContainText('קצבים מתוכננים');
  await expect(pinned.locator('table, [data-athlete-id]').first()).toBeVisible();

  // 2026-11-28: a quality workout pinned taller than the sheet hid its last parts and the whole ladder under it.
  // A short window makes its paces taller than half the sheet: they scroll away and every row stays reachable.
  await page.getByTestId('proposal-edit-close').click();
  const ladderStep = page.locator('.g-sheet-body:visible button.g-wp-gr');
  let found = false;
  for (const who of [athleteId(), ...seed.athletes.map((a) => a.athleteId)]) {
    if (who !== athleteId()) await page.goto(`/planning/proposal?week=${week}&athlete=${who}`);
    const days = page.locator('button.g-wp-dr:visible:not([disabled])', { has: page.locator('.g-type-tag-sm') });
    await days.first().waitFor({ timeout: 5_000 }).catch(() => undefined);
    for (let i = 0; i < await days.count() && !found; i++) {
      await days.nth(i).click();
      found = await ladderStep.first().waitFor({ timeout: 2_000 }).then(() => true, () => false);
      if (!found) await page.getByTestId('proposal-edit-close').click();
    }
    if (found) break;
  }
  expect(found, 'a proposed quality workout to open').toBe(true);
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 520 });
  await expect(pinned).toHaveAttribute('data-tall', '');
  const uncovered = async (target: ReturnType<typeof page.locator>) => {
    await target.scrollIntoViewIfNeeded();
    return target.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + Math.min(box.height / 2, 8));
      return !!hit && (node === hit || node.contains(hit));
    });
  };
  expect(await uncovered(pinned.locator('tr, [data-athlete-id] > *').last()), 'the last planned part scrolls into view').toBe(true);
  const lastStep = ladderStep.last();
  expect(await uncovered(lastStep), 'the last ladder step is not hidden under the paces').toBe(true);
  const paces = (await pinned.boundingBox())!;
  const step = (await lastStep.boundingBox())!;
  expect(paces.y + paces.height, 'the tall paces scrolled away instead of staying over the ladder').toBeLessThanOrEqual(step.y + 1);
  await page.screenshot({ path: test.info().outputPath('proposal-day-sheet-short-window.png') });
  // 2026-11-28: on the computer the sheet showed the browser's grey scrollbar with arrows; a thin quiet thumb now.
  expect(await page.locator('.g-sheet-body:visible').last().evaluate((node) => getComputedStyle(node).scrollbarWidth)).toBe('thin');
});
