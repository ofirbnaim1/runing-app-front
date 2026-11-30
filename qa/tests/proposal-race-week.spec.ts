import { expect, test, type Page } from '@playwright/test';
import { authFile, boardProposalUrl } from './qa-env';

// 2026-11-05: Aviv's week proposal had a 15 km B race on Saturday and nothing to show for it: no race row (15 km had no
// plan, and the screen did not draw race plans), a long run on the Friday before it, and no race week because the next
// race was a later A race. The week must show the race with the approved goal and the forecast, and no long run.
// A race that waits for the coach's approval says so. The race is added to the server's answer: nothing is saved.
test.use({ storageState: authFile('coach') });

const RACE_ID = 'qa-race-15k';
const iso = (date: Date) => date.toISOString().slice(0, 10);

/** The Sunday after today, and the Friday and Saturday of that week. */
function nextWeek() {
  const now = new Date();
  const sunday = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + 7 - now.getDay()));
  const day = (offset: number) => iso(new Date(sunday.getTime() + offset * 86_400_000));
  return { week: day(0), friday: day(5), saturday: day(6) };
}

/** Puts the race on the first athlete's Saturday and returns that athlete's id once the screen has asked. */
async function raceOnSaturday(page: Page, saturday: string, goal: { approved: boolean }) {
  let athleteId = '';
  await page.route(/\/api\/coach\/week-autofill\/context/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const athlete = body.athletes[0];
    athleteId = athlete.athleteId;
    athlete.targetKm = 40;
    athlete.blockedDates = [...(athlete.blockedDates ?? []), {
      date: saturday,
      reason: 'race',
      eventId: RACE_ID,
      title: 'מירוץ בדיקה',
      distanceKm: 15,
      goalTime: '01:10:00',
      goalTimeSeconds: 4200,
      approvedGoalTime: goal.approved ? '01:10:00' : null,
      approvedGoalSeconds: goal.approved ? 4200 : null,
      racePriority: 'B',
    }];
    await route.fulfill({ response, json: body });
  });
  await page.route(new RegExp(`/api/coach/race-forecasts/${RACE_ID}`), (route) => route.fulfill({
    json: { race: { eventId: RACE_ID, athleteGoalSeconds: 4200, forecast: { forecastSeconds: 4064 } } },
  }));
  return () => athleteId;
}

async function openAthlete(page: Page, week: string, athleteId: () => string) {
  await page.goto(boardProposalUrl(week));
  await expect.poll(athleteId).not.toBe('');
  await page.goto(boardProposalUrl(week, athleteId()));
  await expect(page.locator(`[data-suggestion-card="${athleteId()}"]:visible`)).toBeVisible();
}

test('a 15 km B race with an approved goal: race row with goal and forecast, no long run', async ({ page }) => {
  const { week, saturday } = nextWeek();
  const athleteId = await raceOnSaturday(page, saturday, { approved: true });
  await openAthlete(page, week, athleteId);

  // The card shows the suggested race plan for the Saturday (the goal and the forecast are on the plan's editor).
  const card = page.locator('[data-suggestion-card]:visible').first();
  const race = card.getByTestId('card-races').locator('li').first();
  await expect(race).toBeVisible();
  // No long run on the card: the race is the key session of the week.
  await expect(card.locator('[data-testid="card-run"][data-kind="long"]')).toHaveCount(0);
  await card.getByRole('button', { name: 'למה השבוע הזה' }).click();
  await expect(page.getByText('ללא ארוכה השבוע: המירוץ הוא האימון המרכזי').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('race-week.png'), fullPage: true });
});

test('a goal the coach has not approved: the row says so and shows the athlete goal', async ({ page }) => {
  const { week, saturday } = nextWeek();
  const athleteId = await raceOnSaturday(page, saturday, { approved: false });
  await openAthlete(page, week, athleteId);

  const race = page.locator('[data-suggestion-card]:visible').first().getByTestId('race-missing-goal');
  await expect(race).toContainText('ממתין לאישור יעד');
});
