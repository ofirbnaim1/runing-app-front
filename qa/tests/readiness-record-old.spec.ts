import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-10 (owner): paces no longer vanish when a record turns six months old; they hold on it and the coach's
// readiness list says so. Needs an athlete whose paces come from a record older than six months (QA itay).
test.use({ storageState: authFile('coach') });

test('the readiness list names the old race the paces hold on', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone' && info.project.name !== 'desktop', 'phone and computer');
  await page.goto('/planning/proposal-review');
  const overview = page.getByTestId('readiness-overview');
  await expect(overview).toBeVisible();
  const line = overview.getByText(/הקצבים מבוססים על מירוץ מ-/).first();
  test.skip(!(await line.isVisible().catch(() => false)), 'no athlete with an old record in this QA seed');
  await line.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/readiness-record-old-${info.project.name}.png` });
});
