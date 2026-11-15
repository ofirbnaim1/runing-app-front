import fs from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-08: the season plan end to end, against the real QA server (every other season robot answers for the
// server). A target race is added for the athlete, the coach builds the season in the sheet, saves it, edits one
// week, approves it, the card shows the approved season, and the season is deleted. The race and the plan are
// removed at the end, so the other robots see the athlete as they did.
// The phone and the computer run at the same time, so each works on its own athlete.
test.use({ storageState: authFile('coach') });

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const RACE_TITLE = 'מרתון בדיקה עונה';

function token() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  return state.origins.flatMap((o) => o.localStorage).find((item) => item.name === 'runcompare_access_token')!.value;
}

async function api<T = unknown>(method: string, url: string, body?: unknown) {
  const response = await fetch(`${API_URL}${url}`, {
    method,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${url}: ${response.status} ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : null) as T;
}

type Event = { eventId?: string; id?: string; title?: string; type?: string };
type Week = { number: number; weekStart: string; plannedKm: number | null; sources: Record<string, string> };
type Saved = { status: string; raceName: string; weeks: Week[]; targetFollowsPlan?: boolean };
// `plan` is the saved plan; `draft` is the server's ready draft when no plan is saved.
type Context = { plan: Saved | null; draft: Saved | null };

/** A Saturday about four months away: a season of 16 to 18 weeks. */
function raceDay() {
  const day = new Date();
  day.setUTCDate(day.getUTCDate() + 120);
  day.setUTCDate(day.getUTCDate() + ((6 - day.getUTCDay() + 7) % 7));
  return day.toISOString().slice(0, 10);
}

function forAthlete(athleteId: string) {
  const season = `/api/coach/athletes/${athleteId}/season-plan`;
  const removeTestRaces = async () => {
    const result = await api<Event[] | { items?: Event[] }>('GET', `/api/coach/calendar-events?athleteId=${athleteId}`);
    const events = Array.isArray(result) ? result : result?.items ?? [];
    for (const event of events.filter((item) => item.type === 'race' && item.title === RACE_TITLE))
      await api('DELETE', `/api/coach/calendar-events/${encodeURIComponent(event.eventId ?? event.id ?? '')}`);
  };
  return {
    season,
    read: () => api<Context>('GET', season),
    addRace: () => api('POST', '/api/coach/calendar-events', {
      athleteId, type: 'race', title: RACE_TITLE, date: raceDay(), distanceKm: 42.2, goalTime: '03:30:00', racePriority: 'A', status: 'confirmed',
    }),
    cleanUp: async () => {
      await api('DELETE', season).catch(() => undefined);
      await api('DELETE', '/api/coach/season-defaults?distanceKm=42.2').catch(() => undefined);
      await removeTestRaces();
    },
  };
}

/** Week N of the review: a compact row on the phone, a table row on the computer (block rows sit between them). */
const weekRow = (page: Page, n: number): Locator => page.getByTestId(`season-week-${n}`);

test('a season is built, saved, edited, approved and deleted against the server', async ({ page }) => {
  test.setTimeout(150_000);
  const who = athlete(test.info().project.name === 'phone' ? 'maya' : 'noa');
  const server = forAthlete(who.athleteId);
  const view = `/planning/athlete-view?athleteId=${encodeURIComponent(who.athleteId)}&tab=board`;
  await server.cleanUp();
  await server.addRace();

  try {
    // The card offers to build: a target race exists and no plan does.
    await page.goto(view);
    await page.getByTestId('season-build').click();
    const sheet = page.getByTestId('season-plan-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText(RACE_TITLE).first()).toBeVisible();

    // The QA athletes have no weekly target and under three weeks of runs: the coach types the peak and the
    // starting point, and the first step stops saying what is missing.
    await expect(page.getByTestId('season-missing')).toBeVisible();
    // 2026-11-15: every missing number leads to where it is fixed, and the peak field itself says it is missing.
    await page.getByTestId('season-fix-no_weekly_target').click();
    await expect(page.getByTestId('season-peak-km').locator('input')).toBeFocused();
    await expect(page.getByTestId('season-peak-km')).toContainText('חסר');
    await sheet.getByLabel('נפח שיא').fill('70');
    await sheet.getByLabel('נפח שבועי').fill('36');
    await sheet.getByLabel('הארוכה הכי גדולה').fill('18');
    await expect(page.getByTestId('season-missing')).toBeHidden();

    // 2026-11-15: closing with something typed and not saved asks first, and "stay" keeps everything.
    await sheet.getByRole('button', { name: 'ביטול', exact: true }).click();
    await expect(page.getByTestId('season-close-leave')).toBeVisible();
    await page.getByTestId('season-close-stay').click();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel('נפח שיא')).toHaveValue('70');

    // 2026-11-15: the weekly goal follows the plan, when the coach says so.
    const follows = page.getByTestId('season-target-follows');
    await follows.locator('button').first().click();
    await follows.getByText('כן', { exact: true }).click();
    await expect(follows).toContainText('אחרי אישור העונה');

    // Structure, then the session table the server fills, then the review of the computed weeks.
    await expect(page.getByTestId('season-next')).toBeEnabled();
    await page.getByTestId('season-next').click();
    await expect(page.getByTestId('season-block-build')).toBeVisible();
    // 2026-11-15: the letters are explained, and this structure can be kept as the coach's own default.
    await expect(page.getByTestId('season-letters')).toContainText('קצב סף');
    await page.getByTestId('season-default-save').click();
    await expect(page.getByTestId('season-default-saved')).toBeVisible();
    await expect(page.getByTestId('season-default-apply')).toBeVisible();
    await page.screenshot({ path: `test-results/season-flow-default-${test.info().project.name}.png` });
    await page.getByTestId('season-next').click();
    await expect(weekRow(page, 1)).toBeVisible();
    const shownWeeks = await sheet.locator('.g-season-week, tbody tr[data-phase]').count();
    expect(shownWeeks).toBeGreaterThanOrEqual(12);

    const saved = await server.read();
    expect(saved.plan?.status).toBe('draft');
    expect(saved.plan?.raceName).toBe(RACE_TITLE);
    expect(saved.plan?.weeks.length).toBe(shownWeeks);
    expect(saved.plan?.weeks.every((week) => typeof week.plannedKm === 'number' && week.plannedKm > 0)).toBe(true);

    // The coach's own number for one week stays theirs.
    await weekRow(page, 2).click();
    await expect(page.getByTestId('season-week-editor')).toBeVisible();

    // 2026-11-15: a proposed workout of the week opens, read only, and closing it is one step back to the week.
    await expect(page.getByTestId('season-preview-estimate')).toContainText('הערכה');
    const proposed = page.getByTestId('season-week-preview').locator('button.g-wp-dr');
    await expect(proposed.first()).toBeVisible({ timeout: 30_000 });
    const withParts = proposed.filter({ has: page.locator('.g-type-tag-sm') });
    const hasParts = await withParts.count() > 0;
    await (hasParts ? withParts : proposed).first().click();
    const workout = page.getByTestId('season-workout-sheet');
    await expect(workout).toBeVisible();
    if (hasParts) await expect(workout.getByTestId('proposal-workout-peek')).toContainText('קצבים מתוכננים');
    expect(await workout.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `test-results/season-workout-${test.info().project.name}.png` });
    await page.getByTestId('season-workout-close').click();
    await expect(workout).toBeHidden();
    await expect(page.getByTestId('season-week-editor')).toBeVisible();
    await page.getByTestId('season-week-km').locator('input').fill('55');
    await page.getByTestId('season-week-save').click();
    await expect(page.getByTestId('season-week-editor')).toBeHidden();
    await expect(weekRow(page, 2)).toContainText('55');
    const edited = await server.read();
    expect(edited.plan?.weeks[1].plannedKm).toBe(55);
    expect(edited.plan?.weeks[1].sources.plannedKm).toBe('coach');
    await page.screenshot({ path: `test-results/season-flow-review-${test.info().project.name}.png` });

    // Approved: the card shows the season, and so it does after a reload.
    await page.getByTestId('season-approve').click();
    await expect(sheet).toBeHidden();
    const card = page.getByTestId('season-plan-card');
    await expect(card).toContainText(RACE_TITLE);
    await expect(card).not.toContainText('המשך עריכה');
    await page.reload();
    await expect(card).toContainText(RACE_TITLE);
    await expect(card).toContainText(/שבוע \d+ מתוך \d+|מתחילה ב/);
    const approved = (await server.read()).plan!;
    expect(approved.status).toBe('approved');
    // The goal of a week the plan holds is now that week's volume, the same number the board reads.
    expect(approved.targetFollowsPlan).toBe(true);
    const third = approved.weeks[2];
    const board = await api<{ athletes: { targetKm: number | null; targetFromSeason?: boolean }[] }>(
      'GET', `/api/coach/week-autofill/context?clubId=qa-club&weekStart=${third.weekStart.slice(0, 10)}&athleteIds=${who.athleteId}`);
    expect(board.athletes[0].targetFromSeason).toBe(true);
    expect(board.athletes[0].targetKm).toBe(third.plannedKm);
    await page.screenshot({ path: `test-results/season-flow-card-${test.info().project.name}.png` });

    // 2026-11-15: the approved season says what comes next and leads there: the weekly approval, on this athlete
    // and on the week that waits. The week is measured against the plan, and Back returns to the athlete.
    const next = page.getByTestId('season-next-step');
    await expect(next).toBeVisible();
    await page.getByTestId('season-to-proposal').click();
    await expect(page).toHaveURL(/\/planning\/proposal\?week=\d{4}-\d{2}-\d{2}&athlete=/);
    await expect(page.getByTestId('week-proposal')).toBeVisible();
    await expect(page.getByTestId('proposal-plan-delta').first()).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: `test-results/season-flow-proposal-${test.info().project.name}.png` });
    await page.getByRole('button', { name: /^חזרה/ }).first().click();
    await expect(page).toHaveURL(/\/planning\/athlete-view/);
    await expect(card).toContainText(RACE_TITLE);

    // Deleted from the review step: the card offers to build again.
    await card.getByRole('button').first().click();
    await expect(sheet).toBeVisible();
    await page.getByTestId('season-delete').click();
    await page.getByTestId('season-delete-confirm').click();
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId('season-build')).toBeVisible();
    expect((await server.read()).plan?.status ?? 'none').not.toBe('approved');
  } finally {
    await server.cleanUp();
  }
});
