import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-12-15 (owner, after two rounds of branding sketches): "let people pick, all four go in". The shared run
// summary carries one of four club brandings, picked under Style; a thin outline seal under the numbers had no presence.
test.use({ storageState: authFile('noa') });

const BRANDS = ['מדבקה', 'סמל', 'מספר חזה', 'חותם ענק'];
const SCREEN_BRANDS = ['גיליון', 'לשונית', 'חתימה'];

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
  // Its own three brandings, not the summary's four (owner, later the same day: "they do not suit the cards").
  await expect(page.getByTestId('share-brand')).toHaveCount(0);
  const group = page.getByTestId('share-screen-brand');
  await expect(group).toBeVisible();
  for (const label of SCREEN_BRANDS) await expect(group.getByText(label, { exact: true })).toBeVisible();
  for (const label of BRANDS) await expect(group.getByText(label, { exact: true })).toHaveCount(0);
  // The workout score is one of the cards (owner: "shouldn't there be a card with the score?").
  await expect(sheet.getByText('ציון האימון', { exact: true })).toBeVisible();
  await page.getByTestId('share-cards-create').click();
  const preview = page.getByTestId('share-cards-preview');
  await expect(preview).toBeVisible({ timeout: 30_000 });
  // The image as it goes out, as a data URL (also kept for the owner's sketch).
  const picture = () => preview.evaluate(async (el) => {
    const blob = await (await fetch((el as HTMLImageElement).src)).blob();
    return new Promise<string>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(blob); });
  });
  const seen = new Set<string>();
  // The tab is the default: wait for it, then sheet, signature and back to the tab, each a new image.
  await expect.poll(async () => (await picture()).length > 2000).toBe(true);
  let previous = await picture();
  for (const [index, label] of ['גיליון', 'חתימה', 'לשונית'].entries()) {
    await group.getByText(label, { exact: true }).click();
    await expect.poll(async () => { const url = await picture(); return url.length > 2000 && url !== previous; }).toBe(true);
    const url = await picture();
    previous = url;
    seen.add(url);
    // One width for every image, a 4:5 post at the least.
    const size = await preview.evaluate((el) => [(el as HTMLImageElement).naturalWidth, (el as HTMLImageElement).naturalHeight]);
    expect(size[0]).toBe(1080);
    expect(size[1]).toBeGreaterThanOrEqual(1350);
    writeFileSync(`test-results/share-screen-image-${info.project.name}-${index + 1}.png`, Buffer.from(url.split(',')[1], 'base64'));
    await sheet.screenshot({ path: `test-results/share-brand-screen-${info.project.name}-${index + 1}.png` });
  }
  expect(seen.size).toBe(SCREEN_BRANDS.length);
  // The score card alone makes an image of its own, without the "N of M segments in range" line.
  let sentenceShownWhileTaken: boolean | null = null;
  await page.exposeFunction('rcSentenceSeen', (shown: boolean) => { sentenceShownWhileTaken = shown; });
  await page.evaluate(() => {
    const watch = new MutationObserver(() => {
      if (document.documentElement.dataset.capturing !== 'true') return;
      const line = document.querySelector('[data-testid="review-sentence"]');
      (window as unknown as { rcSentenceSeen: (v: boolean) => void }).rcSentenceSeen(!!line && getComputedStyle(line).display !== 'none');
      watch.disconnect();
    });
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-capturing'] });
  });
  await sheet.getByText('ציון האימון', { exact: true }).click();
  await sheet.getByText('מתוכנן מול בפועל', { exact: true }).click();
  await page.getByTestId('share-cards-create').click();
  await expect.poll(async () => { const url = await picture().catch(() => ''); return url.length > 2000 && url !== previous; }, { timeout: 30_000 }).toBe(true);
  writeFileSync(`test-results/share-screen-score-${info.project.name}.png`, Buffer.from((await picture()).split(',')[1], 'base64'));
  expect(sentenceShownWhileTaken).toBe(false);
  // On the page itself the line stays.
  await expect(page.getByTestId('review-sentence').first()).toBeAttached();
  const overflow = await sheet.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

// 2026-12-19 (owner, iPhone screenshot): "Planned vs actual" shared from the screen came out with every column flat
// on the floor. The columns rise in when the chart first scrolls into view; shared from the top of the page they had
// not risen yet. The capture tells the chart to stand at full height first.
test('planned vs actual shared from the top of the page shows its columns at full height', async ({ page }, info) => {
  // A short window keeps the chart below the fold, as on the owner's long run with more cards above it.
  const width = page.viewportSize()?.width ?? 390;
  await page.setViewportSize({ width, height: 360 });
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const stage = page.getByTestId('execution-stage').first();
  await expect(stage.locator('svg rect').first()).toBeAttached();
  const tallest = () => stage.evaluate((el) => Math.max(0, ...Array.from(el.querySelectorAll('svg rect')).map((rect) => Number(rect.getAttribute('height')) || 0)));
  await page.getByTestId('share-run-button').first().click();
  const sheet = page.getByTestId('share-composer');
  await expect(sheet).toBeVisible();
  await sheet.getByText('מהמסך', { exact: true }).click();
  const planned = sheet.getByText('מתוכנן מול בפועל', { exact: true });
  await expect(planned).toBeVisible();
  // The chart has not been seen yet: this is the state the owner shared from.
  expect(await tallest()).toBeLessThan(10);
  // Planned vs actual is the card picked by default.
  await page.getByTestId('share-cards-create').click();
  const preview = page.getByTestId('share-cards-preview');
  await expect(preview).toBeVisible({ timeout: 30_000 });
  expect(await tallest()).toBeGreaterThan(40);
  const url = await preview.evaluate(async (el) => {
    const blob = await (await fetch((el as HTMLImageElement).src)).blob();
    return new Promise<string>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(blob); });
  });
  writeFileSync(`test-results/share-screen-planned-${info.project.name}.png`, Buffer.from(url.split(',')[1], 'base64'));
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
