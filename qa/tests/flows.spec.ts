import { test, expect, type Page } from '@playwright/test';
import { PageAudit } from './checks';
import { acquireChatLock, authFile, releaseChatLock, RUN_FOR_CHAT, RUN_WITH_PLAN } from './qa-env';

// Click flows: the bugs owners hit after a tap, a drag or a send, which a screen opened at rest never shows.
// They write only to the QA_ tables (chat messages), never to prod.

// This week's Wednesday, where the seed puts two of Noa's runs (a "multi-run day").
function seededWednesday() {
  const today = new Date();
  const sunday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay());
  const wednesday = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + 3);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${wednesday.getFullYear()}-${pad(wednesday.getMonth() + 1)}-${pad(wednesday.getDate())}`;
}

async function stripsHeight(page: Page) {
  const box = await page.getByTestId('route-data-strips').boundingBox();
  return box?.height ?? 0;
}

async function dragAcross(page: Page, from: number, to: number) {
  const box = (await page.getByTestId('route-data-strips').boundingBox())!;
  const y = box.y + box.height * 0.3;
  await page.mouse.move(box.x + box.width * from, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * ((from + to) / 2), y, { steps: 6 });
  await page.mouse.move(box.x + box.width * to, y, { steps: 6 });
  await page.mouse.up();
}

test.describe('athlete flows', () => {
  test.use({ storageState: authFile('noa') });

  // 2026-10-30 owner bug: after the first drag the scrubber stuck, and after a control change the chart vanished.
  test('run chart keeps working after drags and control changes', async ({ page }, info) => {
    const audit = new PageAudit(page, info, 'flow-run-chart');
    await page.goto(`/workout/${RUN_WITH_PLAN}`);
    await audit.settle();
    const strips = page.getByTestId('route-data-strips');
    await strips.scrollIntoViewIfNeeded();
    if (!(await stripsHeight(page))) audit.add('fail', 'chart', 'run chart strips not drawn');

    await dragAcross(page, 0.2, 0.4);
    const first = await page.getByTestId('route-data-readout').innerText();
    await dragAcross(page, 0.6, 0.8);
    const second = await page.getByTestId('route-data-readout').innerText();
    if (!first.trim()) audit.add('fail', 'chart', 'no readout after dragging the chart');
    else if (first === second) audit.add('fail', 'chart', `readout stuck after the second drag ("${first.slice(0, 60)}")`);

    // Every control on the row: the axis (km / time) and the tool (position / segment), then back.
    for (const group of [/ציר|axis/i, /כלי|tool/i]) {
      const control = page.getByRole('radiogroup', { name: group }).or(page.getByRole('group', { name: group })).first();
      const options = control.getByRole('radio').or(control.getByRole('button'));
      const count = await options.count();
      for (let i = count - 1; i >= 0; i--) {
        await options.nth(i).click();
        await page.waitForTimeout(250);
        if (!(await stripsHeight(page))) audit.add('fail', 'chart', `chart vanished after tapping "${await options.nth(i).innerText()}"`);
        await dragAcross(page, 0.3, 0.6);
        if (!(await stripsHeight(page))) audit.add('fail', 'chart', `chart vanished after dragging with "${await options.nth(i).innerText()}"`);
      }
    }
    await audit.run();
    const failures = await audit.finish();
    expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
  });

  // 2026-10-30 owner bugs: "3 workouts" in English on a multi-run day, and a double unplanned/Garmin tag.
  test('calendar day with two runs', async ({ page }, info) => {
    const audit = new PageAudit(page, info, 'flow-calendar-day');
    await page.goto('/workouts');
    await audit.settle();
    const day = seededWednesday();
    const cell = page.locator(`[data-testid="month-cell"][data-day="${day}"], [data-testid="week-day"][data-day="${day}"], [data-testid="agenda-day"][data-day="${day}"]`).first();
    if (await cell.count()) {
      await cell.scrollIntoViewIfNeeded();
      await cell.click();
      await audit.settle();
      const entries = page.getByTestId('calendar-day-entries');
      if (await entries.count()) {
        const text = await entries.first().innerText();
        if ((text.match(/לא מתוכנן/g) ?? []).length > 2) audit.add('warn', 'wording', `"לא מתוכנן" repeated on one day: ${text.replace(/\s+/g, ' ').slice(0, 120)}`);
      }
    } else {
      audit.add('warn', 'flow', `no calendar cell for ${day} on /workouts`);
    }
    await audit.run();
    const failures = await audit.finish();
    expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
  });

  // 2026-10-31 owner bug: the bottom nav moved while scrolling (home-screen app and Safari). The browser toolbar
  // makes the visual viewport a little taller than the fixed layout mid-scroll; the dock must not chase that gap.
  test('bottom nav stays put while the page scrolls', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'the dock exists on phones only');
    await page.addInitScript(() => {
      const real = window.visualViewport;
      if (!real) return;
      const toolbar = 60;
      const fake = new Proxy(real, {
        get(target, key) {
          if (key === 'height') return target.height + toolbar;
          const value = Reflect.get(target, key, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
      Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
    });
    await page.goto('/workouts');
    const nav = page.locator('nav[data-glass="nav-dock"]');
    await expect(nav).toBeVisible();
    const read = () => nav.evaluate((el) => ({ bottom: Math.round(el.getBoundingClientRect().bottom), transform: (el as HTMLElement).style.transform }));
    const start = await read();
    await page.mouse.move(195, 400);
    for (let step = 0; step < 6; step += 1) {
      await page.mouse.wheel(0, step < 3 ? 500 : -400);
      await page.waitForTimeout(250);
      const now = await read();
      expect(now.transform, `dock moved at scroll step ${step}`).toBe('');
      expect(Math.abs(now.bottom - start.bottom), `dock bottom drifted at scroll step ${step}`).toBeLessThanOrEqual(1);
    }
  });
});

// 2026-10-30 owner bug: the coach found the athlete's message late and saw a red "only the coach or athlete" error.
test.describe.serial('run chat both ways', () => {
  // One text per device run: phone and desktop run side by side on the same conversation.
  const stamp = Date.now();
  const textFor = (project: string) => `בדיקת QA ${project} ${stamp}`;
  test.beforeAll(async () => {
    test.setTimeout(200_000);
    await acquireChatLock();
  });
  test.afterAll(releaseChatLock);

  test.describe('athlete', () => {
    test.use({ storageState: authFile('noa') });
    test('athlete sends on the run', async ({ page }, info) => {
      const audit = new PageAudit(page, info, 'flow-chat-athlete');
      const message = textFor(info.project.name);
      await page.goto(`/workout/${RUN_FOR_CHAT}`);
      await audit.settle();
      const input = page.locator('textarea.g-composer-input').last();
      await input.scrollIntoViewIfNeeded();
      await input.fill(message);
      await input.locator('xpath=ancestor::form').locator('button[type="submit"]').click();
      await expect(page.getByTestId('comment-bubble').filter({ hasText: message })).toBeVisible({ timeout: 10_000 })
        .catch(() => audit.add('fail', 'chat', 'sent message never showed as a bubble'));
      await audit.run();
      const failures = await audit.finish();
      expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
    });
  });

  test.describe('coach', () => {
    test.use({ storageState: authFile('coach') });
    test('coach finds it and can answer', async ({ page }, info) => {
      const audit = new PageAudit(page, info, 'flow-chat-coach');
      const message = textFor(info.project.name);
      await page.goto('/planning/conversations');
      await audit.settle();
      const thread = page.getByText(message).first();
      if (!(await thread.count())) {
        audit.add('fail', 'chat', 'athlete message not listed in the coach conversations');
      } else {
        await thread.click();
        await audit.settle();
        const reply = `תשובת מאמן ${info.project.name} ${Date.now()}`;
        const input = page.locator('textarea.g-composer-input').last();
        await input.fill(reply);
        await input.locator('xpath=ancestor::form').locator('button[type="submit"]').click();
        await page.waitForTimeout(1500);
        const denied = page.getByText('אין הרשאה לכתוב בשיחה הזו');
        if (await denied.count()) audit.add('fail', 'chat', 'coach reply refused: "אין הרשאה לכתוב בשיחה הזו"');
        await expect(page.getByTestId('comment-bubble').filter({ hasText: reply })).toBeVisible({ timeout: 10_000 })
          .catch(() => audit.add('fail', 'chat', 'coach reply never showed as a bubble'));
      }
      await audit.run();
      const failures = await audit.finish();
      expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
    });
  });
});

test.describe('coach library flows', () => {
  test.use({ storageState: authFile('coach') });

  // 2026-10-31 owner bug: leaving the Library mid-edit (to the assign flow, another tab, back) lost the workout.
  // A Library workout opens the assign flow at עריכה (2026-10-31); leaving the flow mid-edit keeps its change too.
  // Nothing is saved here: the change stays a draft in this tab, and only "שיבוץ" would save it.
  test('a workout left mid-edit opens again with its change', async ({ page }, info) => {
    const audit = new PageAudit(page, info, 'flow-library-draft');
    await page.goto('/planning/templates');
    await audit.settle();
    await page.getByTestId('lr-type-intervals').click();
    await page.getByTestId('lr-row').first().click();
    await expect(page.getByTestId('assign-flow-step-2')).toHaveAttribute('aria-current', 'step', { timeout: 20_000 });
    const code = page.getByTestId('assign-flow-code');
    await code.waitFor();
    // 2026-10-31: the structure strip read "4:33 דק'/ק"מ/ק"מ", the per-km unit twice.
    const strip = `${await page.getByTestId('structure-strip').first().getAttribute('aria-label')} ${await page.getByTestId('assign-flow').innerText()}`;
    if (/ק["״]מ\/ק["״]מ/.test(strip)) audit.add('fail', 'library', 'the structure strip repeats the per-km unit after the pace');
    const before = await code.innerText();
    await page.getByTestId('assign-flow-edit-step').getByTestId('bb-reps').filter({ visible: true }).first().locator('button').last().click();
    await expect(code).not.toHaveText(before, { timeout: 5_000 }).catch(() => undefined);
    const changed = await code.innerText();
    if (changed === before) audit.add('fail', 'library', `the reps "+" did not change the workout (${before})`);

    await page.goto('/planning/assignments');
    await audit.settle();
    await page.goBack();
    await audit.settle();
    const after = await page.getByTestId('assign-flow-code').innerText({ timeout: 10_000 }).catch(() => '');
    if (after !== changed) audit.add('fail', 'library', `left mid-edit, the workout came back as "${after || 'nothing'}" instead of "${changed}"`);
    await audit.run();
    const failures = await audit.finish();
    expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
  });

  // 2026-10-31: the שיבוץ tab is gone; an old link without a workout opens the one assign flow at בחירה.
  test('an old assign link opens the assign flow at בחירה', async ({ page }, info) => {
    const audit = new PageAudit(page, info, 'flow-assign-old-link');
    await page.goto('/planning/assign?week=2026-11-01');
    await expect(page.getByTestId('assign-flow-step-1')).toHaveAttribute('aria-current', 'step');
    await audit.settle();
    if (await page.getByRole('link', { name: 'שיבוץ', exact: true }).count()) audit.add('fail', 'nav', 'the "שיבוץ" nav item is still there');
    await audit.run();
    const failures = await audit.finish();
    expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
  });
});
