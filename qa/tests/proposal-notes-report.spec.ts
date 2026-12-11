import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// Claude's daily reading of the coach's debrief notes (2026-12-11): while a report waits it is a row in Today's
// "לטיפול"; the row opens the report; "סימון כטופל" closes it; the proposal review screen keeps it reachable.
// The report endpoint is answered here (no write anywhere). QA_NOTES_REPORT_FILE = a real report.json from
// tools/proposal-notes-daily, for screenshots of the longest case.
// The app's service worker would fetch the report itself, past page.route: blocked here.
test.use({ storageState: authFile('coach'), serviceWorkers: 'block' });

const fixture = {
  summary: 'רוב ההערות אומרות שאימוני האיכות קטנים מדי לבנייה לחצי מרתון ולמרתון. הטמפו TMPO·3×(90s@10K+2m@HM) נדחה פעמיים כי הוא לא טמפו לפי כללי המועדון.',
  notes: [
    { athleteId: 'a1', athleteName: 'אביב שוסטר', weekStart: '2026-12-06', itemKey: 'p:2026-12-07:TMPO', session: 'הוצע TMPO·2×(3K@T+2m), שובץ TMPO·7K@M+10s›16K@M-5s (~30.3 ק"מ)', text: 'רצה מרתון בעוד חודשיים, טמפו מפורק של פעמיים 3 ק"מ זה מעט מדי.', reading: 'למרתון צריך עבודה רציפה בקצב M בתוך מרחק גדול, לא טמפו מפורק בקצב T.' },
    { athleteId: 'a2', athleteName: 'עידן בן שמעון', weekStart: '2026-12-06', itemKey: 'p:2026-12-09:TMPO', session: 'הוצע TMPO·3×(90s@10K+2m@HM), שובץ INTV', text: 'טמפו של 90 שניות זה בדיחה ולא רלוונטי', reading: 'קטעים של 90s אינם טמפו. התבנית צריכה לצאת מסולם הטמפו.' },
  ],
  suggestions: [
    { title: 'להוציא את TMPO·3×(90s…) מסולם הטמפו', detail: 'נדחה אצל חן ועידן: לא רציף ולא קטעים מ-3 ק"מ / 10m.' },
    { title: 'טמפו בקצב המירוץ לחצי מרתון ולמרתון', detail: 'שיבצת פי 2–3 מהגודל שהוצע אצל יובל, מיכאל ואביב.' },
  ],
};

function report() {
  const file = process.env.QA_NOTES_REPORT_FILE;
  const body = file ? JSON.parse(readFileSync(file, 'utf8')) : fixture;
  const suggestions = body.suggestions.map((item: { title: string; detail: string }, index: number) => ({ id: `s${index + 1}`, decision: null, ...item }));
  return { clubId: 'qa', createdAt: '2026-12-11T04:03:00Z', notesUntil: '2026-12-11T03:00:00Z', noteCount: body.notes.length, handledAt: null, ...body, suggestions };
}

test('every suggestion is approved or rejected; the last decision closes the report on Today', async ({ page }, info) => {
  test.setTimeout(90_000);
  const state = report();
  const sent: string[] = [];
  await page.route('**/api/coach/proposal-review/notes-report/suggestions/*', async (route) => {
    const id = route.request().url().split('/').pop()!;
    const decision = (route.request().postDataJSON() as { decision: string }).decision || null;
    sent.push(`${id}:${decision ?? ''}`);
    state.suggestions = state.suggestions.map((item: { id: string }) => (item.id === id ? { ...item, decision } : item));
    const open = state.suggestions.some((item: { decision: string | null }) => !item.decision);
    await route.fulfill({ json: { report: { ...state, handledAt: open ? null : '2026-12-11T05:00:00Z' }, open } });
  });
  await page.route('**/api/coach/proposal-review/notes-report', (route) => route.fulfill({ json: { report: state, open: true } }));
  await page.goto('/planning');
  const row = page.locator('[data-section="proposal-notes-report"]');
  await expect(row).toContainText('להחלטה', { timeout: 30_000 });
  await row.click();

  const ids = state.suggestions.map((item: { id: string }) => item.id);
  const first = page.getByTestId(`notes-suggestion-${ids[0]}`);
  await first.getByRole('button', { name: 'אישור' }).click();
  await expect(first).toHaveAttribute('data-decision', 'approved');
  await expect(first.getByRole('button', { name: 'אישור' })).toHaveAttribute('aria-pressed', 'true');
  // The same button again undoes it.
  await first.getByRole('button', { name: 'אישור' }).click();
  await expect(first).toHaveAttribute('data-decision', 'none');
  await first.getByRole('button', { name: 'אישור' }).click();
  for (const id of ids.slice(1)) {
    await page.getByTestId(`notes-suggestion-${id}`).getByRole('button', { name: 'דחייה' }).click();
    await expect(page.getByTestId(`notes-suggestion-${id}`)).toHaveAttribute('data-decision', 'rejected');
  }
  await page.getByTestId('proposal-notes-report').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath(`decisions-${info.project.name}.png`) });
  expect(sent[0]).toBe(`${ids[0]}:approved`);
  expect(sent[1]).toBe(`${ids[0]}:`);

  // Every suggestion decided: the sheet stays until closed, then the row is gone.
  await expect(page.getByTestId('proposal-notes-report-handled')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('proposal-notes-report')).toHaveCount(0);
  await expect(row).toHaveCount(0);
});

async function answer(page: Page, open: boolean) {
  let handled = false;
  await page.route('**/api/coach/proposal-review/notes-report/handled', async (route) => {
    handled = true;
    await route.fulfill({ json: { report: { ...report(), handledAt: '2026-12-11T05:00:00Z' }, open: false } });
  });
  await page.route('**/api/coach/proposal-review/notes-report', (route) => route.fulfill({ json: { report: report(), open } }));
  return () => handled;
}

test('Today: the waiting report is a row in "לטיפול", opens in a sheet and closes with "סימון כטופל"', async ({ page }, info) => {
  test.setTimeout(90_000);
  const wasHandled = await answer(page, true);
  await page.goto('/planning');
  const row = page.locator('[data-section="proposal-notes-report"]');
  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect(row).toContainText('ניתוח ההערות שלך בתחקיר');
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath(`today-row-${info.project.name}.png`) });

  await row.click();
  const sheet = page.getByTestId('proposal-notes-report');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('מה עולה מההערות');
  await expect(sheet).toContainText('הצעות לשינוי במנוע');
  await expect(sheet).toContainText(report().notes[0].athleteName);
  // The coach's own words are shown as written.
  await expect(sheet).toContainText(report().notes[0].text);
  // Nothing in the sheet is wider than the screen.
  const overflow = await sheet.evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath(`report-sheet-${info.project.name}.png`) });

  await page.getByTestId('proposal-notes-report-handled').click();
  await expect(sheet).toHaveCount(0);
  await expect(row).toHaveCount(0);
  expect(wasHandled()).toBe(true);
});

test('Today: a handled report is not in "לטיפול"; the review screen still opens it', async ({ page }) => {
  test.setTimeout(90_000);
  await answer(page, false);
  await page.goto('/planning');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[data-section="proposal-notes-report"]')).toHaveCount(0);

  await page.goto('/planning/proposal-review');
  await page.getByTestId('proposal-notes-report-open').click();
  const sheet = page.getByTestId('proposal-notes-report');
  await expect(sheet).toContainText('מה עולה מההערות');
  await expect(page.getByTestId('proposal-notes-report-handled')).toHaveCount(0);
});
