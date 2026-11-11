import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-11 owner bug: in the athlete's paces card a rest row read "3m · עמידה" across the Pace and Time columns.
// The kind (עמידה / ריצה קלה / a pace) sits under "קצב", the length as m:ss under "זמן". Only opens screens.
test.use({ storageState: authFile('coach') });

test('the paces card: a rest row puts its kind under Pace and its time as m:ss under Time', async ({ page }, info) => {
  test.setTimeout(180_000);
  const noa = athlete('noa');
  const day = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  await page.goto(`/planning/assign?athleteId=${noa.athleteId}&date=${day}&from=board`);
  await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  const rows = page.getByTestId('lr-row').filter({ visible: true });
  await rows.first().waitFor({ timeout: 20_000 });
  const paces = page.getByTestId('assign-flow-edit-paces');
  const count = Math.min(await rows.count(), 15);
  let found = false;
  for (let index = 0; index < count && !found; index += 1) {
    await rows.nth(index).click();
    await expect(page.getByTestId('assign-flow-step-2')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
    await expect(paces).toBeVisible();
    found = (await paces.locator('tr.is-rest').count()) > 0;
    if (!found) {
      await page.getByTestId('assign-flow-back').filter({ visible: true }).click();
      await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
      await rows.first().waitFor({ timeout: 20_000 });
    }
  }
  test.skip(!found, 'no Library workout with a rest in the first rows');
  const rest = paces.locator('tr.is-rest').first();
  await expect(rest.locator('td')).toHaveCount(2);
  const [kind, time] = await rest.locator('td').allInnerTexts();
  expect(kind, 'the kind holds no length').not.toMatch(/\d+\s*(m|s|ק"מ)\b|·/);
  expect(time.replace(/[⁦-⁩‎‏]/g, ''), 'the length reads m:ss').toMatch(/^\d{1,2}:\d{2}$|^\d+(\.\d+)?\s*(m|km|ק"מ|מ')$/);
  await rest.scrollIntoViewIfNeeded();
  await paces.screenshot({ path: info.outputPath(`rest-row-${info.project.name}.png`) });
  await paces.screenshot({ path: `test-results/rest-row-${info.project.name}.png` });
});
