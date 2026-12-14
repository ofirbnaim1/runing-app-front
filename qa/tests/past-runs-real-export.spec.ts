import { expect, test, type Route } from '@playwright/test';
import { authFile } from './qa-env';
import { NEW_FILES, batchAnswer, corsHeaders, realisticExportZip, type SentBatch } from './garmin-export-fixture';

// 2026-12-14: the owner picked his real Garmin export on his iPhone and the screen answered "no runs were
// found". The export held 34,173 deflated .fit files; the reader opened a DecompressionStream per file,
// which the iPhone's engine does at about 30 ms each (93 s for 3,000 files here, and the page died on the
// real file). The reader inflates the members itself now. This runs on the iPhone's engine too (project
// "webkit"): 3,000 deflated health files around two runs must be read in seconds.
test.use({ storageState: authFile('noa') });

test('an export shaped like a real one (deflated, thousands of health files) is read in seconds', async ({ page }) => {
  const sent: SentBatch[] = [];
  await page.route(/\/api\/me\/history-import(\/.*)?$/, async (route: Route) => {
    const request = route.request();
    const headers = corsHeaders(request);
    const status = { available: true, connected: true, monthsBack: 3, requestedAt: '2026-12-10T08:00:00Z' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (request.method() === 'GET') return route.fulfill({ headers, json: status });
    if (request.url().endsWith('/complete')) {
      return route.fulfill({ headers, json: { ...status, importedAt: '2026-12-14T09:05:00Z', importId: 'x', runsAdded: 2, importedBy: 'athlete' } });
    }
    const body = request.postDataJSON() as SentBatch;
    sent.push(body);
    return route.fulfill({ headers, json: batchAnswer(body) });
  });

  await page.goto('/past-runs');
  await expect(page.getByTestId('past-runs-upload')).toBeVisible();
  const file = realisticExportZip(3000);
  const started = Date.now();
  await page.getByTestId('past-runs-input').setInputFiles({ name: 'garmin-export.zip', mimeType: 'application/zip', buffer: file });

  await expect(page.getByTestId('past-runs-done')).toContainText('2 ריצות נוספו', { timeout: 20_000 });
  expect(Date.now() - started).toBeLessThan(20_000);
  // Only the runs left the device, never a health file; only the new ones were written.
  const names = new Set(sent.flatMap((call) => call.files.map((item) => item.name)));
  expect([...names].sort()).toEqual([...NEW_FILES, 'runner@example.com_103_known.fit']);
  expect(sent.filter((call) => call.apply).flatMap((call) => call.files.map((item) => item.name)).sort()).toEqual(NEW_FILES);
});
