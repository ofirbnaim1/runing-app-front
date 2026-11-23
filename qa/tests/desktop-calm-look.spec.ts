import { test, expect } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// The computer look (owner 2026-11-23): one frame level, a real side menu, tabs with a line. The phone keeps its own look.
test.use({ storageState: authFile('coach') });

test('computer: a full-height side menu with names, no page panel, tabs with a line; the phone keeps its dock', async ({ page }, info) => {
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}`);
  const tabs = page.locator('[data-glass="athlete-tabs"]');
  await expect(tabs).toBeVisible();
  const rail = page.locator('[data-glass="side-rail"]');

  if (info.project.name === 'phone') {
    // The phone has no side menu and its tabs stay a rounded box.
    await expect(rail).toBeHidden();
    expect(await tabs.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThan(100);
    return;
  }

  // The menu runs the full height of the window, square, with the club's name on top.
  const viewport = page.viewportSize()!;
  const box = (await rail.boundingBox())!;
  expect(Math.round(box.height)).toBe(viewport.height);
  expect(await rail.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('0px');
  const brand = page.getByTestId('rail-brand');
  await expect(brand).toBeVisible();
  expect(((await brand.textContent()) ?? '').trim().length).toBeGreaterThan(0);
  // Each screen by its name on one row: the icon and the label sit side by side.
  expect(await rail.locator('.g-nav-link').first().evaluate((el) => getComputedStyle(el).flexDirection)).toBe('row');

  // One frame level: the page panel paints nothing.
  expect(await page.locator('.g-shell-main').evaluate((el) => getComputedStyle(el, '::before').display)).toBe('none');

  // Page sections are tabs with a line under the chosen one, packed to the start: not a stretched pill.
  expect(await tabs.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('0px');
  const tabsBox = (await tabs.boundingBox())!;
  const optionBox = (await tabs.locator('.g-seg-option').first().boundingBox())!;
  expect(optionBox.width).toBeLessThan(tabsBox.width / 5);
  expect(await tabs.locator('.g-seg-option.is-on').evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe('2px');

  // A narrow computer keeps a slim icon column, so the board and the tables keep their width.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(brand).toBeHidden();
  expect(Math.round((await rail.boundingBox())!.width)).toBe(80);
  expect(await rail.locator('.g-nav-link').first().evaluate((el) => getComputedStyle(el).flexDirection)).toBe('column');
});
