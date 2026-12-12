import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// The automatic build of the suggestions the coach approved (2026-12-12): while a run is open it is a row in Today's
// "לטיפול" ("שינויים לאישור"); the row opens every built change with its live check of the coming week; he approves
// or rejects each one, and only then "לייצור" is offered. The build endpoints are answered here (no write anywhere).
// The app's service worker would fetch the run itself, past page.route: blocked here.
test.use({ storageState: authFile('coach'), serviceWorkers: 'block' });

const LONG = 'TMPO·3×(90s@10K+2m@HM) · 6 ק"מ ← TMPO·3×(2m@10K+2m@HM) · 6 ק"מ';

function reviewRun() {
  return {
    id: '20261212090000',
    state: 'review',
    requestedAt: '2026-12-12T09:00:00Z',
    updatedAt: '2026-12-12T09:40:00Z',
    message: null,
    suggestions: [
      { key: 'r/s1', title: 'רצפת עבודה עיקרית לפי מרחק היעד', detail: '' },
      { key: 'r/s2', title: 'למחוק את הטמפו עם קטעי 90s ולקבוע אורך קטע מינימלי', detail: '' },
      { key: 'r/s4', title: 'תחושה לספורטאי מתחיל או חוזר', detail: '' },
    ],
    changes: [
      {
        id: 'c1', title: 'למחוק את הטמפו עם קטעי 90s ולקבוע אורך קטע מינימלי',
        summary: 'בהצעת השבוע אין יותר פארטלק או over/under עם קטע מהיר קצר מ-2m. בספרייה ובבנאי הכל נשאר.',
        frontPr: 628, backPr: 270, tests: '2,558 בדיקות עברו, אחת ידועה נכשלת גם ב-main',
        changed: [{ name: 'חן זילבר', lines: [`16.12: ${LONG}`] }, { name: 'עידן בן שמעון', lines: [`16.12: ${LONG.replaceAll('6 ק"מ', '7 ק"מ')}`] }],
        unchangedCount: 8, watch: [], decision: null,
      },
      {
        id: 'c2', title: 'רצפת עבודה עיקרית לפי מרחק היעד',
        summary: 'אימון איכות לספורטאי שמתכונן לחצי מרתון או למרתון לא קטן מרצפה שנגזרת ממרחק היעד.',
        frontPr: 631, backPr: null, tests: '2,560 בדיקות עברו',
        changed: [{ name: 'אביב שוסטר', lines: ['15.12: TMPO·2×(3K@T+2m) · 12 ק"מ ← TMPO·12K@M·~16.5KM · 16.5 ק"מ', '18.12: EASY·10K · 10 ק"מ ← EASY·8K · 8 ק"מ'] }],
        unchangedCount: 9, watch: ['אביב שוסטר: נפח 74 ק"מ, מעל 130% מהשבוע החזק ב-3 השבועות האחרונים (55)'], decision: null,
      },
      { id: 'c3', title: 'תחושה לספורטאי מתחיל או חוזר', summary: '', notBuilt: 'מי נחשב "חוזר": אחרי כמה שבועות בלי ריצה?', tests: '', changed: [], unchangedCount: 0, watch: [], decision: null },
    ],
    liveCheckWeekStart: '2026-12-13',
    liveCheckAthletes: 10,
    releaseRequestedAt: null,
    releasedAt: null,
  };
}

test('a built run: every change is decided, then "לייצור" sends the release and the row reads "עולה לייצור"', async ({ page }, info) => {
  test.setTimeout(90_000);
  let run = reviewRun();
  let released = false;
  await page.route('**/api/coach/proposal-review/build/changes/*', async (route) => {
    const id = route.request().url().split('/').pop()!;
    const decision = (route.request().postDataJSON() as { decision: string }).decision || null;
    run = { ...run, changes: run.changes.map((item) => (item.id === id ? { ...item, decision } : item)) } as typeof run;
    await route.fulfill({ json: { run, open: true } });
  });
  await page.route('**/api/coach/proposal-review/build/release', async (route) => {
    released = true;
    run = { ...run, state: 'releasing', releaseRequestedAt: '2026-12-12T10:00:00Z' } as typeof run;
    await route.fulfill({ json: { run, open: true } });
  });
  await page.route('**/api/coach/proposal-review/build', (route) => route.fulfill({ json: { run, open: true } }));

  await page.goto('/planning');
  const row = page.locator('[data-section="proposal-build-run"]');
  await expect(row).toContainText('שינויים לאישור', { timeout: 30_000 });
  await expect(row).toContainText('שני שינויים להחלטה');
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath(`today-row-${info.project.name}.png`) });

  await row.click();
  const sheet = page.getByTestId('proposal-build-run');
  await expect(sheet).toContainText('בדיקה חיה: שבוע');
  await expect(sheet).toContainText('השתנה אצל שני ספורטאים · 8 בלי שינוי');
  await expect(sheet).toContainText('חשוב לבדוק');
  // A suggestion that was not built says why and has nothing to decide.
  const notBuilt = page.getByTestId('build-change-c3');
  await expect(notBuilt).toContainText('לא נבנה');
  await expect(notBuilt.getByRole('button')).toHaveCount(0);
  // Nothing in the sheet is wider than the screen (the longest before ← after line wraps).
  const overflow = await sheet.evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath(`sheet-${info.project.name}.png`) });

  const release = page.getByTestId('proposal-build-release');
  await expect(release).toBeDisabled();
  await page.getByTestId('build-change-c1').getByRole('button', { name: 'אישור' }).click();
  await expect(page.getByTestId('build-change-c1')).toHaveAttribute('data-decision', 'approved');
  await expect(release).toBeDisabled();
  await page.getByTestId('build-change-c2').getByRole('button', { name: 'דחייה' }).click();
  await expect(release).toBeEnabled();
  await expect(release).toHaveText(/לייצור/);
  await page.getByTestId('build-change-c2').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath(`decided-${info.project.name}.png`) });

  await release.click();
  expect(released).toBe(true);
  await expect(sheet).toContainText('עולה לייצור');
  await expect(release).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(row).toContainText('עולה לייצור');
});

test('a failed run says why and offers "ניסיון נוסף"; a closed run is not on Today', async ({ page }, info) => {
  test.setTimeout(90_000);
  let retried = false;
  const failed = { ...reviewRun(), state: 'failed', changes: [], message: 'העבודה במחשב נעצרה: claude -p exited with 1' };
  // The screen reads the run again once it is queued: the answer follows the retry.
  let current: Record<string, unknown> = failed;
  await page.route('**/api/coach/proposal-review/build/retry', async (route) => {
    retried = true;
    current = { ...failed, state: 'queued', message: null };
    await route.fulfill({ json: { run: current, open: true } });
  });
  await page.route('**/api/coach/proposal-review/build', (route) => route.fulfill({ json: { run: current, open: true } }));
  await page.goto('/planning');
  const row = page.locator('[data-section="proposal-build-run"]');
  await expect(row).toContainText('הבנייה נכשלה', { timeout: 30_000 });
  await row.click();
  await expect(page.getByTestId('proposal-build-message')).toContainText('העבודה במחשב נעצרה');
  await page.screenshot({ path: info.outputPath(`failed-${info.project.name}.png`) });
  await page.getByTestId('proposal-build-retry').click();
  expect(retried).toBe(true);
  await expect(page.getByTestId('proposal-build-run')).toContainText('ממתין למחשב שלך');

  await page.unroute('**/api/coach/proposal-review/build');
  await page.route('**/api/coach/proposal-review/build', (route) => route.fulfill({ json: { run: { ...reviewRun(), state: 'released' }, open: false } }));
  await page.goto('/planning');
  await page.waitForLoadState('networkidle');
  await expect(row).toHaveCount(0);
});
