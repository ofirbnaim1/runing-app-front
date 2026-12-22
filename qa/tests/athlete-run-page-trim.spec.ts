import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-12-22 (owner): the page of a completed workout drops the "תובנות" card and the map above the charts,
// for the athlete and the coach alike. The charts stay, under "נתוני הריצה". The route map moved into the
// run summary card: zoom in / out and the slow-fast legend only, coloured like Garmin Connect.
// The athlete's "הערה מהמאמן" card and the chat at the bottom both stay as they were.

const coachMessage = {
  id: 'qa-coach-note',
  authorRole: 'coach',
  authorName: 'Coach Ofir',
  text: 'ריצה טובה, שמור על הקצב בחזרות',
  createdAt: new Date().toISOString(),
  isMine: false,
};

async function withCoachMessage(page: Page) {
  await page.route(new RegExp(`/api/workout-threads/activity/${RUN_WITH_PLAN}(\\?|$)`), async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    body.comments = [...(body.comments ?? []), coachMessage];
    await route.fulfill({ response, json: body });
  });
}

async function expectChartsWithoutMapOrInsights(page: Page) {
  await expect(page.getByTestId('workout-review-layout')).toBeVisible();
  await expect(page.getByTestId('route-data')).toBeVisible();
  await expect(page.locator('#stream-chart-heading')).toHaveText('נתוני הריצה');
  await expect(page.locator('#workout-analysis .g-activity-map')).toHaveCount(0);
  await expect(page.getByTestId('workout-no-gps')).toHaveCount(0);
  await expect(page.getByTestId('review-insights')).toHaveCount(0);
  // The route map lives in the run summary card (owner 2026-12-22): zoom buttons and the legend, nothing more.
  const summary = page.getByTestId('run-summary-card');
  const map = summary.getByTestId('workout-route-map');
  await expect(map).toBeVisible();
  await expect(map.locator('.maplibregl-ctrl-zoom-in')).toBeVisible();
  await expect(map.locator('.maplibregl-ctrl-zoom-out')).toBeVisible();
  await expect(map.locator('.maplibregl-ctrl-compass, .maplibregl-ctrl-fullscreen, .g-map-relief')).toHaveCount(0);
  await expect(summary.getByTestId('route-map-legend')).toContainText('איטי');
  await expect(summary.getByTestId('route-map-legend')).toContainText('מהיר');
  await page.waitForTimeout(1500); // tiles
  await summary.screenshot({ path: `test-results/run-summary-map-${test.info().titlePath[1]}-${test.info().project.name}.png` });
}

test.describe('athlete', () => {
  test.use({ storageState: authFile('noa') });

  test('a completed workout: no map, no insights; the coach note card and the chat stay', async ({ page }) => {
    await withCoachMessage(page);
    await page.goto(`/workout/${RUN_WITH_PLAN}`);
    await expectChartsWithoutMapOrInsights(page);
    await expect(page.getByTestId('coach-note')).toContainText(coachMessage.text);
    await expect(page.locator('[data-comment-id="qa-coach-note"]')).toBeVisible();
    await page.screenshot({ path: `test-results/run-page-trim-athlete-${test.info().project.name}.png`, fullPage: true });
  });
});

test.describe('coach', () => {
  test.use({ storageState: authFile('coach') });

  test('the coach sees the same run without the map and the insights', async ({ page }) => {
    await page.goto(`/workout/${RUN_WITH_PLAN}?athleteEmail=${encodeURIComponent(athlete('noa').email)}`);
    await expectChartsWithoutMapOrInsights(page);
    await page.screenshot({ path: `test-results/run-page-trim-coach-${test.info().project.name}.png`, fullPage: true });
  });
});
