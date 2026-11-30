import { expect, test, type Page } from '@playwright/test';
import { authFile, boardProposalUrl } from './qa-env';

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

test("the proposal of a season week is the plan's week, and says so", async ({ page }) => {
  const week = nextWeek();
  const athleteId = await seasonOnFirstAthlete(page);
  await page.goto(boardProposalUrl(week));
  await expect.poll(athleteId, { timeout: 15_000 }).not.toBe('');
  await page.goto(boardProposalUrl(week, athleteId()));

  // 2026-11-15: the season badge ran over the athlete's name. It sits in its own row under the name now.
  const card = page.locator(`[data-suggestion-card="${athleteId()}"]:visible`);
  await expect(card.getByTestId('card-status')).toContainText('תכנית עונה · שבוע 7 מתוך 24');
  const name = await card.locator('span.font-semibold').first().boundingBox();
  const badge = await card.getByTestId('card-status').boundingBox();
  expect(name!.y + name!.height <= badge!.y + 1 || badge!.y + badge!.height <= name!.y + 1, 'the name and the season badge do not overlap').toBe(true);

  await card.getByRole('button', { name: 'למה השבוע הזה' }).click();
  const why = card.getByTestId('card-why');
  await expect(why).toContainText('שבוע 7 מתוך 24 בתכנית העונה');
  await expect(why).toContainText('66 ק"מ: נפח השבוע בתכנית העונה');
  await expect(why).toContainText('ארוכה 22 ק"מ לפי תכנית העונה, 6 ק"מ בקצב M');
  await expect(card).toContainText('66');
  await page.screenshot({ path: test.info().outputPath('proposal-from-season.png'), fullPage: true });

  // A proposed key session opens the board's workout card, with the athlete's paces.
  await card.getByTestId('card-quality-pick').first().click();
  await expect(page.getByTestId('board-workout-card').or(page.getByRole('dialog')).first()).toBeVisible();
});
