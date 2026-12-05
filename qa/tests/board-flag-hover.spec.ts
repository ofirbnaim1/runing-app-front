import { expect, test } from '@playwright/test';
import { authFile, boardProposalUrl } from './qa-env';

// 2026-12-05: on the coach board, hovering over the "To review" tag beside an athlete's name showed nothing: the warnings
// opened only on a click. On a computer, hover shows them in the app's bubble; a click still opens the list (a phone
// has no hover). The week is made unbalanced in the server's answer (a 300 km target): nothing is saved.
test.use({ storageState: authFile('coach') });

test('hover over the week tag beside the name shows its warnings in the app bubble', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'hover exists only on a computer');
  await page.route(/\/api\/coach\/week-autofill\/context/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const athlete of body.athletes) athlete.targetKm = 300;
    await route.fulfill({ response, json: body });
  });
  await page.goto(boardProposalUrl());

  const tag = page.getByTestId('autofill-warnings').first();
  await expect(tag).toBeVisible();
  await tag.hover();
  const bubble = page.getByTestId('app-tooltip');
  await expect(bubble).toBeVisible();
  await expect(bubble).toContainText('אזהרות לשבוע');
  const hovered = await bubble.locator('li').allInnerTexts();
  expect(hovered.length).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath('board-flag-hover.png') });

  // A click still opens the same list, and the hover bubble steps aside.
  await tag.click();
  const list = page.getByTestId('autofill-warnings-list');
  await expect(list).toBeVisible();
  await expect(bubble).toHaveCount(0);
  expect(await list.locator('li').allInnerTexts()).toEqual(hovered);
});
