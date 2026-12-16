import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// Owner 2026-12-16 ("תמחק את העומס וכושר של ספורטאי בצד המאמן"): the coach athlete view's performance tab has no
// training load / fitness card, in the week and the months views, and never asks the fitness endpoint.
// Only opens screens: nothing is saved.
test.use({ storageState: authFile('coach') });

const noa = athlete('noa');

async function expectNoLoadFitness(page: Page) {
  await expect(page.getByTestId('athlete-load-fitness')).toHaveCount(0);
  await expect(page.getByTestId('trends-load-folded')).toHaveCount(0);
  await expect(page.getByText('עומס וכושר')).toHaveCount(0);
  await expect(page.getByText('עומס אימונים וכושר')).toHaveCount(0);
}

test('the coach performance tab has no load / fitness card and no fitness call', async ({ page }) => {
  const fitnessCalls: string[] = [];
  page.on('request', (request) => {
    if (/\/api\/coach\/athletes\/[^/]+\/fitness/.test(request.url())) fitnessCalls.push(request.url());
  });
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}&tab=performance`);
  const panel = page.getByRole('tabpanel', { name: 'ביצועים' });
  await expect(panel.getByRole('heading', { name: 'ריצות לפי שבוע' })).toBeVisible();
  await expectNoLoadFitness(page);
  const project = test.info().project.name;
  await page.screenshot({ path: `test-results/coach-no-load-fitness-week-${project}.png`, fullPage: true });

  await panel.getByRole('radio', { name: 'חודש', exact: true }).click();
  await expect(panel.getByRole('radio', { name: 'חודש', exact: true })).toBeChecked();
  await expect(panel.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await expectNoLoadFitness(page);
  await page.screenshot({ path: `test-results/coach-no-load-fitness-months-${project}.png`, fullPage: true });
  expect(fitnessCalls).toEqual([]);
});
