import { expect, test, type Page, type Route } from '@playwright/test';
import { athlete, authFile } from './qa-env';
import { corsHeaders } from './garmin-export-fixture';

// 2026-12-15: the coach got "past runs imported", pressed it, and landed on the athlete page with no way to tell
// which runs the import added. Now the Today row opens the previous weeks on the imported runs only (count and days
// on top), each imported run is tagged, and "last import" in the ⋯ menu shows the days.
// The run list and the import status are answered here (no writes): three imported runs join the athlete's real runs.
test.use({ storageState: authFile('coach') });

const IMPORT_ID = 'hi-athlete-0001';
const IMPORTED = ['2026-10-14', '2026-09-20', '2026-09-14'].map((day, index) => ({
  activityId: `qa-imported-${index}`,
  workoutName: 'ריצה',
  sport: 'RUNNING',
  date: day,
  activityDate: day,
  localDate: day,
  totalTime: '45:00',
  totalTimeSeconds: 2700,
  totalDistanceKm: 8.2 + index,
  avgHr: 142,
  avgPace: '5:29',
  source: 'garmin',
  isPlanned: false,
  executionStatus: 'unplanned',
  historyImportId: IMPORT_ID,
}));

async function withImportedRuns(page: Page) {
  await page.route(/\/api\/workouts(\?.*)?$/, async (route: Route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = await response.json() as { items: unknown[] };
    await route.fulfill({ response, json: { ...body, items: [...body.items, ...IMPORTED] } });
  });
  await page.route(/\/api\/coach\/athletes\/[^/]+\/history-import$/, async (route: Route) => {
    const headers = corsHeaders(route.request());
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    return route.fulfill({ headers, json: { available: true, connected: true, monthsBack: 3, importedAt: '2026-12-14T19:18:00Z', importId: IMPORT_ID, runsAdded: 3, importedBy: 'athlete' } });
  });
}

const athletePage = () => `/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}`;

test('"past runs imported" opens the athlete page on the imported runs, tagged, with their count and days', async ({ page }, info) => {
  await withImportedRuns(page);
  await page.goto(`${athletePage()}&focus=imported`);

  const summary = page.getByTestId('imported-runs-summary');
  await expect(summary).toHaveText('3 ריצות יובאו · 14.9–14.10');
  await expect(page.getByRole('button', { name: 'מיובאות' })).toHaveAttribute('aria-pressed', 'true');
  await expect(summary).toBeInViewport();

  // Only the imported runs are listed, each with one tag: "imported", never also "unplanned".
  const rows = page.locator('[data-testid="history-row"]:visible');
  if (info.project.name === 'desktop') {
    for (const week of await page.getByTestId('history-week-row').all()) await week.click();
  } else {
    for (const more of await page.getByRole('button', { name: /אימונים נוספים/ }).all()) await more.click();
  }
  await expect(rows).toHaveCount(3);
  for (const row of await rows.all()) {
    await expect(row).toContainText('מיובא');
    await expect(row).not.toContainText('לא מתוכנן');
  }
  await page.screenshot({ path: info.outputPath(`imported-${info.project.name}.png`) });

  // "All" brings every run back; the imported chip stays offered.
  await page.getByTestId('history-filter-chips').getByRole('button', { name: 'הכול', exact: true }).click();
  await expect(summary).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'מיובאות' })).toHaveAttribute('aria-pressed', 'false');
});

test('without an import the athlete page offers no "imported" chip', async ({ page }) => {
  await page.goto(`${athletePage()}&focus=imported`);
  await expect(page.getByTestId('history-filter-chips')).toBeVisible();
  await expect(page.getByRole('button', { name: 'מיובאות' })).toHaveCount(0);
  await expect(page.getByTestId('imported-runs-summary')).toHaveCount(0);
});

test('"last import" in the ⋯ menu shows the days of the runs it added', async ({ page }, info) => {
  await withImportedRuns(page);
  await page.goto(athletePage());
  await page.locator('[data-testid="athlete-actions-trigger"]:visible').first().click();
  await page.getByTestId('athlete-history-import').click();
  const last = page.getByTestId('history-import-last');
  await expect(last).toContainText('3 ריצות נוספו');
  await expect(page.getByTestId('history-import-last-range')).toHaveText('14.9–14.10');
  await page.getByTestId('history-import-dialog').screenshot({ path: info.outputPath(`last-range-${info.project.name}.png`) });
});
