import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-12-18 (reported: athlete Michael could not see the hill workout on his watch once its day had passed).
// "העברה להיום": the athlete moves one of this week's unfinished workouts to today, from the workout page.
// Maya (no watch connected) gets the shorter wording and no watch sentence. The coach sees "הועבר" on the workout.
// Writes only Maya's workouts of this week and the "QA move HILL" Library workout, removed after. Run with --workers=1.
test.use({ storageState: authFile('maya') });
test.describe.configure({ mode: 'serial' });

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const now = new Date();
// A day of this week that is not today: Sunday, or Saturday when today is the Sunday.
const FROM = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + (now.getDay() === 0 ? 6 : 0)));
const TODAY = iso(now);
const maya = athlete('maya');
const TEMPLATE = {
  name: 'QA move HILL',
  code: 'HILL·11×(45s@fast+↓)+5m›7×(1m@fast+1m@E)',
  workoutType: 'hills',
  steps: [{ stepKey: 'run6', stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 6, durationUnit: 'km', plannedNotes: 'vdot_easy', repeatCount: null, children: [] as unknown[] }],
};

function ctx() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  const read = (name: string) => items.find((item) => item.name === name)?.value ?? '';
  return { headers: { Authorization: `Bearer ${read('runcompare_access_token')}`, 'Content-Type': 'application/json' }, owner: { clubId: read('runcompare_planning_club_id'), coachEmail: read('runcompare_planning_coach_email') } };
}
type Item = { assignedWorkoutId: string; athleteId?: string; scheduledDate?: string; name?: string; status?: string; movedByAthleteFromDate?: string | null };
async function mayaWeek(): Promise<Item[]> {
  const { headers, owner } = ctx();
  const query = new URLSearchParams({ clubId: owner.clubId, dateFrom: iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay())), dateTo: iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + 6)) });
  const list = await fetch(`${API_URL}/api/coach/assignments?${query}`, { headers });
  if (!list.ok) throw new Error(`list ${list.status}`);
  const body = await list.json() as { items: Item[] };
  return body.items.filter((item) => item.athleteId === maya.athleteId && item.status !== 'cancelled' && item.name === TEMPLATE.name);
}
async function templates() {
  const { headers, owner } = ctx();
  const list = await (await fetch(`${API_URL}/api/coach/workout-templates?clubId=${encodeURIComponent(owner.clubId)}`, { headers })).json() as { items: { templateId: string; name?: string }[] };
  return list.items.filter((item) => item.name === TEMPLATE.name);
}
async function cleanup() {
  const { headers, owner } = ctx();
  for (const item of await mayaWeek()) {
    const response = await fetch(`${API_URL}/api/coach/assignments/${item.assignedWorkoutId}/cancel`, { method: 'POST', headers, body: JSON.stringify(owner) });
    if (!response.ok) throw new Error(`cancel ${response.status}`);
  }
  for (const item of await templates()) {
    await fetch(`${API_URL}/api/coach/workout-templates/${item.templateId}?${new URLSearchParams(owner)}`, { method: 'DELETE', headers });
  }
}

test.beforeAll(async () => {
  await cleanup();
  const { headers, owner } = ctx();
  const created = await fetch(`${API_URL}/api/coach/workout-templates`, { method: 'POST', headers, body: JSON.stringify({ ...owner, notes: '', ...TEMPLATE }) });
  if (!created.ok) throw new Error(`create ${created.status} ${await created.text()}`);
  const templateId = (await templates())[0].templateId;
  const assigned = await fetch(`${API_URL}/api/coach/workout-templates/${templateId}/assignments`, {
    method: 'POST', headers, body: JSON.stringify({ ...owner, scheduledDate: FROM, athleteIds: [maya.athleteId] }),
  });
  if (!assigned.ok) throw new Error(`assign ${assigned.status} ${await assigned.text()}`);
  // A second hard workout on today, so the move shows the "two hard workouts" line.
  const sameDay = await fetch(`${API_URL}/api/coach/workout-templates/${templateId}/assignments`, {
    method: 'POST', headers, body: JSON.stringify({ ...owner, scheduledDate: TODAY, athleteIds: [maya.athleteId] }),
  });
  if (!sameDay.ok) throw new Error(`assign today ${sameDay.status} ${await sameDay.text()}`);
});
test.afterAll(cleanup);

test('the athlete moves the workout to today from its page, and the coach sees it was moved', async ({ page, browser }, info) => {
  const workout = (await mayaWeek()).find((item) => (item.scheduledDate ?? '').slice(0, 10) === FROM)!;
  expect(workout, "Maya's workout of this week").toBeTruthy();

  await page.goto(`/workouts/scheduled/${encodeURIComponent(workout.assignedWorkoutId)}`);
  const section = page.getByTestId('move-to-today');
  await expect(section).toBeVisible({ timeout: 20_000 });
  // No watch connected: the line does not promise the watch.
  await expect(page.getByTestId('move-to-today-line')).toHaveText('רוצה לרוץ את האימון היום? אפשר להעביר אותו להיום');
  await expect(page.getByTestId('move-to-today-button')).toHaveText('העברה להיום');
  await page.screenshot({ path: info.outputPath(`move-today-page-${info.project.name}.png`) });

  await page.getByTestId('move-to-today-button').click();
  const sheet = page.getByTestId('move-to-today-sheet');
  await expect(sheet).toBeVisible();
  await expect(page.getByTestId('move-to-today-title')).toContainText('האם להעביר את');
  await expect(page.getByTestId('move-to-today-title')).toContainText('להיום?');
  await expect(sheet).not.toContainText('האימון יישלח לשעון שלך');
  // Another hard workout already sits on today: the amber line informs and does not block.
  await expect(page.getByTestId('move-to-today-warning')).toContainText('היום כבר משובץ לך');
  await expect(page.getByTestId('move-to-today-warning')).toContainText('שני אימונים קשים באותו יום');
  await page.waitForTimeout(400); // the open animation
  await page.screenshot({ path: info.outputPath(`move-today-sheet-${info.project.name}.png`) });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

  await page.getByTestId('move-to-today-confirm').click();
  await expect(page.getByTestId('board-toast')).toContainText('האימון הועבר להיום', { timeout: 20_000 });
  await expect(page.getByTestId('move-to-today')).toHaveCount(0);

  const moved = (await mayaWeek()).find((item) => item.assignedWorkoutId === workout.assignedWorkoutId)!;
  expect(moved.scheduledDate?.slice(0, 10)).toBe(TODAY);
  expect(moved.movedByAthleteFromDate).toBe(FROM);

  // The coach sees the mark on the workout.
  const coach = await browser.newContext({ storageState: authFile('coach'), baseURL: info.project.use.baseURL, viewport: info.project.use.viewport ?? undefined, locale: 'he-IL' });
  const coachPage = await coach.newPage();
  await coachPage.goto(`/workouts/scheduled/${encodeURIComponent(moved.assignedWorkoutId)}?athleteEmail=${encodeURIComponent(maya.email)}`);
  const chip = coachPage.getByTestId('moved-by-athlete');
  await expect(chip).toBeVisible({ timeout: 20_000 });
  await expect(chip).toContainText('הועבר');
  await expect(chip).toHaveAttribute('title', /^\S+ העביר מ\S+, \d\d\.\d\d$/);
  await coachPage.screenshot({ path: info.outputPath(`move-today-coach-${info.project.name}.png`) });

  // The same mark on the board's workout cell (the phone's day cell, the computer's chip).
  const sunday = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay()));
  await coachPage.goto(`/planning/assignments?week=${sunday}&date=${TODAY}&athleteId=${encodeURIComponent(maya.athleteId)}`);
  const boardChip = coachPage.getByTestId('moved-by-athlete').first();
  await expect(boardChip).toBeVisible({ timeout: 30_000 });
  await coachPage.waitForTimeout(500);
  await coachPage.screenshot({ path: info.outputPath(`move-today-board-${info.project.name}.png`) });
  await coach.close();
});

// The one-time "what's new" window on Home: shows only once the strength and warm-up windows are out of the way, and its
// button goes to the workouts. Maya has no watch, so the watch face and its caption are not there.
test('Home shows the move-to-today window once, and its button opens the workouts', async ({ page }, info) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('rc.strength.news.v1', '1');
    window.localStorage.setItem('rc.dynamicWarmup.news.v2', '1');
    if (!window.sessionStorage.getItem('qa-move-news')) {
      window.sessionStorage.setItem('qa-move-news', '1');
      window.localStorage.removeItem('rc.move-today.news.v1');
    }
  });
  await page.goto('/');
  const news = page.getByTestId('move-today-news');
  await expect(news).toBeVisible({ timeout: 30_000 });
  await expect(news).toContainText('העברת אימון להיום');
  await expect(news).toContainText('נכנסים לאימון ולוחצים "העברה להיום"');
  await expect(news).not.toContainText('נשלח לשעון');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: info.outputPath(`move-today-news-${info.project.name}.png`) });
  await page.getByTestId('move-today-news-go').click();
  await expect(page).toHaveURL(/\/workouts/);
  expect(await page.evaluate(() => window.localStorage.getItem('rc.move-today.news.v1'))).toBe('1');
  await page.goto('/');
  await expect(page.getByTestId('move-today-news')).toHaveCount(0);
});
