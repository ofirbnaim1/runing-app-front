import fs from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-08: a season plan for a goal with no race (the walk-run ladder, sketch P1sSCTmG…), end to end against
// the real QA server. The coach picks "יעד בלי מירוץ", 5 km non-stop and an opening level, reviews the weeks in
// minutes, repeats one week, approves, and the card tells the goal. The plan is deleted at the end, so the other
// robots see the athlete as they did. The phone and the computer each work on their own athlete.
test.use({ storageState: authFile('coach') });

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';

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

type Week = { number: number; phase: string; plannedKm: number | null; weekMinutes: number | null; ladderStep: number | null; repeat?: boolean; sources: Record<string, string> };
type Saved = { status: string; goalKind: string | null; startLevel: number | null; weeks: Week[] };
type Context = { plan: Saved | null };

const weekRow = (page: Page, n: number): Locator => page.locator(`[data-testid="season-week-${n}"], tbody tr[data-phase]:nth-child(${n})`);

test('a goal with no race is built in minutes, a week repeated, approved and deleted against the server', async ({ page }) => {
  test.setTimeout(150_000);
  const project = test.info().project.name;
  const who = athlete(project === 'phone' ? 'maya' : 'noa');
  const season = `/api/coach/athletes/${who.athleteId}/season-plan`;
  const read = () => api<Context>('GET', season);
  const view = `/planning/athlete-view?athleteId=${encodeURIComponent(who.athleteId)}&tab=board`;
  await api('DELETE', season).catch(() => undefined);

  try {
    await page.goto(view);
    await page.getByTestId('season-build').click();
    const sheet = page.getByTestId('season-plan-sheet');
    await expect(sheet).toBeVisible();

    // The goal: no race, 5 km non-stop (the default), about 15 weeks away.
    const raceRow = sheet.getByRole('button', { name: /מירוץ יעד/ });
    if (!(await raceRow.textContent())?.includes('יעד בלי מירוץ')) {
      await raceRow.click();
      await sheet.getByRole('radio', { name: 'יעד בלי מירוץ' }).click();
    }
    await expect(page.getByTestId('season-goal-kind')).toContainText('5 ק"מ ברצף');
    await expect(page.getByTestId('season-target-date')).toBeVisible();

    // No runs to read: the coach picks the opening level, and nothing is missing any more.
    await expect(page.getByTestId('season-start-level')).toBeVisible();
    await sheet.getByRole('button', { name: /רמת פתיחה/ }).click();
    await sheet.getByRole('radio', { name: /^רמה 1/ }).click();
    await expect(page.getByTestId('season-missing')).toBeHidden();
    await page.screenshot({ path: `test-results/ladder-season-goal-${project}.png` });

    await expect(page.getByTestId('season-next')).toBeEnabled();
    await page.getByTestId('season-next').click();
    await page.getByTestId('season-next').click();
    await expect(weekRow(page, 1)).toBeVisible();
    await expect(page.getByTestId('season-arc')).toBeVisible();

    const saved = await read();
    expect(saved.plan?.status).toBe('draft');
    expect(saved.plan?.goalKind).toBe('continuous_5k');
    expect(saved.plan?.startLevel).toBe(1);
    const weeks = saved.plan!.weeks;
    expect(weeks.length).toBeGreaterThanOrEqual(12);
    // Minutes, never km; the ladder climbs step by step and reaches non-stop running.
    expect(weeks.every((week) => week.plannedKm == null && (week.weekMinutes ?? 0) > 0)).toBe(true);
    const steps = weeks.filter((week) => week.phase === 'ladder').map((week) => week.ladderStep!);
    // Opening level 1 starts at step 2 (levels 0–4 start at steps 1, 2, 5, 8, 11).
    expect(steps[0]).toBe(2);
    for (let index = 1; index < steps.length; index += 1) expect(steps[index] - steps[index - 1]).toBeLessThanOrEqual(1);
    expect(weeks.some((week) => week.phase !== 'ladder')).toBe(true);
    await expect(page.getByTestId('season-nonstop-mark')).toBeVisible();
    await page.screenshot({ path: `test-results/ladder-season-review-${project}.png` });
    // 2026-11-28: on the computer the weeks table ran past the sheet and only scrolled sideways (no cell wrapped).
    // The table and the sheet always fit, wide and at the smallest computer width.
    const fits = () => page.getByTestId('season-plan-sheet').evaluate((root) =>
      [root, ...root.querySelectorAll('.g-table-scroll, .g-season-table')].every((el) => el.scrollWidth <= el.clientWidth + 1));
    expect(await fits()).toBe(true);
    if (project !== 'phone') {
      await page.setViewportSize({ width: 1024, height: 800 });
      await expect.poll(fits).toBe(true);
      await page.setViewportSize({ width: 1440, height: 900 });
    }

    // Week 3 repeats week 2: the coach's choice is kept, and the step stays.
    await weekRow(page, 3).click();
    await expect(page.getByTestId('season-week-editor')).toBeVisible();
    await expect(page.getByTestId('season-week-minutes')).toBeVisible();
    await page.getByTestId('season-week-repeat').getByRole('button').first().click();
    await page.getByRole('radio', { name: 'כן', exact: true }).click();
    await page.screenshot({ path: `test-results/ladder-season-week-${project}.png` });
    await page.getByTestId('season-week-save').click();
    await expect(page.getByTestId('season-week-editor')).toBeHidden();
    await expect(weekRow(page, 3)).toContainText('חזרה');
    const edited = await read();
    expect(edited.plan?.weeks[2].repeat).toBe(true);
    expect(edited.plan?.weeks[2].sources.repeat).toBe('coach');

    // Approved: the card tells the goal, also after a reload.
    await page.getByTestId('season-approve').click();
    await expect(sheet).toBeHidden();
    const card = page.getByTestId('season-plan-card');
    await expect(card).toContainText('5 ק"מ ברצף');
    await page.reload();
    await expect(card).toContainText('5 ק"מ ברצף');
    expect((await read()).plan?.status).toBe('approved');
    await page.screenshot({ path: `test-results/ladder-season-card-${project}.png` });

    // Deleted: the card offers to build again.
    await card.getByRole('button').first().click();
    await expect(sheet).toBeVisible();
    await page.getByTestId('season-delete').click();
    await page.getByTestId('season-delete-confirm').click();
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId('season-build')).toBeVisible();
  } finally {
    await api('DELETE', season).catch(() => undefined);
  }
});
