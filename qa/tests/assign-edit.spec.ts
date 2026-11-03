import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// The assign flow (one flow, 4 steps: בחירה · עריכה · ספורטאים · תאריך) and the edit of a scheduled workout, end to end
// (2026-10-31), on desktop and phone: the tile code stays whole, an athlete's own version (עריכה רק ל־) shows on their
// card with more reps, day for all + one athlete moved are saved with the notes and the own version, a board "+" saves
// from the editor, and "Edit for this workout" moves the day and names the athlete. Writes only "QA assign *" workouts,
// each project in its own week (desktop two weeks ahead, phone three), cancelled and removed after. Never sends to Garmin.
// Leaving the flow mid-edit and coming back is covered by flows.spec.ts ("left mid-edit").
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
const rep = (n: number, work: unknown, rest: unknown) => ({ stepKey: 'r', stepType: 'repeat', advancementType: 'automatic', durationKind: '', durationValue: null, durationUnit: '', plannedNotes: '', repeatCount: n, children: [work, rest] });
const THR = {
  name: 'QA assign THR',
  code: 'THR · 3×(2K@T/2m)',
  workoutType: 'threshold',
  notes: 'QA library note',
  steps: [step('warmup', 'time', 20, 'minutes', 'vdot_easy'), rep(3, step('run', 'distance', 2, 'km', 'vdot_threshold'), step('recover', 'time', 2, 'minutes', 'vdot_easy')), step('cooldown', 'time', 10, 'minutes', 'vdot_easy')],
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
// A Sunday ahead, so every day of it can still be assigned; desktop and phone each get their own week and workout.
const NEXT_SUNDAY = (() => { const d = new Date(); d.setUTCHours(12, 0, 0, 0); d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7)); return iso(d); })();
const project = () => test.info().project.name;
let WEEK = '';
let TUE = '';
let WED = '';
let THU = '';
let FRI = '';
const templateName = () => `${THR.name} ${project()}`;
test.beforeAll(() => {
  WEEK = addDays(NEXT_SUNDAY, project() === 'phone' ? 21 : 14);
  [TUE, WED, THU, FRI] = [2, 3, 4, 5].map((n) => addDays(WEEK, n));
});

let templateId = '';
type Assignment = { assignedWorkoutId: string; athleteId: string; scheduledDate: string; name?: string; sourceTemplateId?: string; status?: string; notes?: string; resolvedSteps?: { stepType: string; repeatCount: number | null }[] };
async function weekAssignments(): Promise<Assignment[]> {
  const { headers, owner } = ctx();
  const list = await (await fetch(`${API_URL}/api/coach/assignments?clubId=${owner.clubId}&dateFrom=${WEEK}&dateTo=${addDays(WEEK, 6)}`, { headers })).json() as { items: Assignment[] };
  // An athlete's own version is renamed after its code, so the QA template is the anchor, the name the fallback.
  return list.items.filter((x) => ((x.name ?? '').startsWith('QA assign') || (templateId && x.sourceTemplateId === templateId)) && x.status !== 'cancelled');
}
async function cleanup() {
  const { headers, owner } = ctx();
  for (const a of await weekAssignments()) {
    await fetch(`${API_URL}/api/coach/assignments/${a.assignedWorkoutId}/cancel`, { method: 'POST', headers, body: JSON.stringify(owner) });
  }
  const list = await (await fetch(`${API_URL}/api/coach/workout-templates?clubId=${encodeURIComponent(owner.clubId)}`, { headers })).json() as { items: { templateId: string; name?: string }[] };
  for (const item of list.items.filter((x) => x.name === templateName())) {
    await fetch(`${API_URL}/api/coach/workout-templates/${item.templateId}?${new URLSearchParams(owner)}`, { method: 'DELETE', headers });
  }
}
test.beforeEach(async () => {
  await cleanup();
  const { headers, owner } = ctx();
  const r = await fetch(`${API_URL}/api/coach/workout-templates`, { method: 'POST', headers, body: JSON.stringify({ ...owner, ...THR, name: templateName() }) });
  if (!r.ok) throw new Error(`create ${r.status} ${await r.text()}`);
  templateId = (await r.json() as { templateId: string }).templateId;
});
test.afterAll(cleanup);

const reps = (a: Assignment | undefined) => (a?.resolvedSteps ?? []).find((s) => s.stepType === 'repeat')?.repeatCount ?? 0;
const balanced = (text: string) => (text.match(/\(/g) ?? []).length === (text.match(/\)/g) ?? []).length;

/** The flow at עריכה (step 2) with the coach notes typed, then ספורטאים (step 3) with only these athletes checked. */
async function openAssign(page: Page, keep: string[]) {
  await page.goto(`/planning/assign?week=${WEEK}&template=${templateId}`);
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('assign-flow-step-2')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  await page.getByTestId('assign-flow-notes-input').fill('QA coach note');
  await page.getByTestId('assign-flow-next').filter({ visible: true }).click();
  await expect(page.getByTestId('assign-flow-step-3')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  const rows = page.getByTestId('assign-flow-review-row');
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
  for (let i = 0; i < await rows.count(); i++) {
    const row = rows.nth(i);
    const id = await row.getAttribute('data-athlete-id');
    const box = row.getByRole('checkbox').first();
    if (keep.includes(id ?? '') !== await box.isChecked()) await box.click();
  }
  await expect(page.getByTestId('assign-flow-review-status')).toContainText(`${keep.length} מסומנים`);
}

test('assign: whole code, own version with more reps, day for all + one moved, saved with notes', async ({ page }) => {
  test.setTimeout(180_000);
  const itay = athlete('itay');
  const long = athlete('long');
  await openAssign(page, [itay.athleteId, long.athleteId]);

  // Itay's own version (עריכה רק ל־): one more rep in the one editor; his card says "after the edit".
  const itayRow = page.locator(`[data-testid="assign-flow-review-row"][data-athlete-id="${itay.athleteId}"]`);
  await itayRow.getByTestId('assign-flow-athlete-peek').click();
  await page.getByTestId('assign-flow-athlete-edit').filter({ visible: true }).click();
  const layer = page.getByTestId('assign-edit-layer');
  await expect(layer).toBeVisible();
  await layer.getByTestId('bb-reps').filter({ visible: true }).first().locator('button').last().click();
  await layer.getByTestId('assign-edit-layer-save').click();
  await expect(layer).toBeHidden();
  await expect(page.getByTestId('assign-flow-peek')).toContainText('אחרי העריכה');
  await expect(page.getByTestId('assign-flow-review-status')).toContainText('אחד נערך');

  // Step 4: Tuesday for both, then the long-named athlete moves to Thursday.
  await page.getByTestId('assign-flow-continue-date').click();
  await expect(page.getByTestId('assign-flow-date')).toBeVisible();
  await page.locator(`[data-testid="assign-flow-day"][data-date="${TUE}"]`).click();
  const longRow = page.getByTestId('assign-flow-date-row').filter({ hasText: long.name.split(' ')[0] });
  // The tile code keeps its brackets whole ("THR 3×2K", never "THR 3×(2K").
  for (const chip of await page.getByTestId('assign-flow-new-chip').allInnerTexts()) {
    expect(balanced(chip), chip).toBe(true);
  }
  // Each tile shows its athlete's own version: 3×2K for the long-named athlete, 4×2K for Itay.
  await expect(longRow.getByTestId('assign-flow-new-chip')).toContainText('3×2K');
  await expect(page.getByTestId('assign-flow-date-row').filter({ hasText: itay.name.split(' ')[0] }).getByTestId('assign-flow-new-chip')).toContainText('4×2K');
  // 2026-11-03 owner bug: before "שיבוץ" the board showed no athlete's paces. A tile opens them, Itay's own version too,
  // above the day picker; "עריכה רק ל־" there opens his own editor at ספורטאים.
  await page.getByTestId('assign-flow-date-row').filter({ hasText: itay.name.split(' ')[0] }).getByTestId('assign-flow-new-chip').click();
  const sheet = page.getByTestId('assign-flow-move');
  await expect(sheet.getByTestId('assign-flow-move-paces')).toContainText('חלק עיקרי');
  await expect(sheet).toContainText(`הקצבים של ${itay.name}`);
  await sheet.getByTestId('assign-flow-move-edit').click();
  await expect(page.getByTestId('assign-edit-layer')).toBeVisible();
  await page.getByTestId('assign-edit-layer-save').click();
  await page.getByTestId('assign-flow-continue-date').click();
  await expect(page.getByTestId('assign-flow-date')).toBeVisible();
  await expect(page.getByTestId('assign-flow-date-row').filter({ hasText: itay.name.split(' ')[0] }).getByTestId('assign-flow-new-chip')).toContainText('4×2K');

  await longRow.getByTestId('assign-flow-new-chip').click();
  await page.locator(`[data-testid="assign-flow-move-day"][data-date="${THU}"]`).click();
  await expect(page.locator(`[data-testid="assign-flow-move-day"][data-date="${THU}"]`)).toHaveCount(0);

  await page.getByTestId('assign-flow-save').click();
  await expect(page.getByTestId('assign-flow-summary')).toBeVisible({ timeout: 20_000 });
  // The summary names every athlete in full (never "…").
  const names = page.getByTestId('assign-flow-summary-name');
  await expect(names).toHaveCount(2);
  await expect(names.filter({ hasText: long.name })).toHaveCount(1);
  for (const el of await names.all()) {
    expect(await el.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  }

  const saved = await weekAssignments();
  const forItay = saved.find((a) => a.athleteId === itay.athleteId);
  const forLong = saved.find((a) => a.athleteId === long.athleteId);
  expect(forItay?.scheduledDate.slice(0, 10)).toBe(TUE);
  expect(forLong?.scheduledDate.slice(0, 10)).toBe(THU);
  // Only Itay's copy has the extra rep; both carry this assign's notes.
  expect(reps(forItay)).toBe(4);
  expect(reps(forLong)).toBe(3);
  expect(forItay?.notes).toBe('QA coach note');
  expect(forLong?.notes).toBe('QA coach note');
  await expect(page.getByTestId('assign-flow-send-garmin')).toBeVisible();
  await page.getByTestId('assign-flow-back-board').click();
  await page.waitForURL(/\/planning\/assignments/);
});

test('a board "+" (one athlete, one day) saves from the editor', async ({ page }) => {
  test.setTimeout(120_000);
  const maya = athlete('maya');
  await page.goto(`/planning/assign?week=${WEEK}&template=${templateId}&athleteId=${maya.athleteId}&date=${WED}`);
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('assign-flow-step-2')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  await expect(page.getByTestId('assign-flow-for')).toContainText(maya.name);
  await expect(page.getByTestId('assign-flow-date')).toHaveCount(0);
  await page.getByTestId('assign-flow-next').filter({ visible: true }).click();
  await expect.poll(async () => (await weekAssignments()).map((a) => `${a.athleteId}@${a.scheduledDate.slice(0, 10)}`), { timeout: 20_000 })
    .toEqual([`${maya.athleteId}@${WED}`]);
});

test('"Edit for this workout" moves the day and names the athlete', async ({ page }, info) => {
  test.setTimeout(120_000);
  const maya = athlete('maya');
  const { headers, owner } = ctx();
  const made = await (await fetch(`${API_URL}/api/coach/workout-templates/${templateId}/assignments`, { method: 'POST', headers, body: JSON.stringify({ ...owner, scheduledDate: THU, athleteId: maya.athleteId }) })).json() as { items: Assignment[] };
  const id = made.items[0].assignedWorkoutId;
  // A push link: only the athlete's e-mail in the address, no name in the route state.
  await page.goto(`/workouts/scheduled/${id}?athleteEmail=${encodeURIComponent(maya.email)}`);
  await page.getByRole('button', { name: 'עריכה לאימון הזה' }).click();
  const picker = page.getByTestId('day-picker');
  await expect(picker).toBeVisible();
  if (info.project.name === 'phone') {
    const box = (await page.getByRole('dialog').last().boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  }
  await expect(page.getByTestId('customize-banner')).toContainText(maya.name);
  await picker.locator(`[role="radio"][data-date="${FRI}"]`).click();
  await page.getByRole('button', { name: 'שמירה עבור הספורטאי/ת' }).click();
  const notice = page.getByTestId('edit-notice');
  await expect(notice).toContainText(maya.name);
  await expect(notice).not.toContainText('@');
  await expect.poll(async () => (await weekAssignments()).find((a) => a.assignedWorkoutId === id)?.scheduledDate.slice(0, 10), { timeout: 15_000 }).toBe(FRI);
});
