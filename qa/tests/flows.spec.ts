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
