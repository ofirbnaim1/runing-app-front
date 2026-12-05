import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-12-05: opening a workout row on the coach's athlete page showed the plan as boxes inside boxes
// (a black warm-up tile, "Fast" in English, "1 דקות"). The row now shows the workout page's own structure:
// the block strip and the step timeline.
test.use({ storageState: authFile('coach') });

test('an expanded workout row on the athlete page shows the strip and the step timeline', async ({ page }, info) => {
  const noa = athlete('noa');
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}&tab=board`);
  await expect(page.getByRole('button', { name: 'פתיחת השבוע' }).first().or(page.locator('button[aria-label="הצגת פרטי האימון"]:visible').first())).toBeVisible({ timeout: 20000 });
  // The desktop history folds each week: open them so the rows show.
  const weekOpeners = page.getByRole('button', { name: 'פתיחת השבוע' });
  for (let i = await weekOpeners.count(); i > 0; i -= 1) await weekOpeners.first().click();
  const expand = page.locator('button[aria-label="הצגת פרטי האימון"]:visible');
  await expect(expand.first()).toBeVisible({ timeout: 20000 });

  // Open rows until one has a quality structure (three chapters or more: warm-up, main, cool-down).
  const total = await expand.count();
  let opened = false;
  for (let i = 0; i < Math.min(total, 15) && !opened; i += 1) {
    await page.locator('button[aria-label="הצגת פרטי האימון"]:visible').first().click();
    await page.waitForTimeout(600);
    const last = page.getByTestId('inline-workout-details').last();
    opened = (await last.locator('.g-step-chapter').count()) >= 3;
  }
  expect(opened).toBe(true);

  const details = page.getByTestId('inline-workout-details').last();
  await expect(details.getByTestId('scheduled-step-list')).toBeVisible();
  await expect(details.getByText('Fast', { exact: true })).toHaveCount(0);
  await details.scrollIntoViewIfNeeded();
  // The picture is for the sketch: hide fixed chrome (bottom tab bar) that would sit over the row.
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      if (getComputedStyle(el).position === 'fixed') el.style.visibility = 'hidden';
    }
  });
  await details.screenshot({ path: info.outputPath(`row-structure-${info.project.name}.png`) });
});
