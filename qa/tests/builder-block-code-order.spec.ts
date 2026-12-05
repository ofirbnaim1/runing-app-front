import { test, expect, type Locator } from '@playwright/test';
import { authFile } from './qa-env';

// Owner 2026-12-05: the work block line of the builder read "2m ג'וג · @I 4 × 3m": the anchor and the reps were two
// bidi islands, so the Hebrew line put "@I" before "4 × 3m". It reads as one code now, "10×400@I" like the workout's name, left to right,
// in the block line and in the caption under the structure strip.
test.use({ storageState: authFile('coach') });

/** The drawn left edge of the first "10×" and of the "@I" of a line: reps must sit left of the anchor. */
async function drawnOrder(line: Locator) {
  return line.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let full = '';
    const nodes: { node: Text; from: number }[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      nodes.push({ node: node as Text, from: full.length });
      full += node.textContent ?? '';
    }
    const at = (index: number) => {
      const hit = [...nodes].reverse().find((one) => one.from <= index);
      if (!hit || index < 0) throw new Error(`no '${index}' in ${JSON.stringify(full)}`);
      const range = document.createRange();
      range.setStart(hit.node, index - hit.from);
      range.setEnd(hit.node, index - hit.from + 1);
      return range.getBoundingClientRect().left;
    };
    return { reps: at(full.indexOf('10×')), anchor: at(full.indexOf('@I')) };
  });
}

test('builder: the work block line and the strip caption read the code in order, reps before the anchor', async ({ page }, info) => {
  await page.goto('/planning/templates');
  await page.getByTestId('library-new-workout').filter({ visible: true }).first().click();
  const line = page.locator('.g-bb-row-sum, .g-pb-sum').filter({ visible: true }).filter({ hasText: '@I' }).first();
  await expect(line).toContainText('10×400@I');
  const row = await drawnOrder(line);
  expect(row.reps).toBeLessThan(row.anchor);

  const caption = page.getByTestId('structure-strip').filter({ visible: true }).first().locator('xpath=..').getByText(/10×400/).first();
  if (await caption.count()) {
    const strip = await drawnOrder(caption);
    expect(strip.reps).toBeLessThan(strip.anchor);
  }
  await line.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('builder-work-line.png') });
});
