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

// 2026-12-17 (owner, phone): the ✕ of the window sat on the title and the first line of its text. Every dialog's
// header (shared ui/dialog) now keeps clear of it, on the phone sheet and on the computer.
test('the ✕ of a window never sits on its title or text', async ({ page }, info) => {
  await answerCoachApi(page);
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}&focus=history`);
  const dialog = page.getByTestId('history-import-dialog');
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(400); // the open animation
  const close = await dialog.locator('button.g-icon-btn.absolute').boundingBox();
  expect(close).not.toBeNull();
  for (const slot of ['dialog-title', 'dialog-description']) {
    const box = await dialog.locator(`[data-slot="${slot}"]`).first().evaluate((el) => {
      // The box of the text itself (its lines), not the block it sits in.
      const range = document.createRange();
      range.selectNodeContents(el);
      return [...range.getClientRects()].map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
    });
    for (const line of box) {
      const apart =
        line.x + line.width <= close!.x || close!.x + close!.width <= line.x ||
        line.y + line.height <= close!.y || close!.y + close!.height <= line.y;
      expect(apart, `${slot} line ${JSON.stringify(line)} under the ✕ ${JSON.stringify(close)}`).toBe(true);
    }
  }
  await dialog.screenshot({ path: info.outputPath(`close-clear-${info.project.name}.png`) });
});

// The coach's Today: the "no past runs" row sends the request in one tap (owner 2026-12-17: it opened the window and
// asked for a second tap there). The button turns into "הבקשה נשלחה" where the tap was; the page stays on Today.
test('the Today row "אין ריצות עבר" sends the request in one tap', async ({ page }, info) => {
  const invites = await answerCoachApi(page);
  const noaId = athlete('noa').athleteId;
  await page.route('**/api/coach/dashboard*', async (route) => {
    const response = await route.fetch();
    const body = await response.json() as { needsAttention: { athleteId: string; attentionItems: object[]; reasons?: string[] }[] };
    const row = body.needsAttention.find((item) => item.athleteId === noaId) ?? body.needsAttention[0];
    if (row) {
      row.athleteId = noaId;
      row.attentionItems = [{ reason: 'history_missing', handled: false }];
      row.reasons = ['history_missing'];
    }
    await route.fulfill({ response, json: body });
  });

  await page.goto('/');
  const action = page.locator('[data-today-action][aria-label*="בקשת ריצות עבר"]').first();
  await expect(action).toBeVisible();
  await expect(action).toHaveText('שליחת בקשה');
  await action.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath(`today-${info.project.name}.png`) });

  await action.click();
  const sent = page.locator('[data-today-history-sent]');
  await expect(sent).toHaveText('הבקשה נשלחה');
  await expect(sent).toBeInViewport();
  expect(invites).toHaveLength(1);
  expect(invites[0]).toContain(`/athletes/${noaId}/history-import/invite`);
  await expect(page.locator('[data-today-action][aria-label*="בקשת ריצות עבר"]')).toHaveCount(0);
  await expect(page).not.toHaveURL(/athlete-view/);
  await expect(page.getByTestId('history-import-dialog')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath(`today-sent-${info.project.name}.png`) });
});

// The coach's later rows of the same story: the file is late, then the athlete imported (both already exist).
for (const [reason, label] of [['history_file_pending', 'ממתין לקובץ הריצות'], ['history_imported', 'ריצות העבר יובאו']] as const) {
  test(`the Today row "${label}"`, async ({ page }, info) => {
    const noaId = athlete('noa').athleteId;
    await page.route('**/api/coach/dashboard*', async (route) => {
      const response = await route.fetch();
      const body = await response.json() as { needsAttention: { athleteId: string; attentionItems: object[]; reasons?: string[] }[] };
      const row = body.needsAttention.find((item) => item.athleteId === noaId) ?? body.needsAttention[0];
      if (row) {
        row.athleteId = noaId;
        row.attentionItems = [{ reason, handled: false, occurredAt: new Date().toISOString() }];
        row.reasons = [reason];
      }
      await route.fulfill({ response, json: body });
    });
    await page.goto('/');
    const text = page.getByText(label, { exact: true }).first();
    await expect(text).toBeVisible();
    await text.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: info.outputPath(`${reason}-${info.project.name}.png`) });
  });
}

test('without ?focus=history the athlete page opens without the window', async ({ page }) => {
  await answerCoachApi(page);
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}`);
  await expect(page.locator('[data-testid="athlete-actions-trigger"]:visible').first()).toBeVisible();
  await expect(page.getByTestId('history-import-dialog')).toHaveCount(0);
});
