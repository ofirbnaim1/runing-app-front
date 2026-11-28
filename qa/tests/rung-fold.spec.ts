import { test, expect } from '@playwright/test';
import { authFile } from './qa-env';

// Owner 2026-11-28: in a "רצף" workout every rung folds on its own. Folded, the rung keeps its head (name,
// move, copy, remove) and reads in one line; a long sequence fits the screen.
test.use({ storageState: authFile('coach') });

test('builder: every rung of a sequence folds to one line and opens again', async ({ page }, info) => {
  await page.goto('/planning/templates');
  await page.getByTestId('library-new-workout').filter({ visible: true }).first().click();
  await expect(page.getByTestId('block-builder')).toBeVisible();
  await page.getByTestId('bb-add-ladder').filter({ visible: true }).first().click();

  const rungs = page.getByTestId('bb-rung').filter({ visible: true });
  await expect(rungs).toHaveCount(2);
  const first = rungs.first();
  const fold = first.getByTestId('bb-rung-fold');
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  const openHeight = (await first.boundingBox())!.height;

  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(first.getByTestId('bb-rung-sum')).toBeVisible();
  await expect(first.getByRole('radiogroup')).toHaveCount(0);
  const foldedHeight = (await first.boundingBox())!.height;
  expect(foldedHeight).toBeLessThan(openHeight / 2);
  // The head keeps its actions, and the second rung stays open.
  await expect(first.getByTestId('bb-duplicate-rung')).toBeVisible();
  await expect(rungs.nth(1).getByTestId('bb-rung-fold')).toHaveAttribute('aria-expanded', 'true');
  // Nothing spills sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await first.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('rung-folded.png') });

  // The folded rung moves down with its fold; a copy of it opens.
  await first.getByTestId('bb-rung-down').click();
  await expect(rungs.nth(1).getByTestId('bb-rung-fold')).toHaveAttribute('aria-expanded', 'false');
  await expect(rungs.first().getByTestId('bb-rung-fold')).toHaveAttribute('aria-expanded', 'true');
  await rungs.nth(1).getByTestId('bb-duplicate-rung').click();
  await expect(rungs).toHaveCount(3);
  await expect(rungs.nth(2).getByTestId('bb-rung-fold')).toHaveAttribute('aria-expanded', 'true');

  await rungs.nth(1).getByTestId('bb-rung-fold').click();
  await expect(rungs.nth(1).getByTestId('bb-rung-fold')).toHaveAttribute('aria-expanded', 'true');
  await expect(rungs.nth(1).getByRole('radiogroup').first()).toBeVisible();
});
