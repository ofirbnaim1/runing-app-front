import { expect, test } from '@playwright/test';
import { authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-11-11: on the phone the short last warm-up km of the plan vs execution chart read its pace on its side
// ("6:06" turned 90°) and its label lost "ק"מ" (just "4"). Every number now stays upright and shrinks to fit.
test.use({ storageState: authFile('noa') });

test('the warm-up columns keep their numbers upright and their km labels whole', async ({ page }) => {
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const stage = page.getByTestId('execution-stage');
  await expect(stage).toBeVisible();
  // The seeded QA run has no warm-up (no chip): every column is still checked, a warm-up only when the run has one.
  const chip = page.getByTestId('execution-filter-warm');
  if ((await chip.count()) > 0 && (await chip.getAttribute('aria-pressed')) !== 'true') await chip.click();
  // The warm-up stands on the right (RTL): tap its columns.
  const box = (await stage.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.82, box.y + box.height * 0.62);
  await page.waitForTimeout(900);

  const rotated = await stage.locator('text.g-num').evaluateAll((nodes) => nodes.filter((node) => (node.getAttribute('transform') ?? '').includes('rotate')).length);
  expect(rotated).toBe(0);
  // Each column label is a group of lines ("ק"מ" over "4"): read the whole group, not one line of it.
  const labels = await stage.locator('[data-col-label]').evaluateAll((nodes) => nodes
    .filter((node) => Number(node.getAttribute('opacity') ?? '1') > 0.5 && (node.textContent ?? '').trim() !== '')
    .map((node) => Array.from(node.children).map((line) => (line.textContent ?? '').trim()).join(' ')));
  // A km column under the open warm-up reads "ק"מ N", never a bare digit.
  expect(labels.filter((text) => /^\d$/.test(text))).toEqual([]);

  await stage.screenshot({ path: `test-results/plan-vs-run-upright-${test.info().project.name}.png` });
});
