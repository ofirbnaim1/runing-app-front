import { expect, test } from '@playwright/test';
import { authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-12-02: on the iPhone the labels under the plan vs execution chart read "מקט5" over "ע" (and "ק"4" over "מ").
// Both lines sat in one <text> as two <tspan>s; Safari runs bidi over the whole <text> and then hands the glyphs to the
// lines in visual order, so letters land on the wrong line. Chromium draws it right, which is how it slipped through.
// Rule: a chart text holds one line. A label of two lines is a group of two <text>s, each line whole and stacked.
test.use({ storageState: authFile('noa') });

test('every label under a column is one <text> per line, each line whole and under the one before', async ({ page }) => {
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const stage = page.getByTestId('execution-stage');
  await expect(stage).toBeVisible();
  await stage.scrollIntoViewIfNeeded();
  const box = (await stage.boundingBox())!;
  let twoLine = 0;
  // Open the segments one after another (RTL: warm-up on the right) and read the labels each time.
  for (const at of [0.82, 0.6, 0.45, 0.12]) {
    await page.mouse.click(box.x + box.width * at, box.y + box.height * 0.62);
    await page.waitForTimeout(700);
    // No chart text may split itself into lines.
    expect(await stage.locator('svg text tspan').count()).toBe(0);
    const groups = await stage.locator('[data-col-label][opacity="1"]').evaluateAll((nodes) => nodes.map((node) =>
      Array.from(node.children).map((line) => {
        const size = Number(getComputedStyle(line).fontSize.replace('px', ''));
        return { tag: line.tagName, text: line.textContent ?? '', y: Number(line.getAttribute('y')), size };
      })));
    expect(groups.length).toBeGreaterThan(0);
    for (const lines of groups) {
      for (const line of lines) expect(line.tag).toBe('text');
      for (let i = 1; i < lines.length; i += 1) expect(lines[i].y - lines[i - 1].y).toBeGreaterThanOrEqual(lines[i].size);
      if (lines.length > 1) twoLine += 1;
    }
  }
  // The seeded run's km columns are wide enough on the desktop for "ק"מ" over the number.
  if (test.info().project.name !== 'phone') expect(twoLine).toBeGreaterThan(0);
  await stage.screenshot({ path: `test-results/column-label-lines-${test.info().project.name}.png` });
});
