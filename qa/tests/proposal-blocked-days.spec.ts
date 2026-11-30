import { expect, test, type Page } from '@playwright/test';
import { authFile, boardProposalUrl } from './qa-env';

// 2026-11-14: an athlete was not available Sunday to Thursday, and the week proposal put the whole 85 km on the two
// days left: 53 km easy on Friday and a 32 km long run on Saturday, under a "לבדיקה" card. Now a day never passes its
// cap, the km that fit nowhere are left out with a note, and two free days hold easy runs only.
// The blocked days are added to the server's answer: nothing is saved.
test.use({ storageState: authFile('coach') });

const iso = (date: Date) => date.toISOString().slice(0, 10);

function nextWeek() {
  const now = new Date();
  const sunday = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + 7 - now.getDay()));
  const day = (offset: number) => iso(new Date(sunday.getTime() + offset * 86_400_000));
  return { week: day(0), day };
}

/** The first athlete: an 85 km week, steady history, and the given days of the week marked "not available". */
async function blockDays(page: Page, dates: string[]) {
  let athleteId = '';
  await page.route(/\/api\/coach\/week-autofill\/context/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const athlete = body.athletes[0];
    athleteId = athlete.athleteId;
    athlete.targetKm = 85;
    athlete.season = null;
    athlete.restDays = [];
    athlete.restDaysThisWeek = null;
    athlete.unplannedRuns = [];
    athlete.history = { recentWeeksKm: [83, 85, 80], lastLongKm: 31, recentQuality: [], painDates: [], nextRace: null };
    athlete.blockedDates = dates.map((date) => ({ date, reason: 'unavailable' }));
    await route.fulfill({ response, json: body });
  });
  return () => athleteId;
}

async function openAthlete(page: Page, week: string, athleteId: () => string) {
  await page.goto(boardProposalUrl(week));
  await expect.poll(athleteId).not.toBe('');
  await page.goto(boardProposalUrl(week, athleteId()));
  await expect(page.locator(`[data-suggestion-card="${athleteId()}"]:visible`)).toBeVisible();
  // "Why this week" is folded on the card: open it so its lines can be read.
  await page.locator(`[data-suggestion-card="${athleteId()}"]:visible`).getByRole('button', { name: 'למה השבוע הזה' }).click();
}

/** The km of every proposed run on the visible day rows (a workout the coach already scheduled is not a proposal). */
async function rowKm(page: Page): Promise<number[]> {
  // The suggestions panel lists proposals only (a workout the coach already scheduled is on the board, not on the card).
  const runs = await page.locator('[data-suggestion-card]:visible [data-testid="card-run"]').evaluateAll((nodes) => nodes.map((node) => Number(node.getAttribute('data-km'))));
  return runs.filter((km) => !Number.isNaN(km));
}

test('five blocked days: easy runs only on the two days left, no day over its cap, a note instead of "לבדיקה"', async ({ page }) => {
  const { week, day } = nextWeek();
  const athleteId = await blockDays(page, [0, 1, 2, 3, 4].map(day));
  await openAthlete(page, week, athleteId);

  await expect(page.getByText('רק 2 ימים פנויים השבוע: ריצות קלות בלבד').first()).toBeVisible();
  await expect(page.getByText(/ק"מ במקום 85: הימים הפנויים לא מכילים יותר/).first()).toBeVisible();
  await expect(page.getByText('אי אפשר לשבץ את כל הריצות בלי לחרוג מהמגבלות')).toHaveCount(0);

  const km = await rowKm(page);
  expect(km.length).toBe(2);
  // 'Why this week' says the volume the week really holds.
  await expect(page.getByText(/לא נכנסים בימים הפנויים/).first()).toBeVisible();
  await expect(page.getByText('85 ק"מ: השבוע החזק מבין 3 האחרונים היה 85 ק"מ')).toHaveCount(0);
  // 85 km a week, last long run 31 km: the higher of 20% of the week (17) and 60% of the long run (19).
  for (const value of km) expect(value).toBeLessThanOrEqual(19);
  await expect(page.locator('[data-suggestion-card]:visible [data-testid="card-run"][data-kind="long"]')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('blocked-days.png'), fullPage: true });
});

test('two blocked days: two quality sessions and no long run', async ({ page }) => {
  const { week, day } = nextWeek();
  const athleteId = await blockDays(page, [0, 1].map(day));
  await openAthlete(page, week, athleteId);

  await expect(page.getByText('רק 5 ימים פנויים השבוע: שני אימוני איכות, בלי ארוכה').first()).toBeVisible();
  await expect(page.locator('[data-suggestion-card]:visible [data-testid="card-run"][data-kind="long"]')).toHaveCount(0);
  for (const value of await rowKm(page)) expect(value).toBeLessThanOrEqual(19);
});
