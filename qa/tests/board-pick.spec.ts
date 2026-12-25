import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// A proposed key session on the coach board, end to end (2026-10-31): it opens the one workout card, whose paces
// table stays inside it; the suggestions panel opens the same card; a reload reopens it, and back from another page
// keeps the same week and the coach's own version (עריכה). Writes only "QA pick *" Library workouts, removed after.
// Run with --workers=1.
test.use({ storageState: authFile('coach') });
test.describe.configure({ mode: 'serial' });

const API_URL = 'http://localhost:5080';
function ctx() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  const read = (name: string) => items.find((item) => item.name === name)?.value ?? '';
  return { headers: { Authorization: `Bearer ${read('runcompare_access_token')}`, 'Content-Type': 'application/json' }, owner: { clubId: read('runcompare_planning_club_id'), coachEmail: read('runcompare_planning_coach_email') } };
}
const step = (type: string, kind: string, value: number, unit: string, notes: string) => ({ stepKey: `${type}${value}${notes}`, stepType: type, advancementType: 'automatic', durationKind: kind, durationValue: value, durationUnit: unit, plannedNotes: notes, repeatCount: null, children: [] as unknown[] });
const wrap = (main: unknown) => [step('warmup', 'time', 20, 'minutes', 'vdot_easy'), main, step('cooldown', 'time', 10, 'minutes', 'vdot_easy')];
const rep = (n: number, work: unknown, rest: unknown) => ({ stepKey: 'r', stepType: 'repeat', advancementType: 'automatic', durationKind: '', durationValue: null, durationUnit: '', plannedNotes: '', repeatCount: n, children: [work, rest] });
const TEMPLATES = [
  { name: 'QA pick THR', code: 'THR · 3×(2K@T/2m)', workoutType: 'threshold', steps: wrap(rep(3, step('run', 'distance', 2, 'km', 'vdot_threshold'), step('recover', 'time', 2, 'minutes', 'vdot_easy'))) },
  { name: 'QA pick INT', code: 'INT · 5×(1K@I/2m)', workoutType: 'intervals', steps: wrap(rep(5, step('run', 'distance', 1, 'km', 'vdot_interval'), step('recover', 'time', 2, 'minutes', 'vdot_easy'))) },
];
async function cleanup() {
  const { headers, owner } = ctx();
  const list = await (await fetch(`${API_URL}/api/coach/workout-templates?clubId=${encodeURIComponent(owner.clubId)}`, { headers })).json() as { items: { templateId: string; name?: string }[] };
  for (const item of list.items.filter((x) => (x.name ?? '').startsWith('QA pick '))) {
    await fetch(`${API_URL}/api/coach/workout-templates/${item.templateId}?${new URLSearchParams(owner)}`, { method: 'DELETE', headers });
  }
}
test.beforeAll(async () => {
  await cleanup();
  const { headers, owner } = ctx();
  for (const t of TEMPLATES) {
    const r = await fetch(`${API_URL}/api/coach/workout-templates`, { method: 'POST', headers, body: JSON.stringify({ ...owner, notes: '', ...t }) });
    if (!r.ok) throw new Error(`create ${r.status} ${await r.text()}`);
  }
});
test.afterAll(cleanup);

/** The board two weeks ahead with suggestions shown; on the phone, its single day column on the session's day. */
async function openWeek(page: Page, phone: boolean) {
  await page.goto('/planning/assignments');
  await page.waitForLoadState('networkidle');
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'השבוע הבא' }).first().click();
    await page.waitForLoadState('networkidle');
  }
  await openPanel(page);
  const show = page.getByRole('button', { name: 'הצגת הצעות' });
  if (await show.count()) await show.first().click();
  // Days a former run rejected and never put back come back first, so the week holds its proposed key sessions.
  const restore = page.getByTestId('card-restore');
  await expect(page.getByTestId('card-quality-pick').or(restore).first()).toBeAttached({ timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  while (await restore.count()) {
    const left = await restore.count();
    await restore.first().click();
    await expect(restore).toHaveCount(left - 1);
  }
  if (phone) {
    await expect(page.getByTestId('card-quality-pick').first()).toBeAttached({ timeout: 15_000 });
    await page.keyboard.press('Escape');
    await walkToProposedDay(page);
  }
  await expect(page.locator('[data-ghost-chip*="quality"]').first()).toBeAttached({ timeout: 15_000 });
}
/** The proposal's days move with the calendar: walk the phone week until a day shows a proposed key session. */
async function walkToProposedDay(page: Page) {
  const days = page.locator('[role="columnheader"] [data-testid="mboard-day"]');
  const ghost = page.locator('[data-ghost-chip*="quality"]').first();
  await expect(days.first()).toBeVisible({ timeout: 15_000 });
  for (let i = 0; i < await days.count() && !(await ghost.count()); i++) {
    await days.nth(i).click();
    await page.waitForTimeout(250);
  }
}
/** The suggestions panel (desktop side tab, phone sheet); the desktop tab toggles and stays as it was left. */
async function openPanel(page: Page) {
  if (await page.getByTestId('card-quality-pick').first().isVisible()) return;
  await page.getByRole('tab', { name: /^הצעות/ }).or(page.getByRole('button', { name: /^הצעות/ })).first().click({ timeout: 5000 }).catch(() => undefined);
}
async function expectCardFits(page: Page) {
  const editor = page.getByTestId('board-proposal-card');
  await expect(editor).toBeVisible({ timeout: 15_000 });
  const plan = editor.getByTestId('fit-lens-plan');
  await expect(plan).toBeVisible();
  const outer = (await editor.boundingBox())!;
  const inner = (await plan.boundingBox())!;
  expect(inner.x).toBeGreaterThanOrEqual(outer.x - 1);
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 1);
  // No sideways scroll inside the card.
  expect(await plan.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
}

test('a proposed key session: the one card fits, a reload reopens it, the coach version survives back', async ({ page }, info) => {
  test.setTimeout(180_000);
  const phone = info.project.name === 'phone';
  await openWeek(page, phone);

  const chip = page.locator('[data-ghost-chip*="quality"]').first();
  await chip.scrollIntoViewIfNeeded();
  // The session code wraps inside its day cell instead of running over the next days.
  const cellBox = (await chip.boundingBox())!;
  const codeBox = (await chip.locator('bdi').boundingBox())!;
  expect(codeBox.x).toBeGreaterThanOrEqual(cellBox.x - 1);
  expect(codeBox.x + codeBox.width).toBeLessThanOrEqual(cellBox.x + cellBox.width + 1);
  await chip.click();
  await expectCardFits(page);
  await expect(page).toHaveURL(/[?&]card=/);
  await expect(page).toHaveURL(/[?&]week=/);
  const week = new URL(page.url()).searchParams.get('week');

  // The card: עריכה and אישור ההצעה, then the rows; the editor says the change stays in the suggestion.
  const card = page.getByTestId('board-proposal-card');
  await expect(card.getByTestId('board-proposal-card-approve')).toHaveText(/אישור ההצעה/);
  await expect(card.getByTestId('board-proposal-card-reject')).toHaveText(/דחיית ההצעה/);
  await card.getByTestId('board-proposal-card-edit').click();
  const layer = page.getByTestId('assign-edit-layer');
  await expect(layer).toBeVisible();
  await expect(layer.getByTestId('assign-edit-layer-note')).toHaveText('זו הצעה. השינוי נשמר בהצעה ויישלח רק אחרי אישור.');
  await layer.getByTestId('bb-reps').filter({ visible: true }).last().locator('button').last().click();
  // 2026-11-21: the coach's notes are in עריכה too, and the card shows them.
  const notes = layer.getByTestId('assign-flow-notes-input');
  await expect(notes).toBeVisible();
  await notes.fill('הערה לבדיקה');
  await layer.getByTestId('assign-edit-layer-save').click();
  await expect(layer).toBeHidden();
  await expect(page.getByTestId('board-proposal-card-custom')).toHaveText('הגרסה שלך לספורטאי/ת');
  await expect(page.getByTestId('board-proposal-card-notes')).toContainText('הערה לבדיקה');

  // A reload reopens the same card from the address, with the coach's version.
  await page.reload();
  await expectCardFits(page);
  await expect(page.getByTestId('board-proposal-card-custom')).toHaveText('הגרסה שלך לספורטאי/ת');

  // Closed, another page, then back: the same week, and the card opens again with the version kept.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('board-proposal-card')).toBeHidden();
  await page.getByRole('link', { name: 'ספרייה' }).first().click();
  await expect(page).not.toHaveURL(/planning\/assignments/);
  await page.goBack();
  await expect(page).toHaveURL(/planning\/assignments/);
  expect(new URL(page.url()).searchParams.get('week')).toBe(week);
  if (phone) await walkToProposedDay(page);
  await page.locator('[data-ghost-chip*="quality"]').first().click();
  await expectCardFits(page);
  await expect(page.getByTestId('board-proposal-card-custom')).toHaveText('הגרסה שלך לספורטאי/ת');
});

// QA run 2026-11-06: the row of a proposed long run opened nothing, and the phone sheet said "this week" on another week.
test('a proposed long run opens the same card, and its עריכה goes back to it', async ({ page }, info) => {
  test.setTimeout(180_000);
  const phone = info.project.name === 'phone';
  await openWeek(page, phone);
  await openPanel(page);
  if (phone) await expect(page.getByTestId('suggestions-sheet')).not.toContainText('לשבוע הזה');
  const row = page.locator('[data-testid="card-quality-pick"][data-pick-kind="long"]').first();
  await row.scrollIntoViewIfNeeded();
  await row.click();
  const card = page.getByTestId('board-proposal-card');
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card.getByTestId('board-proposal-card-approve')).toBeVisible();

  // 2026-11-28: עריכה of the long run opens the same workout builder as a quality session, not a km form.
  await card.getByTestId('board-proposal-card-edit').click();
  const layer = page.getByTestId('assign-edit-layer');
  await expect(layer).toBeVisible();
  await expect(page.getByTestId('suggestion-editor')).toHaveCount(0);
  await expect(layer.getByTestId('assign-edit-layer-note')).toHaveText('זו הצעה. השינוי נשמר בהצעה ויישלח רק אחרי אישור.');
  await page.screenshot({ path: info.outputPath('long-edit-builder.png') });
  await page.keyboard.press('Escape');
  await expect(layer).toBeHidden();
  await expect(card).toBeVisible();
});

test('a proposed easy run opens the same card and the builder, never the km form (2026-12-05)', async ({ page }, info) => {
  // Owner: "כל הריצות פותחות את הבנאי". An easy ghost opened "עריכת הריצה המוצעת" with a day dropdown and km stepper.
  test.setTimeout(180_000);
  const phone = info.project.name === 'phone';
  await openWeek(page, phone);
  const easy = page.locator('[data-ghost-chip*=":easy:"]').first();
  if (phone) {
    const days = page.locator('[role="columnheader"] [data-testid="mboard-day"]');
    for (let i = 0; i < await days.count() && !(await easy.count()); i++) {
      await days.nth(i).click();
      await page.waitForTimeout(250);
    }
  }
  await easy.scrollIntoViewIfNeeded();
  await easy.click();
  const card = page.getByTestId('board-proposal-card');
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('suggestion-editor')).toHaveCount(0);
  await expect(card.getByTestId('fit-lens-plan')).toBeVisible();
  await expect(card.getByTestId('board-proposal-card-approve')).toBeVisible();
  await page.screenshot({ path: process.env.SHOT_OUT ? `${process.env.SHOT_OUT}/${info.project.name}-easy-card.png` : info.outputPath('easy-card.png') });
  await card.getByTestId('board-proposal-card-edit').click();
  const layer = page.getByTestId('assign-edit-layer');
  await expect(layer).toBeVisible();
  await page.screenshot({ path: process.env.SHOT_OUT ? `${process.env.SHOT_OUT}/${info.project.name}-easy-edit-builder.png` : info.outputPath('easy-edit-builder.png') });
  await layer.getByTestId('assign-edit-layer-cancel').click();
  await expect(layer).toBeHidden();
  await expect(card).toBeVisible();
});

test('the suggestions panel opens the same paces card for a key session', async ({ page }, info) => {
  test.setTimeout(180_000);
  const phone = info.project.name === 'phone';
  await openWeek(page, phone);
  await openPanel(page);
  const row = page.getByTestId('card-quality-pick').first();
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expectCardFits(page);
});

// Regression: "דחיית ההצעה" saved, yet the key session jumped to the day before, so it looked like nothing happened.
test('rejecting a proposed key session takes it off the week', async ({ page }, info) => {
  test.setTimeout(180_000);
  await openWeek(page, info.project.name === 'phone');
  const quality = () => page.locator('[data-ghost-chip*="quality"]').count();
  const before = await quality();
  const chip = page.locator('[data-ghost-chip*="quality"]').first();
  await chip.scrollIntoViewIfNeeded();
  await chip.click();
  const card = page.getByTestId('board-proposal-card');
  await expect(card).toBeVisible();
  await card.getByTestId('board-proposal-card-reject').click();
  await expect(card).toBeHidden();
  // 2026-12-25: the reason sheet opens at once (saved in the proposals debrief); דילוג leaves the rejection as it is.
  const reason = page.getByTestId('reject-reason-sheet');
  await expect(reason).toBeVisible();
  await expect(reason).toContainText('סיבת הדחייה');
  await expect(reason.getByTestId('reject-reason-save')).toBeDisabled();
  await reason.getByTestId('reject-reason-input').fill('קשה מדי אחרי המירוץ בשבת');
  await expect(reason.getByTestId('reject-reason-save')).toBeEnabled();
  await page.screenshot({ path: info.outputPath('reject-reason.png') });
  await reason.getByTestId('reject-reason-skip').click();
  await expect(reason).toBeHidden();
  // One proposed key session fewer, not the same one moved to another day.
  await expect.poll(quality).toBe(before - 1);
  // Put the week back for the next runs.
  await page.getByRole('button', { name: 'ביטול פעולה' }).first().click();
  await expect.poll(quality).toBe(before);
});

test('"החלפת אימון" on a proposal opens the Library pick for that athlete and day', async ({ page }, info) => {
  test.setTimeout(180_000);
  await openWeek(page, info.project.name === 'phone');
  const chip = page.locator('[data-ghost-chip*="quality"]').first();
  await chip.scrollIntoViewIfNeeded();
  await chip.click();
  const card = page.getByTestId('board-proposal-card');
  await expect(card).toBeVisible();
  await card.getByTestId('board-proposal-card-replace').click();
  await expect(page).toHaveURL(/from=proposal/);
  await expect(page.getByText(/^ל־/).first()).toBeVisible({ timeout: 15_000 });
});
