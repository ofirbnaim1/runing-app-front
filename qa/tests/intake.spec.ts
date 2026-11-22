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

test.describe('athlete', () => {
  test.use({ storageState: authFile('maya') });

  test('fills the six screens and sends them to the coach', async ({ page }, info) => {
    const project = info.project.name;
    // Every run starts on the intro with nothing filled: an earlier run's draft would resume mid-way.
    await page.route('**/api/me/intake', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      return route.fulfill({ response, json: { ...(await response.json()), status: 'draft', step: 0, answers: {} } });
    });
    await page.goto('/intake');
    await expect(page.getByTestId('intake-intro')).toBeVisible();
    await expect(page.getByTestId('intake-intro')).toContainText('נעים להכיר');
    await shot(page, '0-intro', project);
    await next(page);

    // 1. About you
    await expect(page.getByTestId('intake-screen-1')).toBeVisible();
    await expect(page.getByTestId('intake-progress')).toHaveText(/1.*6/);
    // A second run (an update) opens on the answers already sent; a first run stops on the missing sleep answer.
    if (!(await page.getByTestId('intake-screen-1').locator('[role="radio"][aria-checked="true"]').count())) {
      await next(page);
      await expect(page.getByTestId('intake-screen-1').locator('[role="alert"]').first()).toBeVisible();
    }
    await page.getByLabel('עיר מגורים').fill('חיפה');
    await page.getByLabel('עיסוק').fill('מורה');
    await radio(page, 'כמה שעות ישנים בלילה, בממוצע?', '7–8');
    await shot(page, '1-about', project);
    await next(page);

    // 2. Time for training
    await expect(page.getByTestId('intake-screen-2')).toBeVisible();
    await radio(page, 'כמה שעות בשבוע אפשר להקדיש לספורט?', '5–7');
    await chip(page, 'יום מנוחה מועדף · אפשר לבחור כמה', 'ו׳');
    await radio(page, 'האם יש לך גישה לחדר כושר?', 'לא');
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
    await page.getByLabel('ק"מ בשבוע, בממוצע').fill('35');
    await radio(page, 'האם יש לך תוצאה ממרוץ או מריצה מדודה?', 'כן');
    await radio(page, 'מרחק', '10 ק"מ');
    await shot(page, '4-running', project);
    await radio(page, 'האם יש לך תוצאה ממרוץ או מריצה מדודה?', 'לא');
    await next(page);

    // 5. Body and health
    await expect(page.getByTestId('intake-screen-5')).toBeVisible();
    await radio(page, 'האם נפצעת בעבר מפעילות ספורט?', 'לא');
    await radio(page, 'האם יש לך אימוני כוח או חיזוקים?', 'כן');
    await radio(page, 'באיזו תדירות?', 'פעם בשבוע');
    await radio(page, 'מתי החלפת נעלי ריצה לאחרונה?', 'יותר משנה');
    await shot(page, '5-body', project);
    await next(page);

    // 6. The goal
    await expect(page.getByTestId('intake-screen-6')).toBeVisible();
    await radio(page, 'מה היעד שלך?', 'שיפור תוצאה');
    await shot(page, '6-goal', project);
    await next(page);

    await expect(page.getByTestId('intake-finish')).toContainText('תודה, סיימנו!');
    // No date for the first week and no claim about past Garmin runs (2026-11-22 QA).
    await expect(page.getByTestId('intake-finish')).not.toContainText('מסתנכרנות');
    await shot(page, '7-finish', project);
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
    // Shoes older than a year are flagged.
    await expect(page.getByTestId('athlete-intake-flags')).toContainText('יותר משנה');
    await shot(page, '8-coach-tab', info.project.name);
    await page.getByTestId('athlete-intake-request').click();
    await expect(page.getByTestId('athlete-intake-notice')).toContainText('נשלחה בקשה');
  });

  test('sets the welcome line in "אני"', async ({ page }, info) => {
    await page.goto('/me');
    const card = page.getByTestId('me-intake-settings');
    await card.getByRole('button', { name: 'שאלון היכרות' }).click();
    await expect(card.getByLabel('שורת פתיחה לספורטאי חדש')).toBeVisible();
    await shot(page, '9-coach-settings', info.project.name);
  });
});
