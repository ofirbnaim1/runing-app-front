import { writeFileSync } from 'node:fs';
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

// 2026-12-15 (owner, the same day): "when I pick a screen from the app there is no branding — everything shared from
// the app must offer one of the brandings". Then: the plain stack "does not look good enough" — the cards are framed
// on the night background of the other share images, under the title, with the picked branding.
test('cards from the screen carry the picked branding, and each one changes the image', async ({ page }, info) => {
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  await page.getByTestId('share-run-button').first().click();
  const sheet = page.getByTestId('share-composer');
  await expect(sheet).toBeVisible();
  await sheet.getByText('מהמסך', { exact: true }).click();
  const group = page.getByTestId('share-brand');
  await expect(group).toBeVisible();
  for (const label of BRANDS) await expect(group.getByText(label, { exact: true })).toBeVisible();
  await page.getByTestId('share-cards-create').click();
  const preview = page.getByTestId('share-cards-preview');
  await expect(preview).toBeVisible({ timeout: 30_000 });
  // The image as it goes out, as a data URL (also kept for the owner's sketch).
  const picture = () => preview.evaluate(async (el) => {
    const blob = await (await fetch((el as HTMLImageElement).src)).blob();
    return new Promise<string>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(blob); });
  });
  const seen = new Set<string>();
  for (const [index, label] of BRANDS.entries()) {
    await group.getByText(label, { exact: true }).click();
    await expect.poll(async () => { const url = await picture(); return url.length > 2000 && !seen.has(url); }).toBe(true);
    const url = await picture();
    seen.add(url);
    // One width for every image, a 4:5 post at the least.
    const size = await preview.evaluate((el) => [(el as HTMLImageElement).naturalWidth, (el as HTMLImageElement).naturalHeight]);
    expect(size[0]).toBe(1080);
    expect(size[1]).toBeGreaterThanOrEqual(1350);
    writeFileSync(`test-results/share-screen-image-${info.project.name}-${index + 1}.png`, Buffer.from(url.split(',')[1], 'base64'));
    await sheet.screenshot({ path: `test-results/share-brand-screen-${info.project.name}-${index + 1}.png` });
  }
  expect(seen.size).toBe(BRANDS.length);
  const overflow = await sheet.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

// 2026-12-15 (owner): the carousel's bar chart of paces "looks very strange", and more than eight segments were split
// over two cards. The carousel is the summary and one page with the main part and every rep; it carries the branding too.
test('the carousel is two images whatever the number of reps, and offers the brandings', async ({ page }, info) => {
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  await page.getByTestId('share-run-button').first().click();
  const sheet = page.getByTestId('share-composer');
  await expect(sheet).toBeVisible();
  await sheet.getByText('קרוסלה', { exact: true }).click();
  await expect(page.getByTestId('share-pages').getByRole('button')).toHaveCount(2);
  if (info.project.name === 'phone') await page.getByTestId('share-tab-style').click();
  const group = page.getByTestId('share-brand');
  await expect(group).toBeVisible();
  // The second image (the main part) redraws with each branding.
  await page.getByTestId('share-pages').getByRole('button').nth(1).click();
  const canvas = page.getByTestId('share-canvas');
  const picture = () => canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL('image/png').length);
  const seen = new Set<number>();
  for (const [index, label] of BRANDS.entries()) {
    await group.getByText(label, { exact: true }).click();
    await expect.poll(async () => { const size = await picture(); return size > 2000 && !seen.has(size); }).toBe(true);
    seen.add(await picture());
    await sheet.screenshot({ path: `test-results/share-brand-carousel-${info.project.name}-${index + 1}.png` });
  }
  expect(seen.size).toBe(BRANDS.length);
});
