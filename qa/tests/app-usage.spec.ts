import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// App usage (2026-12-14): the athlete app reports every screen it opens, and the coach's Today screen has a
// "שימוש באפליקציה" card: opens per screen, how many of the club's athletes opened it, and who they are.
// The usage endpoints are answered here (no write anywhere). The service worker would fetch past page.route: blocked.
test.use({ serviceWorkers: 'block' });

const athletes = (names: [string, number, string][]) =>
  names.map(([name, opens, lastOpenedOn]) => ({ athleteId: name, name, opens, lastOpenedOn }));

// The club: ten athletes who opened screens and two who opened none (one with the longest name).
const CLUB = ['Noa Levi', 'Itay Cohen', 'Maya Bar', 'Dan Peretz', 'Tal Mizrahi', 'Roni Golan', 'Yael Shalom', 'Omer Katz', 'Shira Dahan', 'Gil Avraham', 'Ella Ben David', 'Yonatan Shapira-Rosenberg'];
const absent = (opened: string[]) => CLUB.filter((name) => !opened.includes(name)).sort().map((name) => ({ athleteId: name, name }));

// The worst case: a long strength-workout name, and a screen every athlete opened.
const usage = (days: number) => ({
  days,
  fromDate: '2026-11-15',
  toDate: '2026-12-14',
  athleteCount: CLUB.length,
  notOpenedApp: absent(CLUB.slice(0, 10)),
  pages: rows(days).map((row) => ({ ...row, notOpened: absent(row.athletes.map((a) => a.name)) })),
});

const rows = (days: number) => ([
    { page: 'home', item: '', opens: days === 7 ? 61 : 284, athletes: athletes([['Noa Levi', 48, '2026-12-14'], ['Itay Cohen', 41, '2026-12-14'], ['Maya Bar', 33, '2026-12-13'], ['Dan Peretz', 30, '2026-12-14'], ['Tal Mizrahi', 29, '2026-12-12'], ['Roni Golan', 27, '2026-12-14'], ['Yael Shalom', 25, '2026-12-11'], ['Omer Katz', 22, '2026-12-14'], ['Shira Dahan', 18, '2026-12-10'], ['Gil Avraham', 11, '2026-12-09']]) },
    { page: 'planned-workout', item: '', opens: 96, athletes: athletes([['Noa Levi', 30, '2026-12-14'], ['Itay Cohen', 22, '2026-12-13'], ['Maya Bar', 14, '2026-12-13'], ['Dan Peretz', 12, '2026-12-12'], ['Tal Mizrahi', 9, '2026-12-12'], ['Roni Golan', 6, '2026-12-08'], ['Omer Katz', 3, '2026-12-01']]) },
    { page: 'strength', item: '', opens: 23, athletes: athletes([['Noa Levi', 12, '2026-12-13'], ['Dan Peretz', 7, '2026-12-10'], ['Maya Bar', 3, '2026-12-04'], ['Gil Avraham', 1, '2026-11-20']]) },
    { page: 'strength-workout', item: 's3', opens: 9, athletes: athletes([['Noa Levi', 6, '2026-12-13'], ['Dan Peretz', 3, '2026-12-10']]) },
    { page: 'strength-workout', item: 's7', opens: 2, athletes: athletes([['Noa Levi', 2, '2026-12-02']]) },
    { page: 'progress', item: '', opens: 1, athletes: athletes([['Itay Cohen', 1, '2026-11-28']]) },
]);

test.describe('coach', () => {
  test.use({ storageState: authFile('coach') });

  test('Today has the "שימוש באפליקציה" card; it opens every screen, the period and who opened it', async ({ page }, info) => {
    test.setTimeout(90_000);
    const asked: number[] = [];
    const reported: string[] = [];
    await page.route('**/api/coach/page-views**', (route) => {
      const days = Number(new URL(route.request().url()).searchParams.get('days'));
      asked.push(days);
      return route.fulfill({ json: usage(days) });
    });
    await page.route('**/api/me/page-views', (route) => { reported.push(route.request().postData() ?? ''); return route.fulfill({ status: 204 }); });

    await page.goto('/planning');
    const card = page.locator('[data-section="app-usage"]');
    await expect(card).toContainText('שימוש באפליקציה', { timeout: 30_000 });
    await expect(card).toContainText('30 הימים האחרונים');
    await expect(card).toContainText('284 פתיחות');
    await expect(card).toContainText('10 מתוך 12 ספורטאים');
    await expect(card).toContainText('כוח · כוח רגליים בסיסי');
    // Who did not open the app at all: the count on the card, the names in the panel.
    await expect(card.getByTestId('app-usage-absent-count')).toHaveText('לא פתחו את האפליקציה · 2');
    // The card shows the four most opened screens only.
    await expect(card).not.toContainText('התקדמות');
    await expect(page.getByTestId('brand-splash')).toHaveCount(0);
    await card.scrollIntoViewIfNeeded();
    const cardOverflow = await card.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(cardOverflow).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath(`card-${info.project.name}.png`) });

    await card.click();
    const sheet = page.getByTestId('app-usage-sheet');
    await expect(sheet.getByTestId('app-usage-row')).toHaveCount(6);
    await expect(sheet).toContainText('פתיחה אחת');
    await expect(sheet).toContainText('1 מתוך 12 ספורטאים');
    const absentApp = sheet.getByTestId('app-usage-absent-app');
    await expect(absentApp).toContainText('לא פתחו את האפליקציה · 2');
    await expect(absentApp).toContainText('Ella Ben David');
    await expect(absentApp).toContainText('Yonatan Shapira-Rosenberg');

    // A row opens the athletes who opened that screen.
    const strength = sheet.locator('[data-page="strength"]');
    await strength.getByRole('button').click();
    await expect(strength).toContainText('Noa Levi');
    await expect(strength).toContainText('12 פתיחות · פתיחה אחרונה');
    await expect(strength).toContainText('13.12');
    await expect(strength).toContainText('Gil Avraham');
    // ...and under them, who did not open it.
    const strengthAbsent = strength.getByTestId('app-usage-absent');
    await expect(strengthAbsent).toContainText('לא פתחו · 8');
    await expect(strengthAbsent).toContainText('Itay Cohen');
    await expect(strengthAbsent).not.toContainText('Noa Levi');
    const overflow = await sheet.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath(`sheet-${info.project.name}.png`) });

    await sheet.getByRole('button', { name: '7 ימים' }).click();
    await expect(sheet).toContainText('61 פתיחות');
    expect(asked).toContain(7);

    // A coach's own screens are never counted.
    expect(reported).toEqual([]);
  });

  test('before anything was counted the card says so', async ({ page }, info) => {
    await page.route('**/api/coach/page-views**', (route) => route.fulfill({ json: { ...usage(30), pages: [] } }));
    await page.goto('/planning');
    const card = page.locator('[data-section="app-usage"]');
    await expect(card).toContainText('אף מסך לא נפתח בתקופה הזו', { timeout: 30_000 });
    await expect(page.getByTestId('brand-splash')).toHaveCount(0);
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`empty-${info.project.name}.png`) });
  });
});

test.describe('athlete', () => {
  test.use({ storageState: authFile('noa') });

  test('every athlete screen that opens is reported once, a strength workout with its id', async ({ page }) => {
    test.setTimeout(90_000);
    const reported: { page: string; item?: string }[] = [];
    await page.route('**/api/me/page-views', (route) => {
      reported.push(route.request().postDataJSON());
      return route.fulfill({ status: 204 });
    });

    await page.goto('/');
    await expect.poll(() => reported.map((view) => view.page)).toEqual(['home']);

    await page.goto('/progress');
    await expect.poll(() => reported.map((view) => view.page)).toEqual(['home', 'progress']);

    await page.goto('/strength/s3');
    await expect.poll(() => reported.at(-1)).toEqual({ page: 'strength-workout', item: 's3' });
    expect(reported).toHaveLength(3);
  });
});
