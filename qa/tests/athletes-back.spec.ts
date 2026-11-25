import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile, RUN_WITH_PLAN } from './qa-env';

// Back = one step (2026-11-01 owner bug): the athlete's peek was hard to close on the phone (only the handle), and
// every sheet or page opened from it (חיזוי, סטטוס, שיבוץ, the athlete page) came back to the bare list instead of
// the same peek. The athlete page's "שיבוץ אימון" closed onto the board. Only opens screens: nothing is saved.
test.use({ storageState: authFile('coach') });
test.describe.configure({ mode: 'serial' });

const noa = athlete('noa');

async function openPeek(page: Page) {
  await page.goto('/planning/athletes');
  await page.waitForLoadState('networkidle');
  await page.getByTestId('athletes-mobile').getByRole('button', { name: new RegExp(`^${noa.name}`) }).first().click();
  await expect(page.getByTestId('athlete-peek')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`[?&]peek=${noa.athleteId}`));
}
const peek = (page: Page) => page.getByTestId('athlete-peek');
async function expectPeekBack(page: Page) {
  await expect(peek(page)).toBeVisible({ timeout: 15_000 });
  await expect(peek(page)).toContainText(noa.name);
}

test('phone: the peek closes with its ✕ and every sheet or page opened from it comes back to it', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the peek is the phone roster');
  test.setTimeout(150_000);
  await openPeek(page);

  // The ✕ beside the name closes it (not only the handle).
  await page.getByTestId('athlete-peek-close').click();
  await expect(peek(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/[?&]peek=/);

  // חיזוי and סטטוס take the peek's place and give it back.
  await page.getByTestId('athletes-mobile').getByRole('button', { name: new RegExp(`^${noa.name}`) }).first().click();
  for (const action of ['חיזוי', 'סטטוס']) {
    await peek(page).getByRole('button', { name: action, exact: true }).click();
    await expect(peek(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expectPeekBack(page);
  }

  // שיבוץ: the one flow, and its "חזרה" returns to the same peek.
  await peek(page).getByRole('button', { name: 'שיבוץ', exact: true }).click();
  await expect(page).toHaveURL(/\/planning\/assign\?/);
  await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  await page.getByTestId('assign-flow-back').filter({ visible: true }).click();
  await expect(page).toHaveURL(new RegExp(`/planning/athletes\\?.*peek=${noa.athleteId}`));
  await expectPeekBack(page);

  // The athlete page: its back returns to the peek.
  await peek(page).getByRole('link', { name: 'פתיחת הספורטאי/ת' }).click();
  await expect(page).toHaveURL(/\/planning\/athlete-view\?/);
  await page.goBack();
  await expectPeekBack(page);
});

// Back landed on the club's first athlete (2026-11-05 owner bug, יניב קריספל): a workout opened from the conversations,
// the roster or a push had no athlete to return to, and the athlete page opened the first of the club when it had none.
test('a run opened from a push goes back to its own athlete, not to the first of the club', async ({ page }) => {
  await page.goto(`/workout/${RUN_WITH_PLAN}?athleteEmail=${encodeURIComponent(noa.email)}`);
  await expect(page.getByTestId('coach-athlete-identity')).toContainText(noa.name, { timeout: 20_000 });
  await page.getByRole('button', { name: /^חזרה/ }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/planning/athlete-view\\?athleteId=${noa.athleteId}`), { timeout: 15_000 });
});

test('the athlete page with no athlete in the link opens the roster, never a chosen athlete', async ({ page }) => {
  await page.goto('/planning/athlete-view');
  await expect(page).toHaveURL(/\/planning\/athletes(\?|$)/, { timeout: 15_000 });
});

test('a failed load keeps the athlete in the link instead of moving to the first of the club', async ({ page }) => {
  await page.route(/\/api\/coach\/athletes\?/, (route) => route.abort());
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}`);
  await expect(page.getByRole('alert').first()).toBeVisible({ timeout: 20_000 });
  await page.unroute(/\/api\/coach\/athletes\?/);
  await page.waitForTimeout(1_500);
  await expect(page).toHaveURL(new RegExp(`athleteId=${noa.athleteId}`));
});

// Back = one step, three more ways in (2026-11-05): the conversation list is mocked so the thread is there whatever
// ran before; the run behind it is the real seeded one. Only opens screens: nothing is saved.
const back = (page: Page) => page.getByRole('button', { name: /^חזרה/ }).filter({ visible: true }).first().click();
const pathOf = (page: Page) => () => new URL(page.url()).pathname;
const threadsBody = JSON.stringify({
  items: [{
    threadKey: `activity:${RUN_WITH_PLAN}`, kind: 'activity', workoutId: RUN_WITH_PLAN, athleteId: noa.athleteId, athleteEmail: noa.email,
    athleteName: noa.name, workoutTitle: 'INT', workoutDate: '2026-11-01', activityId: RUN_WITH_PLAN,
    lastMessage: { preview: 'שלום', authorRole: 'athlete', authorName: noa.name, createdAt: '2026-11-01T08:00:00Z' },
    lastActivityAt: '2026-11-01T08:00:00Z', commentCount: 1, unreadCount: 0,
  }],
});
const mockThreads = (page: Page, path: string) =>
  page.route((url) => url.pathname === path, (route) => route.fulfill({ contentType: 'application/json', body: threadsBody }));

test('a conversation → its run → the athlete: "חזרה" walks back one step at a time to the conversation', async ({ page }) => {
  test.setTimeout(90_000);
  await mockThreads(page, '/api/coach/conversations');
  await page.goto('/planning/conversations');
  await page.getByTestId('conversation-row').first().click();
  await page.locator('[data-testid="message-open-workout"], [data-testid="conversation-open-workout"]').filter({ visible: true }).first().click();
  await expect(page.getByTestId('coach-athlete-identity')).toContainText(noa.name, { timeout: 20_000 });

  await page.getByTestId('coach-athlete-identity').click();
  await expect.poll(pathOf(page), { timeout: 15_000 }).toBe('/planning/athlete-view');
  await back(page);
  await expect.poll(pathOf(page), { timeout: 15_000 }).toBe(`/workout/${RUN_WITH_PLAN}`);
  await expect(page.getByTestId('coach-athlete-identity')).toContainText(noa.name, { timeout: 20_000 });
  await back(page);
  await expect.poll(pathOf(page), { timeout: 15_000 }).toBe('/planning/conversations');
});

test('the race calculator opened from an athlete goes back to that athlete, not to Today', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}&tab=profile`);
  await page.locator('[data-testid="profile-section-chips"] [data-section="paces"]').click();
  // The card's own link: the computer's side menu has a link of the same name, with no athlete.
  await page.locator('a[href*="/planning/race-calculator?athleteId="]').filter({ visible: true }).first().click();
  await expect.poll(pathOf(page), { timeout: 15_000 }).toBe('/planning/race-calculator');
  // The route loads on demand: until its heading shows, the Back on screen is still the athlete page's own.
  await expect(page.getByRole('heading', { name: 'מחשבון תחרות' }).filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
  await back(page);
  await expect.poll(pathOf(page), { timeout: 15_000 }).toBe('/planning/athlete-view');
  expect(new URL(page.url()).searchParams.get('athleteId')).toBe(noa.athleteId);
});

test('forecast accuracy opened from You goes back to You, not to Today', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/me');
  await page.getByTestId('me-race-forecasts-row').click();
  await expect.poll(pathOf(page), { timeout: 15_000 }).toBe('/planning/race-forecasts');
  await expect(page.getByTestId('me-tools')).toHaveCount(0, { timeout: 20_000 });
  await back(page);
  await expect.poll(pathOf(page), { timeout: 15_000 }).toBe('/me');
});

test('an athlete opened from the Payments tab goes back to the Payments tab', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/planning/athletes?tab=payments');
  await page.getByTestId('payment-row').first().getByRole('link').first().click();
  await expect.poll(pathOf(page), { timeout: 15_000 }).toBe('/planning/athlete-view');
  await expect(page.getByTestId('payment-row')).toHaveCount(0, { timeout: 20_000 });
  await back(page);
  await expect.poll(pathOf(page), { timeout: 15_000 }).toBe('/planning/athletes');
  expect(new URL(page.url()).searchParams.get('tab')).toBe('payments');
});

test.describe('athlete', () => {
  test.use({ storageState: authFile('noa') });

  test('a run opened from Messages goes back to that conversation, not to Workouts', async ({ page }) => {
    test.setTimeout(90_000);
    await mockThreads(page, '/api/workout-threads/conversations');
    await page.goto('/messages');
    await page.getByTestId('message-row').first().click();
    await page.getByTestId('message-open-workout').filter({ visible: true }).first().click();
    await expect.poll(pathOf(page), { timeout: 15_000 }).toBe(`/workout/${RUN_WITH_PLAN}`);
    await expect(page.getByTestId('message-conversation')).toHaveCount(0, { timeout: 20_000 });
    await back(page);
    await expect.poll(pathOf(page), { timeout: 15_000 }).toBe('/messages');
    expect(new URL(page.url()).searchParams.get('thread')).toBe(`activity:${RUN_WITH_PLAN}`);
  });
});

test('the athlete page: "שיבוץ אימון" opens the flow, and "חזרה" returns to the same athlete page', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('link', { name: 'שיבוץ אימון' }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/planning\/assign\?/);
  expect(new URL(page.url()).searchParams.get('back')).toContain('/planning/athlete-view');
  await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
  await page.getByTestId('assign-flow-back').filter({ visible: true }).click();
  await expect(page).toHaveURL(new RegExp(`/planning/athlete-view\\?athleteId=${noa.athleteId}`), { timeout: 15_000 });
});

// The athlete card threw the coach out (2026-11-25 owner bug): a tab or a profile section erased where the coach came
// from, so "חזרה" opened the roster; עריכה and סטטוס moved to the roster and never came back; and a screen that failed
// showed the router's bare English page with no way back. Only opens screens: nothing is saved.
test('a tab or a profile section pressed on the athlete card keeps "חזרה" on the run it was opened from', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`/workout/${RUN_WITH_PLAN}?athleteEmail=${encodeURIComponent(noa.email)}`);
  await page.getByTestId('coach-athlete-identity').click({ timeout: 20_000 });
  await expect.poll(pathOf(page), { timeout: 15_000 }).toBe('/planning/athlete-view');
  await page.getByRole('tab', { name: 'פרופיל', exact: true }).filter({ visible: true }).first().click({ timeout: 20_000 });
  await expect(page).toHaveURL(/[?&]tab=profile/);
  await page.locator('[data-testid="profile-section-chips"] [data-section="details"]').click();
  await expect(page).toHaveURL(/[?&]section=details/);
  await back(page);
  await expect.poll(pathOf(page), { timeout: 15_000 }).toBe(`/workout/${RUN_WITH_PLAN}`);
});

for (const action of ['עריכה', 'סטטוס']) {
  test(`"${action}" in the athlete card's menu closes back on the same athlete and tab`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}&tab=profile&section=details`);
    const menu = () => page.getByTestId('athlete-actions-trigger').filter({ visible: true }).first();
    for (const close of ['cancel', 'escape']) {
      await menu().click({ timeout: 20_000 });
      await page.getByTestId('athlete-actions-menu').getByRole('menuitem', { name: action, exact: true }).click();
      await expect.poll(pathOf(page), { timeout: 15_000 }).toBe('/planning/athletes');
      const dialog = page.getByRole('dialog').filter({ visible: true }).last();
      await expect(dialog).toBeVisible({ timeout: 20_000 });
      if (close === 'cancel') await dialog.getByRole('button', { name: 'ביטול', exact: true }).click();
      else await page.keyboard.press('Escape');
      await expect.poll(pathOf(page), { timeout: 15_000 }).toBe('/planning/athlete-view');
      const params = new URL(page.url()).searchParams;
      expect([params.get('athleteId'), params.get('tab'), params.get('section')]).toEqual([noa.athleteId, 'profile', 'details']);
    }
  });
}

test('a screen that fails stays inside the app: Hebrew, with a retry and a way home', async ({ page }) => {
  // An address no screen answers is the simplest failure the router itself raises.
  await page.goto('/no-such-screen');
  await expect(page.getByTestId('screen-error')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('screen-error')).toContainText('המסך לא נפתח');
  await page.getByTestId('screen-error').getByRole('link', { name: 'בית' }).click();
  await expect(page.getByTestId('screen-error')).toHaveCount(0, { timeout: 20_000 });
});

// The crash behind it (2026-11-25): a finger leaves a chart's readout open, and changing the period then read a slot the
// shorter chart does not have, so the whole screen failed. One old run makes every range covered, so the charts stay.
for (const [from, to] of [['שבוע', 'חודש'], ['4 חודשים', 'חודש']]) {
  test(`ביצועים: a readout left open on a chart survives "${from}" -> "${to}"`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.route(/\/api\/workouts\?/, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      const runs = Array.isArray(body) ? body : body.items ?? body.workouts;
      const old = JSON.stringify({ ...runs[0], activityId: 'qa-old-run' }).replace(/20\d\d-\d\d-\d\d/g, '2026-06-03');
      runs.push(JSON.parse(old));
      await route.fulfill({ response, json: body });
    });
    await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(noa.athleteId)}&tab=performance`);
    const panel = page.getByTestId('athlete-performance');
    const period = (name: string) =>
      panel.getByRole('radio', { name, exact: true }).or(panel.getByRole('button', { name, exact: true })).or(panel.getByRole('tab', { name, exact: true })).first();
    await period(from).click({ timeout: 20_000 });
    const chart = panel.getByTestId('trends-cumulative').locator('svg').first();
    await chart.scrollIntoViewIfNeeded({ timeout: 20_000 });
    const box = (await chart.boundingBox())!;
    const readout = panel.getByTestId('trends-cumulative').getByTestId('progress-chart-readout');
    const touch = () => chart.dispatchEvent('pointermove', { clientX: box.x + box.width - 60, clientY: box.y + 60, pointerType: 'touch', bubbles: true });
    await touch();
    await expect(readout).toBeVisible();
    // A press that takes no focus, as Safari's buttons do.
    await period(to).evaluate((node) => (node as HTMLElement).click());
    await expect(panel).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('screen-error')).toHaveCount(0);
    await expect(readout).toHaveCount(0);
    // The new period's chart still answers.
    await touch();
    await expect(readout).toBeVisible();
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
}
