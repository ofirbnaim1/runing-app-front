import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// The schedule dialog is gone (2026-10-31): every "שיבוץ אימון" opens the one assign flow at בחירה, and its "חזרה"
// returns to the screen it was opened from. Only opens screens: nothing is saved. Run with --workers=1.
test.use({ storageState: authFile('coach') });
test.describe.configure({ mode: 'serial' });

const seeded = ['noa', 'itay'].map(athlete);

async function expectAtPick(page: Page) {
  await expect(page).toHaveURL(/\/planning\/assign\?/);
  await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  // The old dialog never opens beside it.
  await expect(page.getByRole('dialog', { name: 'שיבוץ אימון' })).toHaveCount(0);
}
async function backTo(page: Page, path: RegExp) {
  await page.getByTestId('assign-flow-back').filter({ visible: true }).click();
  await expect(page).toHaveURL(path, { timeout: 15_000 });
}

test('the athletes list: "שיבוץ אימון" opens the flow with the picked athletes, and "חזרה" returns to the list', async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');

  if (info.project.name === 'phone') {
    // A tile opens the peek; its "שיבוץ" is that athlete's.
    const [first] = seeded;
    await page.getByTestId('athletes-mobile').getByRole('button', { name: new RegExp(`^${first.name}`) }).first().click();
    await page.getByTestId('athlete-peek').getByRole('button', { name: 'שיבוץ', exact: true }).filter({ visible: true }).first().click();
    await expectAtPick(page);
    const url = new URL(page.url());
    expect(url.searchParams.get('athleteId')).toBe(first.athleteId);
    expect(url.searchParams.get('from')).toBe('athletes');
  } else {
    for (const item of seeded) await page.getByRole('checkbox', { name: `בחירת ${item.name}` }).check();
    const bar = page.getByTestId('roster-bulk-bar');
    await expect(bar).toBeVisible();
    await bar.getByRole('button', { name: 'שיבוץ אימון' }).click();
    await expectAtPick(page);
    const url = new URL(page.url());
    expect(url.searchParams.get('athletes')?.split(',').sort()).toEqual(seeded.map((item) => item.athleteId).sort());
    expect(url.searchParams.get('from')).toBe('athletes');
  }
  await backTo(page, /\/planning\/athletes(\?|$)/);
});

test('the workouts list: "שיבוץ אימון" opens the flow, and "חזרה" returns to the board', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/planning/assignments?view=list');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'שיבוץ אימון', exact: true }).filter({ visible: true }).first().click();
  await expectAtPick(page);
  expect(new URL(page.url()).searchParams.get('week')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await backTo(page, /\/planning\/assignments/);
});

// The QA coach's Library is empty; with a saved workout its card's "שיבוץ" opens the flow at עריכה.
test('the Library: a card\'s "שיבוץ" opens the flow at עריכה with that workout', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/planning/templates');
  await page.waitForLoadState('networkidle');
  const assign = page.getByRole('button', { name: 'שיבוץ', exact: true }).filter({ visible: true });
  test.skip(await assign.count() === 0, 'the QA coach has no saved Library workout');
  await assign.first().click();
  await expect(page).toHaveURL(/\/planning\/assign\?.*template=/);
  await expect(page.getByTestId('assign-flow-step-2')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
});

// 2026-10-31: on the phone, a workout picked low in the list opened עריכה scrolled to the middle of the editor.
// The desktop list scrolls inside its own pane, so only the phone starts scrolled; both must open עריכה at its top.
test('a workout picked low in the list opens עריכה at its top', async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.goto('/planning/assignments?view=list');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'שיבוץ אימון', exact: true }).filter({ visible: true }).first().click();
  await expectAtPick(page);
  const rows = page.getByTestId('lr-row').filter({ visible: true });
  await rows.first().waitFor({ timeout: 20_000 });
  const low = rows.nth(Math.max(0, (await rows.count()) - 1));
  await low.scrollIntoViewIfNeeded();
  const scrolled = () => page.evaluate(() => window.scrollY + (document.querySelector('.g-af-body')?.scrollTop ?? 0));
  if (info.project.name === 'phone') expect(await scrolled()).toBeGreaterThan(100);
  await low.click();
  await expect(page.getByTestId('assign-flow-step-2')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  await expect.poll(scrolled, { timeout: 5_000 }).toBeLessThan(40);
});
