import { expect, test } from '@playwright/test';
import { authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-12-15 (owner, after two rounds of branding sketches): "let people pick, all four go in". The shared run
// summary carries one of four club brandings, picked under Style; a thin outline seal under the numbers had no presence.
test.use({ storageState: authFile('noa') });

const BRANDS = ['מדבקה', 'סמל', 'מספר חזה', 'חותם ענק'];

test('the share sheet offers four brandings and each one redraws the image', async ({ page }, info) => {
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  await page.getByTestId('share-run-button').first().click();
  const sheet = page.getByTestId('share-composer');
  await expect(sheet).toBeVisible();
  // Phone: the brandings are in the Style tab. Desktop: every group is open.
  if (info.project.name === 'phone') await page.getByTestId('share-tab-style').click();
  const group = page.getByTestId('share-brand');
  await expect(group).toBeVisible();
  for (const label of BRANDS) await expect(group.getByText(label, { exact: true })).toBeVisible();

  const canvas = page.getByTestId('share-canvas');
  const picture = () => canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL('image/png').length);
  const seen = new Set<number>();
  for (const [index, label] of BRANDS.entries()) {
    await group.getByText(label, { exact: true }).click();
    await expect.poll(async () => { const size = await picture(); return size > 2000 && !seen.has(size); }).toBe(true);
    seen.add(await picture());
    await sheet.screenshot({ path: `test-results/share-brand-${info.project.name}-${index + 1}.png` });
  }
  expect(seen.size).toBe(BRANDS.length);
  // The sheet never scrolls sideways with the extra row of chips.
  const overflow = await sheet.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // The pick is remembered for the next run shared from this browser.
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('rc-share-look-v1') || '{}').brand);
  expect(saved).toBe('giant');
});
