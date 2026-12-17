import { expect, test, type Page, type Route } from '@playwright/test';
import { authFile } from './qa-env';
import { NEW_FILES, RECENT_FILES, batchAnswer, corsHeaders, daysAgo, exportZip, fitFile, zip, type SentBatch } from './garmin-export-fixture';

// 2026-12-12: the athlete side of the past-runs import. A Home card opens one screen with three steps: ask
// Garmin for the export file, choose the file when it arrives, and the upload. The owner opened it for his
// own account only, so the API's "available" flag decides who sees it; the API is answered here (no writes).
test.use({ storageState: authFile('noa') });

type Status = { available: boolean; connected: boolean; monthsBack: number; requestedAt?: string | null; importedAt?: string | null; importId?: string | null; runsAdded?: number | null; importedBy?: string | null };

async function answerOwnApi(page: Page, initial: Partial<Status> = {}) {
  const calls = { sent: [] as SentBatch[], requested: 0, completed: [] as string[] };
  let status: Status = { available: true, connected: true, monthsBack: 3, ...initial };
  await page.route(/\/api\/me\/history-import(\/.*)?$/, async (route: Route) => {
    const request = route.request();
    const headers = corsHeaders(request);
    const parts = new URL(request.url()).pathname.split('/');
    const last = parts.pop() ?? '';
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (request.method() === 'GET') return route.fulfill({ headers, json: status });
    if (last === 'requested') {
      calls.requested += 1;
      status = { ...status, requestedAt: '2026-12-12T09:00:00Z' };
      return route.fulfill({ headers, json: status });
    }
    if (last === 'complete') {
      const importId = parts.pop() ?? '';
      calls.completed.push(importId);
      status = { ...status, importedAt: '2026-12-12T09:05:00Z', importId, runsAdded: 2, importedBy: 'athlete' };
      return route.fulfill({ headers, json: status });
    }
    const body = request.postDataJSON() as SentBatch;
    calls.sent.push(body);
    return route.fulfill({ headers, json: batchAnswer(body) });
  });
  return calls;
}

/** Nothing on the page is wider than the screen, and no text is under 12px. */
async function expectTidy(page: Page) {
  const report = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="past-runs-screen"]')!;
    const small = [...root.querySelectorAll('*')]
      .filter((el) => el.children.length === 0 && (el.textContent ?? '').trim().length > 0)
      .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 12)
      .map((el) => (el.textContent ?? '').trim().slice(0, 30));
    return { overflow: document.documentElement.scrollWidth - window.innerWidth, small };
  });
  expect(report.overflow).toBeLessThanOrEqual(0);
  expect(report.small).toEqual([]);
}

test('the athlete asks for the file, chooses it, and the runs are added', async ({ page }, info) => {
  const calls = await answerOwnApi(page);

  // Home: the whole card is the button.
  await page.goto('/');
  const card = page.getByTestId('past-runs-home-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText('ייבוא היסטוריית ריצות');
  expect(await card.evaluate((el) => el.tagName)).toBe('BUTTON');
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({ path: info.outputPath(`card-${info.project.name}.png`) });
  await card.click();

  // Step 1: the request. The link goes to Garmin's own page, in a new tab.
  await expect(page).toHaveURL(/\/past-runs$/);
  const ask = page.getByTestId('past-runs-ask');
  await expect(ask).toContainText('כדי לייבא את הקובץ, יש לבצע את הפעולות הבאות:');
  const link = page.getByTestId('past-runs-open-garmin');
  await expect(link).toHaveAttribute('href', /^https:\/\/www\.garmin\.com\/.*exportdata/);
  await expect(link).toHaveAttribute('target', '_blank');
  await expectTidy(page);
  await page.screenshot({ path: info.outputPath(`ask-${info.project.name}.png`), fullPage: true });

  await page.getByTestId('past-runs-requested').click();
  expect(calls.requested).toBe(1);

  // Step 2: waiting for the email, then the file.
  const upload = page.getByTestId('past-runs-upload');
  await expect(upload).toContainText('בשלב הזה ממתינים לקובץ מ-Garmin');
  // 2026-12-15: the owner wrote the wording himself and removed the two fact rows and the Wi-Fi line.
  await expect(upload).not.toContainText('קובצי הריצה');
  await expect(upload).not.toContainText('Wi-Fi');
  await expectTidy(page);
  await page.screenshot({ path: info.outputPath(`upload-${info.project.name}.png`), fullPage: true });

  await page.getByTestId('past-runs-input').setInputFiles({ name: 'garmin-export.zip', mimeType: 'application/zip', buffer: exportZip() });

  // Step 3: checked first (nothing written), then only the new runs travel again, and the import is closed.
  const done = page.getByTestId('past-runs-done');
  await expect(done).toContainText('2 ריצות נוספו בהצלחה!');
  const checked = calls.sent.filter((call) => !call.apply);
  const applied = calls.sent.filter((call) => call.apply);
  expect(checked.flatMap((call) => call.files.map((file) => file.name)).sort()).toEqual(RECENT_FILES);
  expect(applied.flatMap((call) => call.files.map((file) => file.name)).sort()).toEqual(NEW_FILES);
  expect(calls.completed).toEqual([calls.sent[0].importId]);
  await expectTidy(page);
  await page.screenshot({ path: info.outputPath(`done-${info.project.name}.png`), fullPage: true });

  // Back Home the card is gone: the runs are in.
  await page.getByTestId('past-runs-finish').click();
  await expect(page).toHaveURL(/\/$/);
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('past-runs-home-card')).toHaveCount(0);
});

// Reported 2026-12-17: the "Your past runs" row on You stayed after the runs were imported, with nothing left to do.
test('the row on You is there until the runs are imported, then it goes like the Home card', async ({ page }) => {
  await answerOwnApi(page);
  await page.goto('/me');
  await expect(page.getByTestId('me-past-runs-row')).toBeVisible();

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await answerOwnApi(page, { importedAt: '2026-12-14T19:18:00Z', importId: 'hi-done', runsAdded: 39, importedBy: 'athlete' });
  await page.goto('/me');
  await expect(page.getByTestId('me-edit-goals')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('me-past-runs-row')).toHaveCount(0);
});

test('an athlete who already asked lands on the file step, and a wrong file is refused in words', async ({ page }) => {
  const calls = await answerOwnApi(page, { requestedAt: '2026-12-10T08:00:00Z' });

  await page.goto('/past-runs');
  await expect(page.getByTestId('past-runs-upload')).toBeVisible();
  await expect(page.getByTestId('past-runs-ask')).toHaveCount(0);

  await page.getByTestId('past-runs-input').setInputFiles({ name: 'photo.zip', mimeType: 'application/zip', buffer: Buffer.from('not a zip at all') });
  await expect(page.getByTestId('past-runs-error')).toContainText('זה לא הקובץ מ-Garmin');
  expect(calls.sent).toEqual([]);
  expect(calls.completed).toEqual([]);
});

// 2026-12-14: on his iPhone the owner could not find the file he had downloaded from Garmin's email (it is
// not kept in Files unless it is saved there), and he picked an export from 2021 instead. The file step now
// carries the three download steps on an iPhone, closed until tapped, and an old export is named as old.
test('on an iPhone the download steps open in place, and an old export is named as old', async ({ page }, info) => {
  const calls = await answerOwnApi(page, { requestedAt: '2026-12-10T08:00:00Z' });

  await page.goto('/past-runs');
  await expect(page.getByTestId('past-runs-upload')).toBeVisible();
  const toggle = page.getByTestId('past-runs-iphone-help-toggle');
  const steps = page.getByTestId('past-runs-iphone-steps');
  if (info.project.name === 'desktop') {
    // On a computer the download lands in the downloads folder: nothing to explain.
    await expect(toggle).toHaveCount(0);
  } else {
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(steps).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(steps.locator('li')).toHaveCount(3);
    await expectTidy(page);
    await page.screenshot({ path: info.outputPath(`iphone-help-${info.project.name}.png`), fullPage: true });
  }

  // Runs were found, all of them from another year.
  const old = zip([{ name: 'DI_CONNECT/DI-Connect-Uploaded-Files/UploadedFiles_0-_Part1.zip', data: zip([
    { name: 'runner@example.com_1.fit', data: fitFile(4, daysAgo(2000)) },
    { name: 'runner@example.com_2.fit', data: fitFile(4, daysAgo(2010)) },
  ]) }]);
  await page.getByTestId('past-runs-input').setInputFiles({ name: 'old-export.zip', mimeType: 'application/zip', buffer: old });
  await expect(page.getByTestId('past-runs-error')).toContainText('קובץ ישן');
  await expectTidy(page);
  await page.screenshot({ path: info.outputPath(`old-file-${info.project.name}.png`), fullPage: true });
  expect(calls.sent).toEqual([]);
  expect(calls.completed).toEqual([]);
});

test('where the athlete side is not open there is no card, no row, and the screen goes Home', async ({ page }) => {
  await answerOwnApi(page, { available: false });

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('past-runs-home-card')).toHaveCount(0);

  await page.goto('/me');
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('me-past-runs-row')).toHaveCount(0);

  await page.goto('/past-runs');
  await expect(page).toHaveURL(/\/$/);
});
