import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// Back = one step (2026-11-01 owner bug): the athlete's peek was hard to close on the phone (only the handle), and
// every sheet or page opened from it (חיזוי, סטטוס, שיבוץ, the athlete page) came back to the bare list instead of
// the same peek. The athlete page's "שיבוץ אימון" closed onto the board. Only opens screens: nothing is saved.
test.use({ storageState: authFile('coach') });
test.describe.configure({ mode: 'serial' });

const noa = athlete('noa');

async function openPeek(page: Page) {
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  await page.getByTestId('athletes-mobile').getByRole('button', { name: new RegExp(`^${noa.name}`) }).first().click();
  await expect(page.getByTestId('athlete-peek')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`[?&]peek=${noa.athleteId}`));
}
const peek = (page: Page) => page.getByTestId('athlete-peek');
async function expectPeekBack(page: Page) {
  await expect(peek(page)).toBeVisible({ timeout: 15_000 });
  await expect(peek(page)).toContainText(noa.name);
}

test('phone: the peek closes with its ✕ and every sheet or page opened from it comes back to it', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the peek is the phone roster');
  test.setTimeout(150_000);
  await openPeek(page);

  // The ✕ beside the name closes it (not only the handle).
  await page.getByTestId('athlete-peek-close').click();
  await expect(peek(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/[?&]peek=/);

  // חיזוי and סטטוס take the peek's place and give it back.
  await page.getByTestId('athletes-mobile').getByRole('button', { name: new RegExp(`^${noa.name}`) }).first().click();
  for (const action of ['חיזוי', 'סטטוס']) {
    await peek(page).getByRole('button', { name: action, exact: true }).click();
    await expect(peek(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expectPeekBack(page);
  }

  // שיבוץ: the one flow, and its "חזרה" returns to the same peek.
  await peek(page).getByRole('button', { name: 'שיבוץ', exact: true }).click();
  await expect(page).toHaveURL(/\/planning\/assign\?/);
  await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  await page.getByTestId('assign-flow-back').filter({ visible: true }).click();
  await expect(page).toHaveURL(new RegExp(`/planning/athletes\\?.*peek=${noa.athleteId}`));
  await expectPeekBack(page);

  // The athlete page: its back returns to the peek.
  await peek(page).getByRole('link', { name: 'פתיחת הספורטאי/ת' }).click();
  await expect(page).toHaveURL(/\/planning\/athlete-view\?/);
  await page.goBack();
  await expectPeekBack(page);
});

test('the athlete page: "שיבוץ אימון" opens the flow, and "חזרה" returns to the same athlete page', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'שיבוץ אימון' }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/planning\/assign\?/);
  expect(new URL(page.url()).searchParams.get('back')).toContain('/planning/athlete-view');
  await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  await page.getByTestId('assign-flow-back').filter({ visible: true }).click();
  await expect(page).toHaveURL(new RegExp(`/planning/athlete-view\\?athleteId=${noa.athleteId}`), { timeout: 15_000 });
});
