import { test, expect, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-02: the one-time Home window that introduces the strength workouts to every athlete, and the waiver after it.
// After signing, the library opened at the bottom of the page (where the sign button was): it opens at its title now.
test.use({ storageState: authFile('noa'), launchOptions:{ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

const WAIVER = {
  version: 'qa-1', titleHe: 'לפני שמתחילים', introHe: ['פתיח'], leadHe: 'אני מצהיר/ה כי:',
  clausesHe: ['סעיף אחד', 'סעיף שני', 'סעיף שלישי', 'סעיף רביעי', 'סעיף חמישי'], signed: false,
};

async function freshWindowAndWaiver(page: Page) {
  // The saved login marks the window seen; here it is new, once (the second Home visit keeps the flag the press wrote).
  await page.addInitScript(() => {
    if (sessionStorage.getItem('qa-strength-news')) return;
    sessionStorage.setItem('qa-strength-news', '1');
    localStorage.removeItem('rc.strength.news.v1');
  });
  await page.route(/\/api\/me\/strength-waiver(\?|$)/, (route) => route.fulfill(route.request().method() === 'POST'
    ? { status: 201, json: { ...WAIVER, signed: true, signedAtUtc: new Date().toISOString() } }
    : { json: WAIVER }));
}

test('the strength window shows once on Home, leads to the waiver, and the library opens at its title after signing', async ({ page }, info) => {
  await freshWindowAndWaiver(page);
  await page.goto('/');
  await expect(page.getByTestId('home-layout')).toBeVisible();
  // 2026-12-03: open to every athlete, so the QA athlete gets the window. Since 2026-12-22 the strength
  // workouts live behind "עוד", so Home has no strength card any more.
  await expect(page.getByTestId('strength-home-card')).toHaveCount(0);
  const news = page.getByTestId('strength-news');
  await expect(news).toBeVisible();
  await expect(news).toContainText('אימוני כוח');
  await expect(news).toContainText('הוספתי לאפליקציה 9 אימוני כוח לרצים');
  await expect(news.locator('.st-3d[data-ready="true"]')).toBeAttached({ timeout: 30_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `results/strength-news-${info.project.name}.png` });
  // Only one window at a time: the drills window does not stack under it.
  await expect(page.getByTestId('dynamic-warmup-news')).toHaveCount(0);

  await news.getByRole('button', { name: 'לאימוני הכוח' }).click();
  await expect(page).toHaveURL(/\/strength$/);
  await expect(page.getByTestId('strength-waiver')).toBeVisible();
  await page.locator('#sw-full-name').fill('בדיקת QA');
  await page.locator('#sw-national-id').fill('000000018');
  const pad = page.locator('[data-testid="strength-waiver"] canvas');
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 15, { steps: 8 });
  await page.mouse.move(box.x + box.width - 20, box.y + box.height - 15, { steps: 8 });
  await page.mouse.up();
  await page.getByTestId('strength-waiver-sign').click();

  await expect(page.getByTestId('strength-library')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'אימוני כוח' }).first()).toBeInViewport();
  await page.screenshot({ path: `results/strength-after-sign-${info.project.name}.png` });

  await page.goto('/');
  await expect(page.getByTestId('home-layout')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('strength-news')).toHaveCount(0);
});
