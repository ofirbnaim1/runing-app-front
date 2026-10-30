import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { PageAudit } from './checks';
import { acquireChatLock, athlete, authFile, releaseChatLock, RUN_FOR_CHAT, seed } from './qa-env';

// Whole journeys across two people: what one side does must reach the other side's screen.
// Everything writes only to the QA_ tables. Maya has no Garmin and no push subscription, so nothing leaves the QA backend.

const BACKEND_LOG = process.env.QA_BACKEND_LOG ?? path.resolve(import.meta.dirname, '../../../qa-agent-back/.qa/backend.log');
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Next week's Sunday: always in the future, and the week navigation of the assign flow reaches it with one tap.
// Phone and desktop run side by side, so each takes its own weekday and never touches the other's cell.
function nextWeekDay(offset: number) {
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() + 7 + offset);
}

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const E2E_NAME = /^(QA e2e |EASY·40m·~7\.3KM$)/;

function coachStorage() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  return (name: string) => items.find((item) => item.name === name)?.value ?? '';
}

/** Cancels every live e2e workout from today on (both projects, and leftovers of earlier runs). QA backend only. */
async function cancelE2eWorkouts() {
  const read = coachStorage();
  const headers = { Authorization: `Bearer ${read('runcompare_access_token')}`, 'Content-Type': 'application/json' };
  const owner = { clubId: read('runcompare_planning_club_id'), coachEmail: read('runcompare_planning_coach_email') };
  const query = new URLSearchParams({ clubId: owner.clubId, dateFrom: iso(new Date()), dateTo: iso(nextWeekDay(6)) });
  const list = await fetch(`${API_URL}/api/coach/assignments?${query}`, { headers });
  if (!list.ok) throw new Error(`list ${list.status}`);
  const body = await list.json() as { items: { assignedWorkoutId: string; name?: string; status?: string }[] };
  const mine = body.items.filter((item) => E2E_NAME.test(item.name ?? '') && item.status !== 'cancelled');
  for (const item of mine) {
    const response = await fetch(`${API_URL}/api/coach/assignments/${item.assignedWorkoutId}/cancel`, { method: 'POST', headers, body: JSON.stringify(owner) });
    if (!response.ok) throw new Error(`cancel ${response.status}`);
  }
  // The desktop builder saves its workout to the Library: left there, it takes the phone's cell in the easy family.
  const templates = await fetch(`${API_URL}/api/coach/workout-templates?clubId=${encodeURIComponent(owner.clubId)}`, { headers });
  if (!templates.ok) throw new Error(`templates ${templates.status}`);
  const library = await templates.json() as { items: { templateId: string; name?: string }[] };
  for (const item of library.items.filter((template) => (template.name ?? '').startsWith('QA e2e '))) {
    const owned = new URLSearchParams(owner);
    const response = await fetch(`${API_URL}/api/coach/workout-templates/${item.templateId}?${owned}`, { method: 'DELETE', headers });
    if (!response.ok) throw new Error(`delete template ${response.status}`);
  }
  return mine.length;
}

const failText = (failures: { rule: string; detail: string }[]) => failures.map((f) => `${f.rule}: ${f.detail}`).join('\n');

async function finishAudit(audit: PageAudit) {
  await audit.run();
  const failures = await audit.finish();
  expect(failures, failText(failures)).toEqual([]);
}

test.describe.serial('assign workout end to end', () => {
  const stamp = Date.now();
  // Desktop builds a uniquely named workout. The phone sheet has no name field, so it assigns the 40m easy run and
  // matches it by code; the two projects use different workouts and days so they never share a cell.
  const nameFor = (project: string) => (project === 'phone' ? 'EASY·40m·~7.3KM' : `QA e2e ${project} ${stamp}`);
  const dayOffsetFor = (project: string) => (project === 'phone' ? 2 : 3);
  const maya = athlete('maya');

  // Idempotent across reruns: every e2e workout of next week is cancelled again at the end, through the QA API.
  // The screen cleanup cancelled one row only, and the leftovers read as a 54 km week for the new athlete (round 2b).
  // One project at a time (the shared QA lock): the desktop's Library workout fills the phone's 40m cell while it exists.
  test.beforeAll(async () => {
    await acquireChatLock();
    await cancelE2eWorkouts().catch(() => 0);
  });
  test.afterAll(async ({}, info) => {
    try {
      const cancelled = await cancelE2eWorkouts();
      info.annotations.push({ type: 'cleanup', description: `cancelled ${cancelled} e2e workouts` });
    } catch (error) {
      info.annotations.push({ type: 'cleanup', description: `could not cancel the e2e workouts: ${String(error).slice(0, 150)}` });
    } finally {
      releaseChatLock();
    }
  });

  test.describe('coach', () => {
    test.use({ storageState: authFile('coach') });
    test('coach schedules a workout for Maya', async ({ page }, info) => {
      const audit = new PageAudit(page, info, 'e2e-assign-coach');
      const name = nameFor(info.project.name);
      const phone = info.project.name === 'phone';
      await page.goto('/planning/assign');
      await audit.settle();

      // Step 1: a catalog card opens the library builder; a unique name makes the result findable later.
      await page.getByText('קל', { exact: true }).first().click();
      await page.getByText('ריצה קלה לפי זמן').first().click();
      if (phone) {
        await page.getByTestId('family-cell').nth(2).click();
        await page.getByRole('button', { name: 'המשך', exact: true }).click();
      } else {
        const builder = page.getByRole('dialog');
        await builder.locator('input').first().fill(name);
        await builder.getByRole('button', { name: 'שמירה והמשך' }).click();
      }

      // Step 2: only Maya. Every other seeded athlete is unchecked: the new athlete was left in once, and the
      // leftover runs read as a 54 km "proposal" for him (round 2b).
      const mayaBox = page.getByRole('checkbox', { name: maya.name });
      await mayaBox.waitFor({ timeout: 15_000 });
      for (const other of seed.athletes.filter((item) => item.key !== 'maya')) {
        const box = page.getByRole('checkbox', { name: other.name });
        if (await box.count()) await box.uncheck();
      }
      if (!(await mayaBox.isChecked())) audit.add('fail', 'assign', 'Maya is not selected in step 2');
      await page.getByTestId('assign-flow-continue-date').click();

      // Step 3: next week, one weekday, save.
      await page.getByTestId('assign-flow-date').waitFor();
      await page.getByRole('button', { name: 'השבוע הבא' }).first().click();
      await page.getByTestId('assign-flow-day').nth(dayOffsetFor(info.project.name)).click();
      const save = page.getByTestId('assign-flow-save');
      await save.scrollIntoViewIfNeeded();
      await expect(save).toBeEnabled();
      await save.click();
      // After saving the flow returns to step 1 with a confirmation; a broken save leaves step 3 and shows an error.
      await expect(page.getByText(/שובץ/).first()).toBeVisible({ timeout: 10_000 })
        .catch(() => audit.add('fail', 'assign', 'no "scheduled" confirmation after saving the assignment'));
      await finishAudit(audit);
    });
  });

  test.describe('athlete', () => {
    test.use({ storageState: authFile('maya') });
    test('Maya sees it on the date', async ({ page }, info) => {
      const audit = new PageAudit(page, info, 'e2e-assign-athlete');
      const name = nameFor(info.project.name);
      const day = iso(nextWeekDay(dayOffsetFor(info.project.name)));
      await page.goto('/workouts');
      await audit.settle();
      const entry = page.locator(`[data-testid="agenda-day"][data-agenda-day="${day}"]`).first();
      await expect(entry).toBeVisible({ timeout: 15_000 }).catch(() => audit.add('fail', 'assign', `no calendar day ${day} on /workouts`));
      const text = await entry.innerText().catch(() => '');
      if (!text.includes(name)) audit.add('fail', 'assign', `"${name}" missing on ${day} in Maya's calendar: ${text.replace(/\s+/g, ' ').slice(0, 120)}`);
      await audit.run();
      const failuresCalendar = await audit.finish();
      expect(failuresCalendar, failText(failuresCalendar)).toEqual([]);

      // Home shows the next days' plan too; the workout is 7+ days out so it may not be there, which is not a bug.
      const home = new PageAudit(page, info, 'e2e-assign-athlete-home');
      await page.goto('/dashboard');
      await home.settle();
      await finishAudit(home);
    });
  });
});

// 2026-10-30 owner report: the coach found the athlete's message late. Every message must raise an in-app signal.
test.describe.serial('messages notify the other side', () => {
  const stamp = Date.now();
  const athleteText = (project: string) => `הודעת QA ${project} ${stamp}`;
  const coachText = (project: string) => `מענה מאמן QA ${project} ${stamp}`;
  const unreadRow = (page: Page) => page.locator('[data-testid="conversation-row"][data-unread="true"]');
  let logOffset = 0;
  // Phone and desktop write to the same run thread; run side by side, one message was missing from the coach's
  // view (see report). The chat lock makes every chat test take turns so each journey is checked on its own.
  test.beforeAll(async () => {
    test.setTimeout(200_000);
    await acquireChatLock();
    logOffset = fs.existsSync(BACKEND_LOG) ? fs.statSync(BACKEND_LOG).size : 0;
  });
  test.afterAll(releaseChatLock);

  async function send(page: Page, text: string) {
    const input = page.locator('textarea.g-composer-input').last();
    await input.scrollIntoViewIfNeeded();
    await input.fill(text);
    await input.locator('xpath=ancestor::form').locator('button[type="submit"]').click();
    await expect(page.getByTestId('comment-bubble').filter({ hasText: text })).toBeVisible({ timeout: 10_000 });
  }

  test.describe('athlete sends', () => {
    test.use({ storageState: authFile('noa') });
    test('Noa writes on a run', async ({ page }, info) => {
      const audit = new PageAudit(page, info, 'e2e-msg-athlete-send');
      await page.goto(`/workout/${RUN_FOR_CHAT}`);
      await audit.settle();
      await send(page, athleteText(info.project.name)).catch(() => audit.add('fail', 'chat', 'sent message never showed as a bubble'));
      await finishAudit(audit);
    });
  });

  test.describe('coach gets the signal', () => {
    test.use({ storageState: authFile('coach') });
    test('coach is told without searching, then replies', async ({ page }, info) => {
      const audit = new PageAudit(page, info, 'e2e-msg-coach');
      const text = athleteText(info.project.name);
      // The coach lands on Today; a signal must be visible there or on the nav, before opening any list.
      await page.goto('/planning');
      await audit.settle();
      // The "שיחות" chip in the Today top bar carries the unread count (the coach rail has no badge).
      const chip = page.locator('a[aria-label*="שיחות"][aria-label*="שלא נקראו"]:visible, a[aria-label*="Conversations"][aria-label*="unread"]:visible');
      if (!(await chip.count())) {
        const hasText = (await page.getByText(text).count()) > 0;
        audit.add('fail', 'notify', `coach Today shows no unread conversations count after the athlete wrote${hasText ? '' : ' (and not the message either)'}`);
      }

      // The conversations list: unread row first, with the message in it.
      await page.goto('/planning/conversations');
      await audit.settle();
      if (!(await unreadRow(page).count())) audit.add('fail', 'notify', 'no unread conversation row after the athlete wrote');
      const thread = page.getByTestId('conversation-row').filter({ hasText: 'נועה' }).first();
      if (!(await thread.count())) {
        audit.add('fail', 'notify', 'Noa\'s conversation is not listed for the coach');
      } else {
        await thread.click();
        await audit.settle();
        await expect(page.getByTestId('comment-bubble').filter({ hasText: text })).toBeVisible({ timeout: 10_000 })
          .catch(() => audit.add('fail', 'notify', `athlete message "${text}" not shown in the coach thread`));
        await send(page, coachText(info.project.name)).catch(() => audit.add('fail', 'chat', 'coach reply never showed as a bubble'));
        if (await page.getByText('אין הרשאה לכתוב בשיחה הזו').count()) audit.add('fail', 'chat', 'coach reply refused: "אין הרשאה לכתוב בשיחה הזו"');
      }
      await finishAudit(audit);
    });
  });

  test.describe('athlete gets the signal', () => {
    test.use({ storageState: authFile('noa') });
    test('Noa sees an unread badge on Messages and the reply', async ({ page }, info) => {
      const audit = new PageAudit(page, info, 'e2e-msg-athlete-receive');
      const reply = coachText(info.project.name);
      await page.goto('/dashboard');
      await audit.settle();
      const badge = page.locator('a[aria-label*="שלא נקראו"]:visible').first();
      await expect(badge).toBeVisible({ timeout: 10_000 }).catch(() => audit.add('fail', 'notify', 'no unread badge on the athlete Messages tab after the coach replied'));
      await page.goto('/messages');
      await audit.settle();
      await expect(page.getByText(reply).first()).toBeVisible({ timeout: 10_000 })
        .catch(() => audit.add('fail', 'notify', `coach reply "${reply}" not in the athlete Messages list`));

      // Pushes are not sent (no subscriptions); report if the backend still tried, as a pointer for the owner.
      if (fs.existsSync(BACKEND_LOG)) {
        const log = fs.readFileSync(BACKEND_LOG, 'utf-8').slice(logOffset);
        const pushLines = log.split('\n').filter((line) => /Web Push/i.test(line));
        if (pushLines.length) info.annotations.push({ type: 'push-attempt', description: pushLines.slice(0, 3).map((l) => l.trim().slice(0, 160)).join(' | ') });
      }
      await finishAudit(audit);
    });
  });
});
