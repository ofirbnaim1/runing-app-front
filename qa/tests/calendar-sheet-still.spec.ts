import { test, expect } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-13, an athlete's video: on the installed app (home screen, iPhone) she opened "לא אהיה זמין" on the
// Workouts screen and the calendar behind the sheet ran back by itself, month after month, to 2019.
// In the installed app (standalone) vaul does not pin the body (position fixed), so the screen did not see the
// page as held; meanwhile iOS took the held page's window to the top. The days list then read the first loaded
// day as the top day and selected it, a month was added above, and again. The robot makes Chromium look like
// that: standalone mode, and while a sheet is open every scroll lands back at the top.
// Read-only: the sheet is closed with "ביטול".

const HEBREW_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

test.use({ storageState: authFile('noa') });

test('the calendar stays on its month while the away sheet is open (installed iPhone app)', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the installed iPhone app only');
  await page.addInitScript(() => {
    const sheetOpen = () => document.querySelector('[data-vaul-drawer][data-state="open"]') !== null;
    const toTop = () => { if (sheetOpen() && window.scrollY !== 0) window.scrollTo(0, 0); };
    window.addEventListener('scroll', toTop);
    new MutationObserver(toTop).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] });
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const list = original(query);
      if (!query.includes('display-mode: standalone')) return list;
      return {
        matches: true,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      } as MediaQueryList;
    };
  });
  await page.goto('/workouts');
  const monthTitle = page.locator('[data-screen="training-calendar"]');
  await expect(page.getByTestId('away-days-button')).toBeVisible();
  await page.waitForTimeout(1_500);
  const shown = async () => {
    // The pinned month's title comes first on the page ("נובמבר 2026").
    const text = await monthTitle.innerText();
    return text.match(new RegExp(`(${HEBREW_MONTHS.join('|')}) 20\\d\\d`))?.[0] ?? '?';
  };
  const before = await shown();

  await page.getByTestId('away-days-button').click();
  await expect(page.getByTestId('away-days-sheet')).toBeVisible();
  // The runaway took about half a second per month; four seconds would have moved it many months.
  await page.waitForTimeout(4_000);
  const during = await shown();
  await page.screenshot({ path: 'results/calendar-sheet-open.png' });
  expect(during, `calendar moved behind the sheet: ${before} → ${during}`).toBe(before);

  await page.getByRole('dialog').getByRole('button', { name: 'ביטול' }).click();
  await expect(page.getByTestId('away-days-sheet')).toBeHidden();
  await page.waitForTimeout(1_500);
  const after = await shown();
  expect(after, `calendar moved after closing the sheet: ${before} → ${after}`).toBe(before);
});
