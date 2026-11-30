import { expect, test, type Page } from '@playwright/test';
import { athlete as seeded, authFile, boardProposalUrl } from './qa-env';

// 2026-11-21: Chen ran 15m + 22m, 10m + 15m + 18m with a short walk between, yet the week proposal gave her the
// first ladder step, RNWK·15×(30s@E+90sW): none of her sessions was a ladder workout, so the ladder knew nothing.
// Now her own running places her: 22 minutes without a walk → the step above it (30 minutes non-stop).
// The history is added to the server's answer: nothing is saved.
test.use({ storageState: authFile('coach') });

const iso = (date: Date) => date.toISOString().slice(0, 10);

function nextWeek() {
  const now = new Date();
  const sunday = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + 7 - now.getDay()));
  return { week: iso(sunday), before: (days: number) => iso(new Date(sunday.getTime() - days * 86_400_000)) };
}

// Dana ("chain"): a seeded athlete whose next week is still empty, so the proposal is the system's own.
async function asChen(page: Page, before: (days: number) => string, extra: Array<{ days: number; longest: number }> = []) {
  let athleteId = '';
  const own = (days: number, longest: number, executed = true) => ({
    date: before(days), code: `RNWK·OWN-${days}`, workoutType: 'runwalk', sourceTemplateId: `own-${days}`, executed, score: null,
    longestRunSeconds: longest, runSeconds: longest * 2,
  });
  await page.route(/\/api\/coach\/week-autofill\/context/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const athlete = body.athletes.find((one: { athleteId: string }) => one.athleteId === seeded('chain').athleteId);
    athleteId = athlete.athleteId;
    athlete.targetKm = 20;
    athlete.season = null;
    athlete.restDays = [];
    athlete.restDaysThisWeek = null;
    athlete.unplannedRuns = [];
    athlete.blockedDates = [];
    athlete.history = {
      recentWeeksKm: [18, 20, 19], lastLongKm: 6, painDates: [], nextRace: null,
      recentQuality: [own(10, 900), own(8, 600), own(5, 1320), own(3, 900, false), own(1, 1080), ...extra.map((item) => own(item.days, item.longest))],
    };
    await route.fulfill({ response, json: body });
  });
  return () => athleteId;
}

async function openAthlete(page: Page, week: string, athleteId: () => string) {
  await page.goto(boardProposalUrl(week));
  await expect.poll(athleteId).not.toBe('');
  await page.goto(boardProposalUrl(week, athleteId()));
}

test('a run/walk athlete who ran 22 minutes without a walk is not sent back to 30 seconds of running', async ({ page }) => {
  const { week, before } = nextWeek();
  await openAthlete(page, week, await asChen(page, before));
  // The suggestions panel: one row per proposed run; the reason of each run rides on it (data-why).
  const rows = page.locator('[data-suggestion-card]:visible [data-testid="card-run"]');
  await expect(rows.first()).toBeVisible();
  await expect(rows.filter({ hasText: /15×\(30s/ })).toHaveCount(0);
  const runwalk = rows.filter({ hasText: /RNWK|LADR|30m/ }).first();
  await expect(runwalk).toBeVisible();
  await expect(runwalk).toHaveAttribute('data-why', /מדרגה אחת מעל 22 דק' ריצה ברצף/);
  await page.screenshot({ path: test.info().outputPath('runwalk-by-run.png'), fullPage: true });
});

test('two sessions of 30 minutes without a walk: the regular proposal, no run/walk session', async ({ page }) => {
  const { week, before } = nextWeek();
  await openAthlete(page, week, await asChen(page, before, [{ days: 2, longest: 1800 }, { days: 0, longest: 1900 }]));
  const rows = page.locator('[data-suggestion-card]:visible [data-testid="card-run"]');
  await expect(rows.first()).toBeVisible();
  await expect(rows.filter({ hasText: /RNWK/ })).toHaveCount(0);
});
