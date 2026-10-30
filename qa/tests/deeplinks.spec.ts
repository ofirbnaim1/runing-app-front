import { test, expect, type Page } from '@playwright/test';
import { PageAudit } from './checks';
import { athlete, authFile, RUN_WITH_PLAN } from './qa-env';

// Every link a push notification opens (backend: PushNotificationService, AthleteWorkoutChangeNotifier,
// AthleteAwayNotifier, ScheduledNotificationJobs), opened cold by the person who gets that push. A push that
// lands on an error, a login or the wrong screen is the "חסר הקשר של ספורטאי/ת" bug of 2026-10-30. Read-only.

const NO_CONTEXT = /חסר הקשר|לא נמצא|אין הרשאה|Missing athlete context|Not found/;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

// A scheduled workout of Noa's: the planned run links to it.
async function scheduledIdOfNoa(page: Page) {
  await page.goto(`/workout/${RUN_WITH_PLAN}`);
  const link = page.locator('a[href*="/workouts/scheduled/"]').first();
  await link.waitFor({ timeout: 15_000 }).catch(() => undefined);
  const href = (await link.count()) ? await link.getAttribute('href') : null;
  return href?.match(/\/workouts\/scheduled\/([^/?#]+)/)?.[1] ?? null;
}

async function openPush(page: Page, audit: PageAudit, url: string, expectPath: RegExp) {
  await page.goto(url);
  await audit.settle();
  const landed = new URL(page.url());
  if (!expectPath.test(landed.pathname + landed.search)) audit.add('fail', 'push-link', `${url} landed on ${landed.pathname}${landed.search}`);
  const text = await page.locator('body').innerText();
  const bad = text.match(NO_CONTEXT);
  if (bad) audit.add('fail', 'push-link', `${url} shows "${bad[0]}"`);
  if (text.trim().length < 40) audit.add('fail', 'push-link', `${url} opened an empty screen`);
}

test.describe('athlete pushes', () => {
  test.use({ storageState: authFile('noa') });
  test('coach comment, new workout, plan change and reviewed run open the right screen', async ({ page }, info) => {
    const audit = new PageAudit(page, info, 'push-links-athlete');
    const scheduled = await scheduledIdOfNoa(page);
    if (!scheduled) audit.add('warn', 'push-link', 'no scheduled workout link on the planned run, the scheduled-workout pushes were not tried');
    await openPush(page, audit, `/workout/${RUN_WITH_PLAN}`, /^\/workout\//);
    if (scheduled) await openPush(page, audit, `/workouts/scheduled/${scheduled}`, /^\/workouts\/scheduled\//);
    // /week is the old address of the week; the app forwards it to /workouts on the same week.
    await openPush(page, audit, `/week?week=${today}`, /^\/(week|workouts)/);
    await openPush(page, audit, '/week', /^\/(week|workouts)/);
    const failures = await audit.finish();
    expect(failures, failures.map((f) => f.detail).join('\n')).toEqual([]);
  });
});

test.describe('coach pushes', () => {
  test.use({ storageState: authFile('coach') });
  test('athlete comment, completed workout, away days and the morning plan open the right screen', async ({ page, browser }, info) => {
    const audit = new PageAudit(page, info, 'push-links-coach');
    const noa = athlete('noa');
    const email = encodeURIComponent(noa.email);
    const athletePage = await browser.newPage({ storageState: authFile('noa') });
    const scheduled = await scheduledIdOfNoa(athletePage);
    await athletePage.close();

    await openPush(page, audit, `/workout/${RUN_WITH_PLAN}?athleteEmail=${email}`, /^\/workout\//);
    if (scheduled) await openPush(page, audit, `/workouts/scheduled/${scheduled}?athleteEmail=${email}`, /^\/workouts\/scheduled\//);
    await openPush(page, audit, `/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}`, /^\/planning\/athlete-view/);
    await openPush(page, audit, `/planning/day?date=${today}`, /^\/planning/);
    const failures = await audit.finish();
    expect(failures, failures.map((f) => f.detail).join('\n')).toEqual([]);
  });
});
