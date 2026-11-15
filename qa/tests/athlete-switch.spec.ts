import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-15: the athlete screen read who it shows once, when it opened. An in-app move to another athlete (a link,
// or Back between two athletes) changed the address only and the screen stayed on the first athlete.
test.use({ storageState: authFile('coach') });

test('moving to another athlete inside the app shows that athlete', async ({ page }) => {
  const first = athlete('noa');
  const second = athlete('itay');
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(first.athleteId)}&tab=board`);
  await expect(page.getByTestId('athlete-header')).toContainText(first.name);

  // The same move a link inside the app makes: a new address with no page load.
  await page.evaluate((url) => {
    window.history.pushState({}, '', url);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, `/planning/athlete-view?athleteId=${encodeURIComponent(second.athleteId)}&tab=board`);
  await expect(page.getByTestId('athlete-header')).toContainText(second.name);
  await expect(page.getByTestId('athlete-header')).not.toContainText(first.name);

  // And Back returns to the first one.
  await page.goBack();
  await expect(page.getByTestId('athlete-header')).toContainText(first.name);
});
