import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-15: from the season plan the coach reaches what the plan needs in one press. A race is added right from
// the plan sheet ("אחר" in the target race row): the race form opens over the sheet with priority A chosen (only an
// A race builds a season), and after saving the sheet is still there with the new race as the plan's target.
// Before: "אחר" closed the sheet and moved to the profile tab, the form opened on B, and the way back was by memory.
test.use({ storageState: authFile('coach') });
// Both tests build a season plan on the same athlete, so they run one after the other.
test.describe.configure({ mode: 'serial' });

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const RACE_TITLE = 'מירוץ בדיקה מהתכנית';
// The second test runs beside the first on the same athlete, so it keeps a race name of its own.
const FIX_TITLE = 'מירוץ בדיקה לתיקון';

function token() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  return state.origins.flatMap((o) => o.localStorage).find((item) => item.name === 'runcompare_access_token')!.value;
}

async function api<T = unknown>(method: string, url: string) {
  const response = await fetch(`${API_URL}${url}`, { method, headers: { Authorization: `Bearer ${token()}` } });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${url}: ${response.status} ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : null) as T;
}

type Event = { eventId?: string; id?: string; title?: string; type?: string; racePriority?: string; date?: string };

async function testRaces(athleteId: string, title = RACE_TITLE) {
  const result = await api<Event[] | { items?: Event[] }>('GET', `/api/coach/calendar-events?athleteId=${athleteId}`);
  const events = Array.isArray(result) ? result : result?.items ?? [];
  return events.filter((item) => item.type === 'race' && item.title === title);
}

async function cleanUp(athleteId: string, title = RACE_TITLE) {
  await api('DELETE', `/api/coach/athletes/${athleteId}/season-plan`).catch(() => undefined);
  for (const event of await testRaces(athleteId, title))
    await api('DELETE', `/api/coach/calendar-events/${encodeURIComponent(event.eventId ?? event.id ?? '')}`);
}

test('a race is added from the season plan in one press, as an A race, and the plan is built on it', async ({ page }) => {
  test.setTimeout(120_000);
  const project = test.info().project.name;
  const who = athlete(project === 'phone' ? 'long' : 'chain');
  await cleanUp(who.athleteId);

  try {
    await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(who.athleteId)}&tab=board`);
    await page.getByTestId('season-build').click();
    const sheet = page.getByTestId('season-plan-sheet');
    await expect(sheet).toBeVisible();

    // "אחר" in the target race row: the race form, right here.
    await sheet.getByRole('button', { name: /מירוץ יעד/ }).first().click();
    await sheet.getByRole('radio', { name: 'אחר', exact: true }).first().click();
    const form = page.getByTestId('calendar-event-dialog');
    await expect(form).toBeVisible();
    await page.waitForTimeout(600); // the sheet ignores input during its opening animation
    await expect(form.getByTestId('calendar-event-priority')).toContainText('A');
    await page.screenshot({ path: `test-results/season-add-goal-form-${project}.png` });

    // 2026-11-21: a new goal has no day yet and its calendar is open first (it used to start on today, and a
    // goal saved on today's week cut the plan's first week). Saving waits for a day.
    await expect(form.getByTestId('calendar-event-date')).toContainText('חובה');
    await expect(form.getByRole('grid')).toBeVisible();
    await form.getByTestId('calendar-event-name').getByRole('textbox').fill(RACE_TITLE);
    await form.getByRole('grid').locator('button.g-cal-day:not([disabled])').last().click();
    await form.getByTestId('calendar-event-distance').getByRole('button', { expanded: false }).click();
    await form.getByRole('radiogroup', { name: /מרחק/ }).getByRole('radio', { name: '10', exact: true }).click();
    // The goal time: the keypad on a phone, typed digits on a computer.
    await form.getByRole('button', { name: /זמן מטרה/ }).first().click();
    const time = form.getByRole('textbox', { name: /זמן מטרה/ });
    if (project === 'phone') {
      await time.tap();
      const pad = form.getByTestId('duration-picker');
      for (const key of ['5', '0', '0', '0']) await pad.getByRole('button', { name: key, exact: true }).tap();
      await pad.getByRole('button', { name: /אישור/ }).tap();
    } else {
      await time.click();
      await time.pressSequentially('5000');
      await time.press('Tab');
    }
    await expect(time).toHaveValue('0:50:00');
    await form.getByRole('button', { name: 'שמירה', exact: true }).click();
    await expect(form).toBeHidden();

    // Back in the plan, one step: the sheet is open on the structure step and the new race is its target.
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText(RACE_TITLE);
    await expect(sheet.getByRole('button', { name: /מירוץ יעד/ }).first()).toContainText(RACE_TITLE);
    await page.screenshot({ path: `test-results/season-add-goal-picked-${project}.png` });
    const saved = await testRaces(who.athleteId);
    expect(saved.length).toBe(1);
    expect(saved[0].racePriority).toBe('A');
  } finally {
    await cleanUp(who.athleteId);
  }
});

// 2026-11-21: the coach saved a goal on a wrong day and, to fix it, pressed "אחר" again: a second race of the same
// name, two chips that read alike, and the stray one cut the plan's first week from 55 to 44 km. Now the race chips
// carry the day, the chosen race opens for editing right in the plan ("עריכת היעד"), and a new race under the name
// and distance of a coming one asks to update that one instead.
test('a goal is fixed from the season plan without a second record', async ({ page }) => {
  test.setTimeout(150_000);
  const project = test.info().project.name;
  const who = athlete(project === 'phone' ? 'long' : 'chain');
  await cleanUp(who.athleteId, FIX_TITLE);

  const form = page.getByTestId('calendar-event-dialog');
  const sheet = page.getByTestId('season-plan-sheet');
  const fillRace = async (dayFromEnd: number) => {
    await expect(form).toBeVisible();
    await page.waitForTimeout(600); // the sheet ignores input during its opening animation
    await form.getByTestId('calendar-event-name').getByRole('textbox').fill(FIX_TITLE);
    await form.getByRole('grid').locator('button.g-cal-day:not([disabled])').nth(-dayFromEnd).click();
    await form.getByTestId('calendar-event-distance').getByRole('button', { expanded: false }).click();
    await form.getByRole('radiogroup', { name: /מרחק/ }).getByRole('radio', { name: '10', exact: true }).click();
    await form.getByRole('button', { name: /זמן מטרה/ }).first().click();
    const time = form.getByRole('textbox', { name: /זמן מטרה/ });
    if (project === 'phone') {
      await time.tap();
      const pad = form.getByTestId('duration-picker');
      for (const key of ['5', '0', '0', '0']) await pad.getByRole('button', { name: key, exact: true }).tap();
      await pad.getByRole('button', { name: /אישור/ }).tap();
    } else {
      await time.click();
      await time.pressSequentially('5000');
      await time.press('Tab');
    }
  };

  try {
    await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(who.athleteId)}&tab=board`);
    await page.getByTestId('season-build').click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: /מירוץ יעד/ }).first().click();
    await sheet.getByRole('radio', { name: 'אחר', exact: true }).first().click();
    await fillRace(1);
    await form.getByRole('button', { name: 'שמירה', exact: true }).click();
    await expect(form).toBeHidden();
    const [first] = await testRaces(who.athleteId, FIX_TITLE);
    const [y, m, d] = first.date!.split('-').map(Number);

    // The chip names the race and its day.
    const raceRow = sheet.getByRole('button', { name: /מירוץ יעד/ }).first();
    await expect(raceRow).toContainText(`${FIX_TITLE} · ${d}/${m}/${String(y).slice(-2)}`);

    // Fixing the day from the plan: the same race opens, and stays one race.
    await sheet.getByTestId('season-edit-goal').click();
    await expect(form).toBeVisible();
    await page.waitForTimeout(600);
    await expect(form.getByTestId('calendar-event-name').getByRole('textbox')).toHaveValue(FIX_TITLE);
    await form.getByTestId('calendar-event-date').getByRole('button', { expanded: false }).click();
    await form.getByRole('grid').locator('button.g-cal-day:not([disabled])').nth(-2).click();
    await page.screenshot({ path: `test-results/season-edit-goal-${project}.png` });
    await form.getByRole('button', { name: 'שמירה', exact: true }).click();
    await expect(form).toBeHidden();
    let races = await testRaces(who.athleteId, FIX_TITLE);
    expect(races.length).toBe(1);
    expect(races[0].date).not.toBe(first.date);

    // A new race under the same name and distance asks to update the coming one, and does. The race row may still
    // be open from before, and a press on it would fold it.
    const other = sheet.getByRole('radio', { name: 'אחר', exact: true }).first();
    if (!(await other.isVisible())) await sheet.getByRole('button', { name: /מירוץ יעד/ }).first().click();
    await other.click();
    await fillRace(3);
    await form.getByRole('button', { name: 'שמירה', exact: true }).click();
    const ask = form.getByTestId('calendar-event-duplicate');
    await expect(ask).toBeVisible();
    await expect(ask).toContainText('האם לעדכן את היעד הקיים');
    await page.screenshot({ path: `test-results/season-goal-repeat-${project}.png` });
    await ask.getByTestId('calendar-event-update-existing').click();
    await expect(form).toBeHidden();
    races = await testRaces(who.athleteId, FIX_TITLE);
    expect(races.length).toBe(1);
    expect(races[0].eventId ?? races[0].id).toBe(first.eventId ?? first.id);
  } finally {
    await cleanUp(who.athleteId, FIX_TITLE);
  }
});
