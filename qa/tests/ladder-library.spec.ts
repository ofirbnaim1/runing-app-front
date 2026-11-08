import { test, expect } from '@playwright/test';
import { authFile } from './qa-env';

// The beginners ladder in the Library (sketch P1sSCTmG…): the run/walk type has a "סולם מתחילים" group with the
// 20 ladder forms, on the phone and on the computer (one run per project).

const OUT = process.env.QA_SHOTS ?? 'test-results/ladder-library';

test.use({ storageState: authFile('coach') });

test('the run/walk type shows the beginners ladder group', async ({ page }, info) => {
  const name = info.project.name;
  await page.goto('/planning/templates');
  await page.getByText('ריצה-הליכה', { exact: true }).first().click();
  const group = page.getByText('סולם מתחילים', { exact: true }).first();
  await expect(group).toBeVisible();
  await group.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/${name}-group.png` });
  await group.click();
  await expect(page.getByText('שלב 4 · פירמידה 1-1.5-2-1.5-1m, פעמיים').first()).toBeVisible();
  await expect(page.getByText('שלב 12 ארוך · ריצה 30m, הליכה 1m, ריצה 6m').first()).toBeVisible();
  await page.screenshot({ path: `${OUT}/${name}-forms.png`, fullPage: true });
});
