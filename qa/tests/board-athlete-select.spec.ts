import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-19, the coach: the board's top-bar picker lists every athlete too, under the groups; picking one narrows the board to them.
test.use({ storageState: authFile('coach') });

test('the board picker lists the athletes and narrows the board to the one picked', async ({ page }, info) => {
  await page.goto('/planning/assignments');
  const picker = page.getByTestId('board-group-select');
  await expect(picker).toBeVisible();
  await picker.click();

  const options = page.getByRole('option');
  await expect(options.first()).toBeVisible();
  await expect(page.getByText('ספורטאים', { exact: true }).last()).toBeVisible();
  await page.screenshot({ path: info.outputPath(`board-athlete-select-open-${info.project.name}.png`) });

  // The worst case: the longest name, which must fit the picker whole (shrunk, never "…").
  const labels = (await options.allTextContents()).map((label) => label.trim());
  const athleteName = labels.slice(1).reduce((longest, label) => (label.length > longest.length ? label : longest), '');
  await options.filter({ hasText: athleteName }).first().click();

  await expect(picker).toContainText(athleteName);
  const fits = await picker.evaluate((node) => {
    const label = node.firstElementChild as HTMLElement;
    return { overflow: label.scrollWidth - label.clientWidth, font: parseFloat(getComputedStyle(label).fontSize) };
  });
  expect(fits.overflow).toBeLessThanOrEqual(1);
  expect(fits.font).toBeGreaterThanOrEqual(12);
  if (info.project.name === 'desktop') {
    await expect(page.getByTestId('athlete-name-line')).toHaveCount(1);
    await expect(page.getByTestId('athlete-name-line')).toContainText(athleteName);
  }
  // The picker names the athlete: no second chip that clears the same filter.
  await expect(page.getByRole('button', { name: 'ניקוי סינון הספורטאי/ת'})).toHaveCount(0);
  await page.screenshot({ path: info.outputPath(`board-athlete-select-picked-${info.project.name}.png`) });

  await picker.click();
  await page.getByRole('option').first().click();
  await expect(picker).not.toContainText(athleteName);
});
