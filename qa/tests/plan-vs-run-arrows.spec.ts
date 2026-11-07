import { expect, test } from '@playwright/test';
import { authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-11-07: on a run with a set, the arrows under the plan vs execution chart jumped from segment to segment, so a
// column inside the segment was out of reach. They now open the segment column by column, and come back the same way.
test.use({ storageState: authFile('noa') });

test('the panel arrows walk the columns of a segment and come back', async ({ page }) => {
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const title = page.getByTestId('execution-panel-title');
  await expect(title).toBeVisible();
  const whole = (await title.textContent()) ?? '';

  const next = page.getByRole('button', { name: 'העמודה הבאה' });
  const previous = page.getByRole('button', { name: 'העמודה הקודמת' });
  await next.click();
  await expect(title).not.toHaveText(whole);
  const firstColumn = (await title.textContent()) ?? '';
  await next.click();
  await expect(title).not.toHaveText(firstColumn);
  await previous.click();
  await expect(title).toHaveText(firstColumn);
  await previous.click();
  await expect(title).toHaveText(whole);

  await page.getByTestId('execution-stage').screenshot({ path: `test-results/plan-vs-run-arrows-${test.info().project.name}.png` });
});
