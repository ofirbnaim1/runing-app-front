import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, devices, type Browser, type Page, type TestInfo } from '@playwright/test';
import { PageAudit } from './checks';
import { athlete, authFile } from './qa-env';

// The whole life of one workout, across both people (owner's question, 2026-10-30): the coach assigns a key
// session → the athlete sees it → she runs it (a FIT file through the real ingest and auto-link) → she sees "בוצע"
// and planned vs actual → the coach finds it "לבדיקה", marks "נבדק" → the athlete sees "נבדק".
// Only Dana (seed key "chain") takes part: she has no seeded plan, so the rest of the QA screens never move.
// QA_ tables only: the run goes in through qa-seed-run, which refuses any non-QA table.

test.use({ storageState: authFile('coach') });

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const BACK_DIR = process.env.QA_BACK_DIR ?? path.resolve(import.meta.dirname, '../../../qa-agent-back');
const FIT = path.join(BACK_DIR, 'docs', 'FIT_FILES_EXAMPLES', 'as_steps.fit');

const step = (stepKey: string, stepType: string, durationKind: string, durationValue: number | null, durationUnit: string, plannedNotes = '') =>
  ({ stepKey, stepType, advancementType: stepType === 'repeat' ? '' : 'automatic', durationKind, durationValue, durationUnit, plannedNotes, children: [] as unknown[] });

// The seeded interval session (as_steps.fit was recorded against it), so planned vs actual has real reps to grade.
const STEPS = [
  step('w', 'warmup', 'time', 20, 'minutes'),
  { ...step('r', 'repeat', '', null, ''), repeatCount: 5, children: [step('r1', 'run', 'distance', 1, 'km', '4:10'), step('r2', 'recover', 'time', 90, 's')] },
  step('c', 'cooldown', 'time', 10, 'minutes'),
];

function coachApi() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  const read = (name: string) => items.find((item) => item.name === name)?.value ?? '';
  const headers = { Authorization: `Bearer ${read('runcompare_access_token')}`, 'Content-Type': 'application/json' };
  const owner = { clubId: read('runcompare_planning_club_id'), coachEmail: read('runcompare_planning_coach_email') };
  const call = async <T>(method: string, route: string, body?: unknown): Promise<T> => {
    const response = await fetch(`${API_URL}${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${route}: ${response.status} ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : null) as T;
  };
  return { call, owner };
}

const seedRun = (args: string[]) => execFileSync('python', ['-I', path.join(BACK_DIR, 'scripts', 'qa', 'run_qa_backend.py'), 'qa-seed-run', ...args],
  { cwd: BACK_DIR, stdio: 'pipe', timeout: 180_000 });

type Call = ReturnType<typeof coachApi>['call'];

/** Earlier chain workouts of the day are cancelled and every run of Dana's day is reviewed, except today's (unreviewed). */
async function cleanDay(call: Call, owner: { clubId: string; coachEmail: string }, dana: { athleteId: string; email: string }, day: string, activityId: string) {
  const list = await call<{ items: { assignedWorkoutId: string; name?: string; athleteId?: string; status?: string }[] }>(
    'GET', `/api/coach/assignments?${new URLSearchParams({ clubId: owner.clubId, dateFrom: day, dateTo: day })}`);
  for (const item of list.items.filter((each) => (each.name ?? '').startsWith('QA chain ') && each.status !== 'cancelled')) {
    await call('POST', `/api/coach/assignments/${item.assignedWorkoutId}/cancel`, owner).catch(() => null);
  }
  const report = await call<{ athletes: { athleteId: string; workouts: { activityId?: string | null }[]; unplannedRuns: { activityId: string }[] }[] }>(
    'GET', `/api/coach/day-report?date=${day}`);
  const runs = report.athletes.filter((each) => each.athleteId === dana.athleteId)
    .flatMap((each) => [...each.workouts.map((w) => w.activityId), ...each.unplannedRuns.map((r) => r.activityId)])
    .filter((id): id is string => Boolean(id) && id !== activityId);
  for (const id of new Set(runs)) {
    await call('POST', '/api/coach/workout-reviewed', { athleteEmail: dana.email, kind: 'activity', id, reviewed: true }).catch(() => null);
  }
  await call('POST', '/api/coach/workout-reviewed', { athleteEmail: dana.email, kind: 'activity', id: activityId, reviewed: false }).catch(() => null);
}

const israelDate = (date: Date) => date.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

async function phonePage(browser: Browser, who: string, baseURL: string | undefined) {
  const context = await browser.newContext({
    ...devices['iPhone 15'], viewport: { width: 390, height: 844 },
    baseURL, storageState: authFile(who), locale: 'he-IL', timezoneId: 'Asia/Jerusalem',
  });
  return context.newPage();
}

/** Opens a screen with an audit (server errors, NaN, English leaks, RTL) and returns it for checks. */
async function open(page: Page, info: TestInfo, name: string, url: string) {
  const audit = new PageAudit(page, info, name);
  await page.goto(url);
  await audit.settle();
  await audit.run();
  await page.screenshot({ path: path.resolve(import.meta.dirname, `../results/${name}.png`), fullPage: true });
  return audit;
}

test('full chain: coach assigns → athlete sees → runs → coach reviews → athlete sees "נבדק"', async ({ browser, page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one chain per run (it writes): the coach on a desktop, the athlete on a phone');
  test.setTimeout(420_000);
  const dana = athlete('chain');
  const { call, owner } = coachApi();
  const audits: PageAudit[] = [];
  const findings: string[] = [];
  const check = (ok: boolean, detail: string) => { if (!ok) findings.push(detail); };
  const began = Date.now();
  const mark = (label: string) => console.log(`[chain] ${label} +${Math.round((Date.now() - began) / 1000)}s`);

  // 1. Coach: a key session today, named uniquely so the run links to this one only.
  const start = new Date(Date.now() - 2 * 3600_000);
  const day = israelDate(start);
  const name = `QA chain ${Date.now().toString(36)}`;
  // One run per day (a rerun overwrites it), so Dana's day stays one workout and one run.
  const activityId = `99${day.replaceAll('-', '').slice(2)}`;
  await cleanDay(call, owner, dana, day, activityId);
  const planned = await call<{ plannedWorkoutId?: string; id?: string }>('POST', '/api/coach/planned-workouts', {
    name, notes: '', workoutType: 'intervals', status: 'active', steps: STEPS,
  });
  const plannedWorkoutId = planned.plannedWorkoutId ?? planned.id!;
  await call('POST', `/api/coach/planned-workouts/${plannedWorkoutId}/assignments`, {
    ...owner, scheduledDate: day, athleteIds: [dana.athleteId], isKeySession: true,
  });
  const list = await call<{ items: { assignedWorkoutId: string; name?: string; athleteId?: string; status?: string }[] }>(
    'GET', `/api/coach/assignments?${new URLSearchParams({ clubId: owner.clubId, dateFrom: day, dateTo: day })}`);
  const assignment = list.items.find((item) => item.name === name);
  expect(assignment, `the new assignment "${name}" is not in the coach's list for ${day}`).toBeTruthy();
  const assignedWorkoutId = assignment!.assignedWorkoutId;
  // The coach's "send to Garmin": a Garmin athlete sees only what reached her watch. QA cannot reach Garmin, so
  // qa-seed-run --sent-only leaves exactly what a real send leaves (the watch link, delivery "sent").
  seedRun(['--athlete', dana.email, '--garmin-user', 'qa-garmin-chain', '--sent-only', '--plan-name', name, '--plan-date', day, '--athlete-id', dana.athleteId]);

  mark('assigned');
  // 2. Athlete: today's workout is on her phone, with its reps and target pace.
  const phone = await phonePage(browser, 'chain', info.project.use.baseURL);
  let audit = await open(phone, info, 'chain-athlete-scheduled', `/workouts/scheduled/${encodeURIComponent(assignedWorkoutId)}`);
  audits.push(audit);
  const scheduled = await phone.locator('body').innerText();
  check(/4:10/.test(scheduled), 'the athlete\'s scheduled workout does not show the 4:10 target pace');
  check(/5\s*[×x]/.test(scheduled), 'the athlete\'s scheduled workout does not show the 5× repeat');
  check(!/בוצע/.test(await phone.getByTestId('run-date-status').innerText({ timeout: 2000 }).catch(() => '')), 'the workout reads "בוצע" before any run');
  audit = await open(phone, info, 'chain-athlete-home', '/');
  audits.push(audit);
  check((await phone.locator('body').innerText()).includes('4:10') || (await phone.locator('body').innerText()).includes(name),
    'today\'s workout is not on the athlete\'s home screen');

  mark('athlete saw it');
  // 3. The run: a real FIT file through the Garmin ingest and the auto-link, on the QA tables only.
  seedRun([
    '--athlete', dana.email, '--garmin-user', 'qa-garmin-chain', '--file', FIT,
    '--start', start.toISOString().replace(/\.\d{3}Z$/, 'Z'), '--activity-id', activityId, '--name', '',
    '--plan-name', name, '--plan-date', day, '--athlete-id', dana.athleteId,
  ]);

  mark('run ingested');
  // 4. Athlete: the run reads "בוצע" with planned vs actual, and no "נבדק" yet.
  audit = await open(phone, info, 'chain-athlete-run', `/workout/${activityId}`);
  audits.push(audit);
  await expect(phone.getByTestId('run-date-status')).toContainText('בוצע');
  check(await phone.getByText('ציון האימון').count() > 0, 'the athlete\'s run has no planned-vs-actual score ("ציון האימון")');
  check(await phone.getByTestId('reviewed-mark').count() === 0, 'the run shows "נבדק" before the coach reviewed it');

  mark('athlete saw done');
  // 5. Coach: the done key session waits "לבדיקה" on Home and on the run; marking it clears it from Home.
  audit = await open(page, info, 'chain-coach-home', '/');
  audits.push(audit);
  const needsYou = page.getByRole('group', { name: 'צריכים אותך' }).or(page.locator('[aria-keyshortcuts="J K E"]'));
  // Dana's row can stay for other reasons (race forecast, pace off target); the review chip is what "נבדק" clears.
  const danaReview = () => needsYou.first().locator('li').filter({ hasText: dana.name }).filter({ hasText: 'לבדיקה' }).count();
  check(await danaReview() > 0, 'the coach\'s Home does not list Dana\'s done key session for review');
  audit = await open(page, info, 'chain-coach-run', `/workout/${activityId}?athleteEmail=${encodeURIComponent(dana.email)}`);
  audits.push(audit);
  await expect(page.getByTestId('run-date-status')).toContainText('ממתין לבדיקה');
  const saved = page.waitForResponse((response) => response.url().includes('/api/coach/workout-reviewed'));
  await page.getByTestId('mark-reviewed').click();
  const reviewResponse = await saved;
  check(reviewResponse.ok(), `"נבדק" did not save: ${reviewResponse.status()} ${(await reviewResponse.text()).slice(0, 200)}`);
  console.log(`[chain] reviewed ${reviewResponse.status()} ${await reviewResponse.text()}`);
  await expect(page.getByTestId('mark-reviewed')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await audit.settle();
  await expect(page.getByTestId('run-date-status')).toContainText('נבדק');
  await page.goto('/');
  await audit.settle();
  await page.screenshot({ path: path.resolve(import.meta.dirname, '../results/chain-coach-home-after.png'), fullPage: true });
  check(await danaReview() === 0, 'Dana\'s run stays "לבדיקה" on the coach\'s Home after "נבדק"');

  mark('coach reviewed');
  // 6. Athlete: "נבדק" beside "בוצע".
  await phone.reload();
  await phone.waitForLoadState('networkidle');
  await expect(phone.getByTestId('reviewed-mark')).toBeVisible();

  for (const each of audits) {
    findings.push(...(await each.finish()).map((f) => `${f.rule}: ${f.detail}`));
  }
  await phone.context().close();
  expect(findings, findings.join('\n')).toEqual([]);
});
