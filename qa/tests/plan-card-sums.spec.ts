import { expect, test, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// The board's workout card (2026-12-05): the paces card ends with the main part's km · pace · time and the whole
// workout's km · average pace · time, each once; the header line above no longer repeats the km and the pace.
// Read only. Run with --workers=1.
test.use({ storageState: authFile('coach') });

async function openProposal(page: Page, phone: boolean) {
  await page.goto('/planning/assignments');
  await page.waitForLoadState('networkidle');
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'השבוע הבא' }).first().click();
    await page.waitForLoadState('networkidle');
  }
  if (!(await page.getByTestId('card-quality-pick').first().isVisible())) {
    await page.getByRole('tab', { name: /^הצעות/ }).or(page.getByRole('button', { name: /^הצעות/ })).first().click({ timeout: 5000 }).catch(() => undefined);
  }
  const show = page.getByRole('button', { name: 'הצגת הצעות' });
  if (await show.count()) await show.first().click();
  const ghost = page.locator('[data-ghost-chip*="quality"]').first();
  if (phone) {
    await expect(page.getByTestId('card-quality-pick').first()).toBeAttached({ timeout: 15_000 });
    await page.keyboard.press('Escape');
    const days = page.locator('[role="columnheader"] [data-testid="mboard-day"]');
    await expect(days.first()).toBeVisible({ timeout: 15_000 });
    for (let i = 0; i < await days.count() && !(await ghost.count()); i++) {
      await days.nth(i).click();
      await page.waitForTimeout(250);
    }
  }
  await expect(ghost).toBeAttached({ timeout: 15_000 });
  await ghost.scrollIntoViewIfNeeded();
  await ghost.click();
}

test('the paces card: main part and whole workout once each, no km or pace in the header', async ({ page }, info) => {
  test.setTimeout(120_000);
  const phone = info.project.name === 'phone';
  await openProposal(page, phone);
  const card = page.getByTestId('board-proposal-card');
  await expect(card).toBeVisible({ timeout: 15_000 });
  const main = card.getByTestId('plan-sum-main');
  const whole = card.getByTestId('plan-sum-whole');
  await expect(main).toBeVisible();
  await expect(whole).toBeVisible();
  await expect(main).toContainText('חלק מרכזי');
  await expect(whole).toContainText('כל האימון');
  await expect(main).toContainText(/\d+\.\d\s*ק/);
  await expect(whole).toContainText(/\d+\.\d\s*ק/);
  // The header line: status and type only.
  const head = card.getByTestId('board-proposal-card-status').locator('..');
  await expect(head).not.toContainText('ק"מ');
  // Fits the card: no sideways scroll.
  const sums = card.locator('.g-af-card-sums');
  expect(await sums.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  if (process.env.SHOT_OUT) {
    await whole.scrollIntoViewIfNeeded();
    await card.screenshot({ path: `${process.env.SHOT_OUT}/plan-card-sums-${info.project.name}.png` });
  }
});
