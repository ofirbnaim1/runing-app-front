import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-25, the coach: "beside the name on the board, a mark that shows who has no season plan; a click on the
// athlete's name opens the athlete page". The server's readiness answer is rewritten in the browser (first athlete
// no plan, second a draft, the rest approved) — nothing is saved.
test.use({ storageState: authFile('coach') });

test('board: no-season-plan tag beside the name, the name opens the athlete page and Back returns', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  await page.route(/\/api\/coach\/proposal-readiness(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.athletes.forEach((athlete: { seasonPlan: string }, index: number) => {
      athlete.seasonPlan = index === 0 ? 'none' : index === 1 ? 'draft' : 'approved';
    });
    await route.fulfill({ response, json: body });
  });
  await page.goto('/planning/assignments');

  const marks = page.getByTestId('athlete-season-mark');
  // Readiness reads every athlete's records: on the local QA server it can take a while.
  await expect(marks.first()).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('[data-testid="athlete-season-mark"][data-season="none"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="athlete-season-mark"][data-season="none"]')).toHaveText(phone ? 'אין עונה' : 'אין תכנית עונה');
  await expect(page.locator('[data-testid="athlete-season-mark"][data-season="draft"]')).toHaveText(phone ? 'עונה בטיוטה' : 'תכנית עונה בטיוטה');

  // The tag stays inside the name column.
  const cell = (phone ? page.locator('.g-mboard-name') : page.locator('tbody th[scope="row"]')).filter({ has: page.locator('[data-season="none"]') });
  await page.screenshot({ path: info.outputPath(`board-season-mark-${info.project.name}.png`) });
  await cell.screenshot({ path: info.outputPath(`board-season-mark-cell-${info.project.name}.png`) });
  const size = await cell.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(size.scroll).toBeLessThanOrEqual(size.client + 1);

  // The name opens the athlete page; Back returns to the board.
  const link = cell.getByTestId(phone ? 'mboard-name-link' : 'athlete-name-link');
  const name = (await link.innerText()).trim();
  await link.click();
  await expect(page).toHaveURL(/\/planning\/athlete-view\?athleteId=/);
  await expect(page.getByText(name, { exact: true }).filter({ visible: true }).first()).toBeVisible();
  // Back names the board and returns to it, not to the athletes list.
  const back = page.getByRole('button', { name: 'חזרה אל לוח' }).or(page.getByRole('link', { name: 'חזרה אל לוח' })).first();
  await expect(back).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(/\/planning\/assignments/);

  if (phone) {
    // Anywhere else in the cell still opens the athlete's week.
    // (the tag lies under the week button, so the tap goes to its spot on the screen)
    const box = (await page.locator('[data-testid="athlete-season-mark"][data-season="none"]').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByTestId('mboard-athlete-sheet')).toBeVisible();
  }
});
