import { expect, test, type Route } from '@playwright/test';
import { athlete, authFile } from './qa-env';
import { corsHeaders } from './garmin-export-fixture';

// 2026-12-17: the Garmin API gives a new athlete no history, so the coach asks the athlete for the export file.
// The Today row "No past runs" opens the athlete page on the past-runs window; "Send request" posts the invite
// (the server sends the athlete one push and opens the Home card). The endpoint is answered here: no writes.
test.use({ storageState: authFile('coach') });

type Status = { available: boolean; connected: boolean; monthsBack: number; invitedAt?: string | null; importedAt?: string | null };

async function answerCoachApi(page: import('@playwright/test').Page) {
  const invites: string[] = [];
  let status: Status = { available: true, connected: true, monthsBack: 3 };
  await page.route(/\/api\/coach\/athletes\/[^/]+\/history-import(\/.*)?$/, async (route: Route) => {
    const request = route.request();
    const headers = corsHeaders(request);
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (request.method() === 'GET') return route.fulfill({ headers, json: status });
    if (request.method() === 'POST' && request.url().endsWith('/invite')) {
      invites.push(request.url());
      status = { ...status, invitedAt: '2026-12-17T09:00:00Z' };
      return route.fulfill({ headers, json: status });
    }
    return route.fulfill({ status: 404, headers });
  });
  return invites;
}

test('the "no past runs" row opens the window, and the coach sends the request to the athlete', async ({ page }, info) => {
  const invites = await answerCoachApi(page);

  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}&focus=history`);
  const dialog = page.getByTestId('history-import-dialog');
  await expect(dialog).toBeVisible();
  const block = page.getByTestId('history-import-invite');
  await expect(block).toContainText('בקשה מהספורטאי');
  await expect(block).toContainText('הספורטאי יקבל התראה וכרטיס במסך הבית עם הצעדים');
  await dialog.screenshot({ path: info.outputPath(`invite-before-${info.project.name}.png`) });

  await page.getByTestId('history-import-invite-send').click();
  await expect(page.getByTestId('history-import-invited')).toContainText('הבקשה נשלחה');
  await expect(page.getByTestId('history-import-invite-send')).toHaveText('שליחה שוב');
  expect(invites).toHaveLength(1);
  await dialog.screenshot({ path: info.outputPath(`invite-after-${info.project.name}.png`) });

  // The file import stays in the same window.
  await expect(page.getByTestId('history-import-choose')).toBeVisible();
});

test('without ?focus=history the athlete page opens without the window', async ({ page }) => {
  await answerCoachApi(page);
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}`);
  await expect(page.locator('[data-testid="athlete-actions-trigger"]:visible').first()).toBeVisible();
  await expect(page.getByTestId('history-import-dialog')).toHaveCount(0);
});
