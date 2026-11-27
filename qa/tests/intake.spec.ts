import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-22: the intake questionnaire ("היכרות"). The athlete fills the six screens from the Home card route,
// sends it, and the coach sees the answers on the athlete's "היכרות" tab and can ask for an update.
// INTAKE_SHOTS=<dir> also saves a picture of every screen (for the report).

const SHOTS = process.env.INTAKE_SHOTS;
const shot = async (page: Page, name: string, project: string) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  // The page grows to its height so the sticky title bar never lands mid-picture.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: viewport.width, height: Math.min(Math.max(height, viewport.height), 4000) });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, `${project}-${name}.png`) });
  await page.setViewportSize(viewport);
};

// Number ranges ("7–8") sit inside direction isolates so they read left to right; the name match skips them.
const optionName = (option: string) => new RegExp(`^[\\u2066\\u2069]*${option.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\u2066\\u2069]*$`);
const radio = (page: Page, group: string, option: string) =>
  page.getByRole('radiogroup', { name: group }).getByRole('radio', { name: optionName(option) }).click();
const chip = (page: Page, group: string, option: string) =>
  page.getByRole('group', { name: group }).getByRole('button', { name: option, exact: true }).click();
const next = (page: Page) => page.getByTestId('intake-next').click();

test.describe.configure({ mode: 'serial' });

// On a phone the time field is read-only and opens a keypad: tap the digits like a person would.
async function typeDuration(page: Page, label: string, digits: string, text: string) {
  const field = page.getByRole('textbox', { name: label, exact: true });
  if (await field.getAttribute('readonly') === null) { await field.fill(text); return; }
  await field.click();
  const pad = page.getByRole('dialog', { name: label });
  for (const d of digits) await pad.getByRole('button', { name: d, exact: true }).click();
  await pad.getByRole('button', { name: 'אישור' }).click();
}

test.describe('athlete', () => {
  test.use({ storageState: authFile('maya') });

  test('fills the six screens and sends them to the coach', async ({ page }, info) => {
    const project = info.project.name;
    // The coach asked for an update, so the Home card is on when the app loads (2026-11-23).
    await page.route('**/api/auth/me**', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      const body = await response.json();
      return route.fulfill({ response, json: { ...body, intake: { ...(body.intake ?? {}), needed: true, requested: true } } });
    });
    // Every run starts on the intro with nothing filled: an earlier run's draft would resume mid-way.
    await page.route('**/api/me/intake', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      return route.fulfill({ response, json: { ...(await response.json()), status: 'draft', step: 0, answers: {} } });
    });
    // From the Home card, like the athlete does.
    await page.goto('/');
    await page.getByTestId('intake-home-card').getByRole('button').click();
    await expect(page.getByTestId('intake-intro')).toBeVisible();
    await expect(page.getByTestId('intake-intro')).toContainText('נעים להכיר');
    // One coach in the club: the copy speaks as "me", and no quote box (2026-11-22 QA round 3).
    await expect(page.getByTestId('intake-intro')).toContainText('אני רוצה להכיר אותך');
    await expect(page.getByTestId('intake-intro')).not.toContainText('המאמן');
    await expect(page.getByTestId('intake-welcome')).toHaveCount(0);
    await shot(page, '0-intro', project);
    await next(page);

    // 1. About you
    await expect(page.getByTestId('intake-screen-1')).toBeVisible();
    await expect(page.getByTestId('intake-progress')).toHaveText(/1.*6/);
    await expect(page.getByTestId('intake-screen-1')).toContainText('כמה פרטים בסיסיים');
    // The date of birth may come from the profile: empty it to see "המשך" stop on the first missing answer (council v6).
    const birthYear = page.getByTestId('intake-birth-date').locator('input');
    await birthYear.fill('');
    await next(page);
    const birthSex = page.getByTestId('intake-birth-sex');
    await expect(birthSex).toHaveAttribute('data-invalid', 'true');
    await expect(birthSex.locator('[role="alert"]')).toHaveText('יש למלא תאריך לידה מלא, לדוגמה 10.07.1990.');
    await expect(birthSex).toBeInViewport();
    // The year alone is not enough: the birthday push needs the day and the month (2026-11-27).
    await birthYear.fill('1991');
    await next(page);
    await expect(birthSex.locator('[role="alert"]')).toHaveText('יש למלא תאריך לידה מלא, לדוגמה 10.07.1990.');
    // The date opens the keypad with digits and a dot, with "הבא" on it.
    await expect(birthYear).toHaveAttribute('inputmode', 'decimal');
    await expect(birthYear).toHaveAttribute('enterkeyhint', 'next');
    await expect(page.getByTestId('intake-body-size').locator('input').first()).toHaveAttribute('inputmode', 'numeric');
    // Height and weight side by side on the computer, one under the other on the phone.
    const sizeColumns = await page.getByTestId('intake-body-size').locator('.g-glist').evaluate((list) => getComputedStyle(list).gridTemplateColumns.split(' ').length);
    expect(sizeColumns).toBe(project === 'desktop' ? 2 : 1);
    // The bar with "חזרה" and "המשך" stays at the bottom while the page scrolls, 52px buttons.
    const footer = page.getByTestId('intake-footer');
    expect(await footer.evaluate((bar) => getComputedStyle(bar).position)).toBe('sticky');
    expect(Math.round((await page.getByTestId('intake-next').boundingBox())!.height)).toBeGreaterThanOrEqual(52);
    await page.getByLabel('עיר מגורים').fill('חיפה');
    await page.getByLabel('עיסוק').fill('מורה');
    await birthYear.fill('1.1.2020');
    await next(page);
    await expect(birthSex.locator('[role="alert"]')).toHaveText('תאריך הלידה לא תקין.');
    await birthYear.fill('10.7.1991');
    await radio(page, 'מין', 'נקבה');
    // Questions in the singular, without a verb (council v6).
    await radio(page, 'כמה שעות שינה בלילה, בממוצע?', '7–8');
    await shot(page, '1-about', project);
    // Enter in a field goes on, like "המשך".
    await birthYear.press('Enter');

    // 2. Time for training
    await expect(page.getByTestId('intake-screen-2')).toBeVisible();
    await expect(page.getByTestId('intake-screen-2')).not.toContainText('יום מנוחה');
    await radio(page, 'כמה שעות בשבוע יש לך לספורט?', '5–7');
    await radio(page, 'האם יש לך גישה לחדר כושר?', 'לא');
    await next(page);
    await expect(page.getByTestId('intake-run-days').locator('[role="alert"]')).toHaveText('יש לבחור לפחות יום אחד.');
    await expect(page.getByTestId('intake-long-run-day')).toHaveCount(0);
    for (const day of ['א׳', 'ג׳', 'ה׳', 'ו׳']) await chip(page, 'באילו ימים אפשר לרוץ? · אפשר לבחור כמה', day);
    await expect(page.getByTestId('intake-run-days-count')).toHaveText('4 ימים בשבוע');
    // The long-run day offers only the days picked, and "אין העדפה".
    const longRun = page.getByRole('radiogroup', { name: 'איזה יום מתאים לריצה הארוכה?' }).getByRole('radio');
    await expect(longRun).toHaveText(['א׳', 'ג׳', 'ה׳', 'ו׳', 'אין העדפה']);
    await next(page);
    await expect(page.getByTestId('intake-long-run-day')).toHaveAttribute('data-invalid', 'true');
    await radio(page, 'איזה יום מתאים לריצה הארוכה?', 'ו׳');
    await shot(page, '2-time', project);
    await next(page);

    // 3. Sports background
    await expect(page.getByTestId('intake-screen-3')).toBeVisible();
    await chip(page, 'באילו ענפים עסקת?', 'ריצה');
    await chip(page, 'באילו ענפים עסקת?', 'שחייה');
    await chip(page, 'באילו ענפים עסקת?', 'ריצה');
    await radio(page, 'כמה שנים בענף המרכזי?', '3–5');
    await radio(page, 'האם רצת בעבר באופן קבוע?', 'כן');
    await shot(page, '3-sports', project);
    await next(page);

    // 4. Running today
    await expect(page.getByTestId('intake-screen-4')).toBeVisible();
    await radio(page, 'האם רצת בשלושת החודשים האחרונים?', 'כן');
    await radio(page, 'כמה ריצות בשבוע?', '4');
    await page.getByLabel('ק"מ בשבוע בחודש האחרון').fill('35');
    await page.getByTestId('intake-peak-km').locator('input').fill('45');
    await radio(page, 'כמה שבועות רצופים רצת?', '8–12');
    await radio(page, 'האם יש לך תוצאה ממרוץ או מריצה מדודה?', 'כן');
    await radio(page, 'מרחק', '10 ק"מ');
    await radio(page, 'המסלול', 'עם עליות');
    await shot(page, '4-running', project);
    // Without a result: the easy pace is required, "לא יודע/ת" is an answer too (council v6).
    await radio(page, 'האם יש לך תוצאה ממרוץ או מריצה מדודה?', 'לא');
    await next(page);
    await expect(page.getByTestId('intake-easy-pace')).toHaveAttribute('data-invalid', 'true');
    await expect(page.getByTestId('intake-easy-pace').locator('[role="alert"]')).toHaveText('יש למלא קצב, למשל 6:15, או לבחור "לא יודע/ת".');
    await chip(page, 'לא יודע/ת', 'לא יודע/ת');
    await expect(page.getByTestId('intake-easy-pace-input')).toHaveCount(0);
    // A threshold pace the athlete knows is a self-estimate the coach checks; digits get the colon by themselves.
    await radio(page, 'האם ידוע לך קצב הסף שלך?', 'כן');
    await expect(page.getByTestId('intake-self-estimate')).toHaveText('הערכה עצמית · אבדוק אותה');
    const threshold = page.getByTestId('intake-threshold-input');
    await expect(threshold).toHaveAttribute('inputmode', 'numeric');
    await threshold.fill('445');
    await expect(threshold).toHaveValue('4:45');
    // The max heart rate: a measured one only, between 120 and 230.
    await radio(page, 'האם ידוע לך דופק מקסימלי שנמדד בפועל?', 'כן');
    const maxHr = page.getByTestId('intake-max-hr-input').locator('input');
    await maxHr.fill('300');
    await next(page);
    await expect(page.getByTestId('intake-max-hr').locator('[role="alert"]')).toHaveText('יש למלא דופק בין 120 ל-230.');
    await maxHr.fill('188');
    await shot(page, '4-running-no-result', project);
    await next(page);

    // 5. Body and health
    await expect(page.getByTestId('intake-screen-5')).toBeVisible();
    await next(page);
    await expect(page.getByTestId('intake-pain-now')).toHaveAttribute('data-invalid', 'true');
    await radio(page, 'האם יש כאב או הגבלה כרגע?', 'לא');
    await radio(page, 'האם נפצעת בעבר מפעילות ספורט?', 'לא');
    await expect(page.getByTestId('intake-care-notice')).toHaveCount(0);
    await radio(page, 'האם יש לך אימוני כוח או חיזוקים?', 'כן');
    await radio(page, 'באיזו תדירות?', 'פעם בשבוע');
    await radio(page, 'מתי החלפת נעלי ריצה לאחרונה?', 'יותר משנה');
    await shot(page, '5-body', project);
    await next(page);

    // 6. The goal
    await expect(page.getByTestId('intake-screen-6')).toBeVisible();
    await radio(page, 'מה היעד שלך?', 'שיפור תוצאה');
    // "Improve a result" asks for the distance, today's result and the goal, then shows the gap (QA round 3).
    await next(page);
    await expect(page.getByTestId('intake-improve').locator('[role="alert"]')).toBeVisible();
    await radio(page, 'מרחק', '10 ק"מ');
    await typeDuration(page, 'התוצאה היום', '5000', '0:50:00');
    await typeDuration(page, 'זמן היעד', '4700', '0:47:00');
    await expect(page.getByTestId('intake-improve-gap')).toContainText('3:00');
    await expect(page.getByTestId('intake-improve-gap')).toContainText('6%');
    // An empty text box writes from the right, so its Hebrew placeholder is not on the left.
    await expect(page.getByLabel('האם יש עוד משהו שחשוב שאדע?')).toHaveAttribute('dir', 'rtl');
    await shot(page, '6-goal', project);
    await next(page);

    const finish = page.getByTestId('intake-finish');
    await expect(finish).toContainText('תודה, זה הכול!');
    await expect(finish).toContainText('מכאן אני ממשיך. כך זה יתקדם:');
    // A short toast says the questionnaire was sent (council v6).
    await expect(page.getByTestId('board-toast')).toContainText('השאלון נשלח');
    // Four steps, one under the other: the week, the notification, the watch, the run coming back.
    await expect(page.getByTestId('intake-finish-week')).toBeVisible();
    await expect(page.getByTestId('intake-finish-watch')).toContainText('האימונים נשלחים לשעון');
    await expect(page.getByTestId('intake-finish-watch')).toContainText('נשאר רק להפעיל אותו');
    // No watch brand (more watches are coming), and the run coming back closes the steps (2026-11-23).
    await expect(finish).not.toContainText('Garmin');
    await expect(page.getByTestId('intake-finish-run')).toContainText('רצים, ואני רואה כל ריצה');
    // Only the card: no page title or club row above it.
    await expect(page.getByRole('heading', { name: 'שאלון היכרות' })).toHaveCount(0);
    await expect(page.getByTestId('club-brand')).toHaveCount(1);
    // No date for the first week and no claim about past Garmin runs (2026-11-22 QA).
    await expect(finish).not.toContainText('מסתנכרנות');
    await expect(finish).not.toContainText('התשובות אצלי');
    // The club logo is a small row on top, the ✓ is the hero of this card.
    await expect(page.getByTestId('club-brand-hero')).toHaveCount(0);
    await expect(finish.getByTestId('club-brand')).toBeVisible();
    await expect(finish.locator('.g-intake-finish-badge')).toBeVisible();
    await shot(page, '7-finish', project);

    // Leaving by the menu, not the finish button: Home has no questionnaire card (2026-11-23, it stayed).
    await page.evaluate(() => { window.history.pushState({}, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('intake-screen')).toHaveCount(0);
    await expect(page.getByTestId('home-layout')).toBeVisible();
    await expect(page.getByTestId('intake-home-card')).toHaveCount(0);
  });

  test('Home: no card for an athlete from before the questionnaire, a card when the coach asks', async ({ page }) => {
    let requested = false;
    await page.route('**/api/auth/me**', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      const body = await response.json();
      return route.fulfill({ response, json: { ...body, intake: { needed: true, requested } } });
    });
    await page.goto('/');
    await expect(page.getByTestId('home-layout')).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page.getByTestId('intake-home-card')).toHaveCount(0);

    requested = true;
    await page.reload();
    await expect(page.getByTestId('intake-home-card')).toBeVisible();
  });

  test('an old result, pain now, a recent injury and another race distance', async ({ page }, info) => {
    const project = info.project.name;
    const old = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
    // A draft saved on screen 4, with a result older than a year; nothing is written to the server here.
    await page.route('**/api/me/intake', async (route) => {
      if (route.request().method() !== 'GET') return route.fulfill({ json: { status: 'draft' } });
      const response = await route.fetch();
      return route.fulfill({
        response,
        json: {
          ...(await response.json()),
          status: 'draft',
          step: 4,
          answers: {
            city: 'חיפה', birthDate: '1991-07-10', birthYear: 1991, sex: 'female', sleepHours: '7-8', weeklySportHours: '5-7', runDays: [0, 2, 4, 5], longRunDay: 5, gymAccess: false,
            sports: ['running'], mainSport: 'running', mainSportYears: '3-5', ranBefore: true, ranLast3Months: false, lastRan: '6-12m',
            results: [{ distance: '10k', timeSeconds: 3000, date: old, route: 'flat' }],
          },
        },
      });
    });
    await page.goto('/intake');
    await expect(page.getByTestId('intake-screen-4')).toBeVisible();
    // Not running lately: "מתי רצת לאחרונה?" instead of the weekly volume.
    await expect(page.getByTestId('intake-last-ran')).toBeVisible();
    await expect(page.getByTestId('intake-volume')).toHaveCount(0);
    await expect(page.getByTestId('intake-old-result')).toContainText('התוצאה בת יותר משנה');
    await shot(page, 'b4-old-result', project);
    await next(page);

    // Pain right now asks where, and brings the careful-start notice.
    await expect(page.getByTestId('intake-screen-5')).toBeVisible();
    await radio(page, 'האם יש כאב או הגבלה כרגע?', 'קל');
    await expect(page.getByRole('textbox', { name: 'כאב כרגע' })).toBeVisible();
    await expect(page.getByTestId('intake-care-notice')).toContainText('אתחיל בזהירות');
    await radio(page, 'האם יש כאב או הגבלה כרגע?', 'לא');
    await expect(page.getByTestId('intake-care-notice')).toHaveCount(0);
    // A past injury asks since when; within 3 months it brings the notice back.
    await radio(page, 'האם נפצעת בעבר מפעילות ספורט?', 'כן');
    await radio(page, 'האם יש לך אימוני כוח או חיזוקים?', 'לא');
    await radio(page, 'מתי החלפת נעלי ריצה לאחרונה?', 'פחות מ-3 חודשים');
    await next(page);
    await expect(page.getByTestId('intake-injured').locator('[role="alert"]')).toHaveText('יש לבחור ממתי.');
    await radio(page, 'ממתי?', 'עד 3 חודשים');
    await expect(page.getByTestId('intake-care-notice')).toBeVisible();
    await shot(page, 'b5-care', project);
    await next(page);

    // A race with another distance asks to write it.
    await expect(page.getByTestId('intake-screen-6')).toBeVisible();
    await radio(page, 'מה היעד שלך?', 'מרוץ מסוים');
    await radio(page, 'איזה מקצה?', 'אחר');
    await next(page);
    await expect(page.getByTestId('intake-race').locator('[role="alert"]')).toHaveText('יש לכתוב את המקצה.');
    await page.getByRole('textbox', { name: 'איזה מקצה?' }).fill('25 ק"מ שטח');
    await shot(page, 'b6-race', project);
  });
});

test.describe('coach', () => {
  test.use({ storageState: authFile('coach') });

  test('sees the answers on the intake tab and can ask for an update', async ({ page }, info) => {
    const maya = athlete('maya');
    await page.goto(`/planning/athlete-view?athleteId=${maya.athleteId}&tab=intake`);
    const panel = page.getByTestId('athlete-intake-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('חיפה');
    await expect(panel).toContainText('★ ריצה');
    // The council v6 answers reach the coach: birth year and sex, run days and the long run, the paces and max HR.
    await expect(panel).toContainText('שנת לידה ומין');
    await expect(panel).toContainText('1991');
    await expect(panel).toContainText('באילו ימים אפשר לרוץ?');
    await expect(panel).toContainText('איזה יום מתאים לריצה הארוכה?');
    await expect(panel).toContainText('4:45');
    await expect(panel).toContainText('188');
    await expect(panel).toContainText('איזו תוצאה לשפר?');
    // Shoes older than a year are flagged.
    await expect(page.getByTestId('athlete-intake-flags')).toContainText('יותר משנה');
    await shot(page, '8-coach-tab', info.project.name);
    await page.getByTestId('athlete-intake-request').click();
    await expect(page.getByTestId('athlete-intake-notice')).toContainText('נשלחה בקשה');
  });

  test('"אני" has no welcome-line card (the intro has no quote box)', async ({ page }) => {
    await page.goto('/me');
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('me-intake-settings')).toHaveCount(0);
  });
});
