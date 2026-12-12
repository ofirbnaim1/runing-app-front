import { expect, test, type Route } from '@playwright/test';
import { athlete, authFile } from './qa-env';
import { NEW_FILES, RECENT_FILES, batchAnswer, corsHeaders, exportZip, type SentBatch } from './garmin-export-fixture';

// 2026-12-12: a new athlete's past runs cannot be pulled from Garmin, so the coach imports them from the
// file Garmin emails after a data export request. The browser opens the file and sends only the recent
// activity files; a preview comes first, then the import, and the import can be undone.
// The endpoint is answered here (no writes), so the test checks what the browser sends and shows.
test.use({ storageState: authFile('coach') });

type Status = { available: boolean; connected: boolean; monthsBack: number; importedAt?: string | null; importId?: string | null; runsAdded?: number | null; importedBy?: string | null };

/** Answers every history-import call of the coach side and records what was asked. */
async function answerCoachApi(page: import('@playwright/test').Page, initial: Partial<Status> = {}) {
  const calls = { sent: [] as SentBatch[], undone: [] as string[], completed: [] as string[] };
  let status: Status = { available: true, connected: true, monthsBack: 3, ...initial };
  await page.route(/\/api\/coach\/athletes\/[^/]+\/history-import(\/.*)?$/, async (route: Route) => {
    const request = route.request();
    const headers = corsHeaders(request);
    const last = new URL(request.url()).pathname.split('/').pop() ?? '';
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (request.method() === 'GET') return route.fulfill({ headers, json: status });
    if (request.method() === 'DELETE') {
      calls.undone.push(last);
      status = { available: true, connected: true, monthsBack: 3 };
      return route.fulfill({ headers, json: { importId: last, removed: 2 } });
    }
    if (last === 'complete') {
      const importId = new URL(request.url()).pathname.split('/').slice(-2)[0];
      calls.completed.push(importId);
      status = { ...status, importedAt: '2026-12-12T09:00:00Z', importId, runsAdded: 2, importedBy: 'coach' };
      return route.fulfill({ headers, json: status });
    }
    const body = request.postDataJSON() as SentBatch;
    calls.sent.push(body);
    return route.fulfill({ headers, json: batchAnswer(body) });
  });
  return calls;
}

async function openDialog(page: import('@playwright/test').Page) {
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}`);
  await page.locator('[data-testid="athlete-actions-trigger"]:visible').first().click();
  await page.getByTestId('athlete-history-import').click();
  const dialog = page.getByTestId('history-import-dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

test('the coach imports past runs from the Garmin export: preview, import, undo', async ({ page }, info) => {
  const { sent, undone, completed } = await answerCoachApi(page);

  const dialog = await openDialog(page);
  await expect(dialog.getByText('ייבוא ריצות עבר')).toBeVisible();
  await expect(page.getByTestId('history-import-last')).toHaveCount(0);
  await dialog.screenshot({ path: info.outputPath(`pick-${info.project.name}.png`) });

  await page.getByTestId('history-import-input').setInputFiles({ name: 'garmin-export.zip', mimeType: 'application/zip', buffer: exportZip() });

  // Preview: 4 recent activity files travelled; the old one and the health file never left the browser.
  const counts = page.getByTestId('history-import-counts');
  await expect(counts).toBeVisible();
  await expect(counts.locator('[data-glass="key-value"]', { hasText: 'קובצי פעילות שנמצאו' })).toContainText('5');
  await expect(counts.locator('[data-glass="key-value"]', { hasText: 'להוספה' })).toContainText('2');
  await expect(counts.locator('[data-glass="key-value"]', { hasText: 'כבר באפליקציה' })).toContainText('1');
  await expect(counts.locator('[data-glass="key-value"]', { hasText: 'ישנות מ-3 חודשים' })).toContainText('1');
  await expect(counts.locator('[data-glass="key-value"]', { hasText: 'לא ריצה' })).toContainText('1');
  await expect(page.getByTestId('history-import-other-athlete')).toHaveCount(0);
  expect(sent.every((call) => call.apply === false)).toBe(true);
  expect(sent.flatMap((call) => call.files.map((file) => file.name)).sort()).toEqual(RECENT_FILES);
  expect(sent[0].importId).toMatch(/^[a-z0-9-]{8,64}$/);
  expect(completed).toEqual([]);
  await dialog.screenshot({ path: info.outputPath(`preview-${info.project.name}.png`) });

  // Import: only the two new runs travel again, under the same import id, and the import is closed once.
  const before = sent.length;
  await page.getByTestId('history-import-apply').click();
  await expect(page.getByTestId('history-import-done')).toHaveText('2 ריצות נוספו');
  const applied = sent.slice(before);
  expect(applied.every((call) => call.apply === true && call.importId === sent[0].importId)).toBe(true);
  expect(applied.flatMap((call) => call.files.map((file) => file.name)).sort()).toEqual(NEW_FILES);
  expect(completed).toEqual([sent[0].importId]);
  await dialog.screenshot({ path: info.outputPath(`done-${info.project.name}.png`) });

  await page.getByTestId('history-import-undo').click();
  await expect(page.getByTestId('history-import-done')).toHaveText('הייבוא בוטל');
  expect(undone).toEqual([sent[0].importId]);
});

test('the last import, also one the athlete ran, can be undone from the dialog later', async ({ page }, info) => {
  const { undone } = await answerCoachApi(page, { importedAt: '2026-12-10T07:30:00Z', importId: 'hi-athlete-0001', runsAdded: 14, importedBy: 'athlete' });

  const dialog = await openDialog(page);
  const last = page.getByTestId('history-import-last');
  await expect(last).toContainText('ייבוא אחרון, של הספורטאי');
  await expect(last).toContainText('10/12/2026');
  await expect(last).toContainText('14 ריצות נוספו');
  await dialog.screenshot({ path: info.outputPath(`last-${info.project.name}.png`) });

  await page.getByTestId('history-import-undo-last').click();
  await expect(page.getByTestId('history-import-done')).toHaveText('הייבוא בוטל');
  expect(undone).toEqual(['hi-athlete-0001']);
});

test('a file that is not the Garmin export is refused with a clear line', async ({ page }) => {
  await answerCoachApi(page);
  await openDialog(page);
  await page.getByTestId('history-import-input').setInputFiles({ name: 'photo.zip', mimeType: 'application/zip', buffer: Buffer.from('not a zip at all') });
  await expect(page.getByTestId('history-import-dialog').getByRole('alert')).toContainText('זה לא הקובץ מ-Garmin');
});
