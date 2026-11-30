import { test, expect, type Page } from '@playwright/test';
import { PageAudit } from './checks';
import { acquireChatLock, athlete, authFile, releaseChatLock, RUN_FOR_CHAT, RUN_WITH_PLAN } from './qa-env';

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

  // 2026-11-30 owner ask: values at the side of every strip, x values and the axis name under every strip,
  // distance and position as the defaults.
  test('run chart shows values and the axis name under every strip', async ({ page }) => {
    await page.goto(`/workout/${RUN_WITH_PLAN}`);
    const strips = page.getByTestId('route-data-strips');
    await strips.scrollIntoViewIfNeeded();
    await expect(page.getByRole('radiogroup', { name: /ציר|axis/i }).getByRole('radio', { name: 'מרחק' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('radiogroup', { name: /כלי|tool/i }).getByRole('radio', { name: 'מיקום' })).toHaveAttribute('aria-checked', 'true');
    const svgs = strips.locator('svg.block.w-full');
    const count = await svgs.count();
    expect(count).toBeGreaterThan(1);
    for (let i = 0; i < count; i++) {
      const svg = svgs.nth(i);
      expect(await svg.getByTestId('route-data-y-tick').count(), `strip ${i}: side values`).toBeGreaterThanOrEqual(2);
      await expect(svg.getByTestId('route-data-x-name'), `strip ${i}: axis name`).toHaveText('מרחק (ק"מ)');
    }
    await page.getByRole('radiogroup', { name: /ציר|axis/i }).getByRole('radio', { name: 'זמן' }).click();
    await expect(svgs.first().getByTestId('route-data-x-name')).toHaveText('זמן');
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
  // 2026-10-31 owner bug (Add-goal sheet): some buttons felt dead, a pick jumped to the next row, and now and then
  // the sheet threw the person out. The sheet drags closed only by its handle; a row folds only by its header.
  test('add-goal sheet: taps land, rows stay open, only the handle closes it', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'the bottom sheet exists on phones only');
    const audit = new PageAudit(page, info, 'flow-add-goal-sheet');
    await page.goto('/me');
    await audit.settle();
    await page.getByTestId('me-edit-goals').click();
    await expect(page.getByTestId('goals-manage-sheet')).toBeVisible();
    await page.getByTestId('goals-manage-add').click();
    const sheet = page.getByTestId('calendar-event-dialog');
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(600); // vaul ignores drags during its 500 ms opening animation

    // Name: typing stays in the field.
    const name = sheet.getByTestId('calendar-event-name').getByRole('textbox');
    await name.fill('מרוץ בדיקה');
    await expect(name).toHaveValue('מרוץ בדיקה');

    // Race day: picking a day keeps the calendar open (nothing moves under the finger).
    await sheet.getByRole('button', { name: /יום המרוץ/ }).click();
    const grid = sheet.getByRole('grid');
    await expect(grid).toBeVisible();
    await grid.locator('button.g-cal-day:not([disabled])').last().click();
    await page.waitForTimeout(250);
    if (!(await grid.isVisible())) audit.add('fail', 'sheet', 'the calendar folded by itself after picking a day');

    // Distance: opening it folds the calendar (one row at a time); a preset keeps the chips open and opens nothing else.
    const distance = sheet.getByTestId('calendar-event-distance');
    await distance.getByRole('button', { expanded: false }).click();
    const chips = sheet.getByRole('radiogroup', { name: /מרחק/ });
    await expect(chips).toBeVisible();
    await expect(grid).toBeHidden();
    await chips.getByRole('radio', { name: '10', exact: true }).click();
    await page.waitForTimeout(250);
    if (!(await chips.isVisible())) audit.add('fail', 'sheet', 'the distance row folded by itself after a preset');
    if (await sheet.getByTestId('duration-picker').count()) audit.add('fail', 'sheet', 'picking a distance opened the goal-time picker');
    await expect(distance.getByRole('button', { expanded: true })).toContainText('10');

    // A quick flick down on the form (the sheet body is at its top) must not close the sheet...
    const flick = async (x: number, y: number) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + 120, { steps: 3 });
      await page.mouse.move(x, y + 260, { steps: 3 });
      await page.mouse.up();
    };
    const header = (await distance.boundingBox())!;
    await flick(header.x + header.width / 2, header.y + 12);
    await page.waitForTimeout(700);
    if (!(await sheet.isVisible())) audit.add('fail', 'sheet', 'a flick on the form closed the Add-goal sheet');
    else {
      // ...while the same flick on the handle closes it and returns to the goals list.
      const handle = (await sheet.locator('[data-vaul-handle]').boundingBox())!;
      await flick(handle.x + handle.width / 2, handle.y + handle.height / 2);
      await expect(sheet).toBeHidden();
      await expect(page.getByTestId('goals-manage-sheet')).toBeVisible();
    }
    const failures = await audit.finish();
    expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
  });

  // 2026-11-01 owner bug (iPhone): after typing the goal's name and closing the keyboard, ביטול and שמירה were dead.
  // vaul had pinned a stale height/bottom on the sheet for the keyboard, so the buttons were drawn in one place and
  // hit in another. Here the keyboard is a visualViewport 300px shorter than the window: opening and closing it,
  // with the field still focused as iOS leaves it after "Done", must leave the sheet untouched and its buttons live.
  test('add-goal sheet: buttons stay live after the keyboard opens and closes', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'the bottom sheet exists on phones only');
    await page.addInitScript(() => {
      const real = window.visualViewport;
      if (!real) return;
      (window as unknown as { __keyboard: number }).__keyboard = 0;
      const fake = new Proxy(real, {
        get(target, key) {
          if (key === 'height') return target.height - (window as unknown as { __keyboard: number }).__keyboard;
          const value = Reflect.get(target, key, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
      Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
    });
    await page.goto('/me');
    await page.getByTestId('me-edit-goals').click();
    await page.getByTestId('goals-manage-add').click();
    const sheet = page.getByTestId('calendar-event-dialog');
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(600);
    const name = sheet.getByTestId('calendar-event-name').getByRole('textbox');
    await name.click();
    await name.fill('עמק המעיינות');
    const keyboard = (px: number) => page.evaluate((h) => {
      (window as unknown as { __keyboard: number }).__keyboard = h;
      window.visualViewport!.dispatchEvent(new Event('resize'));
    }, px);
    await keyboard(300);
    await page.waitForTimeout(150);
    await keyboard(0);
    await page.waitForTimeout(150);
    const pinned = await sheet.evaluate((el) => ({ height: (el as HTMLElement).style.height, bottom: (el as HTMLElement).style.bottom }));
    expect(pinned, 'vaul pinned the sheet for the keyboard').toEqual({ height: '', bottom: '' });
    await sheet.getByRole('button', { name: 'ביטול', exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId('goals-manage-sheet')).toBeVisible();
  });

  // 2026-11-01 owner: the Home goal line keeps a tick per week while over ten days out; from ten days it starts
  // over with ten day ticks and the dot back at the start.
  test('home goal line: weeks, then ten days that start over', async ({ page }, info) => {
    const audit = new PageAudit(page, info, 'flow-goal-line');
    const iso = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    let daysUntil = 19;
    await page.route(/\/api\/athlete\/goals(\?|$)/, (route) => route.fulfill({
      json: { items: [{ goalId: 'qa-goal', source: 'profile_goal', name: 'חצי מרתון חיפה', date: iso(daysUntil), distanceKm: 21.1,
        targetTime: null, targetTimeSeconds: null, priority: 'C', status: 'active', daysUntil, startDate: iso(0), isPast: false, canEdit: true }] },
    }));
    const line = page.getByTestId('home-nearest-goal-line');
    const read = () => line.evaluate((el) => ({
      p: Number((el as HTMLElement).style.getPropertyValue('--p')),
      days: el.getAttribute('data-days'),
      ticks: el.querySelectorAll('.g-horizon-tick').length,
      passed: el.querySelectorAll('.g-horizon-tick[data-passed="true"]').length,
    }));

    await page.goto('/dashboard');
    await expect(line).toBeVisible();
    const weeks = await read();
    if (weeks.ticks !== 2 || weeks.p !== 0 || weeks.days) audit.add('fail', 'goal line', `19 days set today: ${JSON.stringify(weeks)}`);

    daysUntil = 4;
    await page.reload();
    await expect(line).toBeVisible();
    const four = await read();
    if (four.ticks !== 9 || four.passed !== 6 || Math.abs(four.p - 0.6) > 1e-3 || four.days !== 'true') audit.add('fail', 'goal line', `4 days out: ${JSON.stringify(four)}`);
    const failures = await audit.finish();
    expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
  });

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

  // 2026-11-23, iPhone iOS 26.0 installed app: the tab bar jumped and rode with the content while scrolling, and so
  // did the questionnaire footer. In the installed app the shell scrolls and the document stays at the top.
  test('installed app: the page scrolls inside the shell and the tab bar never moves', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'the dock exists on phones only');
    await page.addInitScript(() => {
      Object.defineProperty(window.navigator, 'standalone', { configurable: true, get: () => true });
    });
    const scrollAndCheck = async (where: string) => {
      await expect(page.locator('nav[data-glass="nav-dock"]')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-page-scroll', 'shell');
      const read = () => page.evaluate(() => {
        const shell = document.querySelector<HTMLElement>('.g-shell')!;
        const dock = document.querySelector<HTMLElement>('nav[data-glass="nav-dock"]')!;
        const footer = document.querySelector<HTMLElement>('[data-testid="intake-footer"]');
        return {
          doc: window.scrollY,
          shell: shell.scrollTop,
          room: shell.scrollHeight - shell.clientHeight,
          dock: Math.round(dock.getBoundingClientRect().bottom),
          footer: footer ? Math.round(footer.getBoundingClientRect().bottom) : null,
        };
      });
      // The screen's data loads after the frame shows.
      await expect.poll(async () => (await read()).room, { message: `${where} has content to scroll` }).toBeGreaterThan(150);
      const start = await read();
      await page.mouse.move(195, 300);
      for (let step = 0; step < 6; step += 1) {
        await page.mouse.wheel(0, step < 3 ? 500 : -400);
        await page.waitForTimeout(250);
        const now = await read();
        expect(now.doc, `${where}: the document scrolled at step ${step}`).toBe(0);
        expect(Math.abs(now.dock - start.dock), `${where}: tab bar moved at step ${step}`).toBeLessThanOrEqual(1);
        if (start.footer !== null) expect(Math.abs((now.footer ?? 0) - start.footer), `${where}: footer moved at step ${step}`).toBeLessThanOrEqual(1);
        if (step === 2) expect(now.shell, `${where}: the shell scrolled`).toBeGreaterThan(Math.min(300, start.room - 10));
      }
    };

    await page.goto('/workouts');
    await scrollAndCheck('workouts');

    // The questionnaire from the Home card (its footer sits above the tab bar), on its first screen.
    await page.route('**/api/auth/me**', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      const body = await response.json();
      return route.fulfill({ response, json: { ...body, intake: { ...(body.intake ?? {}), needed: true, requested: true } } });
    });
    await page.route('**/api/me/intake', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      // This athlete may have no questionnaire yet (empty body).
      const text = await response.text();
      return route.fulfill({ status: 200, json: { ...(text ? JSON.parse(text) : {}), status: 'draft', step: 0, answers: {} } });
    });
    await page.goto('/');
    await page.getByTestId('intake-home-card').getByRole('button').click();
    await page.getByTestId('intake-next').click();
    await expect(page.getByTestId('intake-screen-1')).toBeVisible();
    await scrollAndCheck('intake');

    // A new screen opens at the top.
    await page.goto('/workouts');
    await page.locator('.g-shell').waitFor();
    await expect.poll(() => page.evaluate(() => {
      const shell = document.querySelector<HTMLElement>('.g-shell')!;
      return shell.scrollHeight - shell.clientHeight;
    })).toBeGreaterThan(400);
    await page.mouse.move(195, 400);
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(300);
    const before = await page.evaluate(() => document.querySelector<HTMLElement>('.g-shell')!.scrollTop);
    expect(before).toBeGreaterThan(300);
    await page.locator('nav[data-glass="nav-dock"] a').first().click();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.querySelector<HTMLElement>('.g-shell')!.scrollTop)).toBeLessThan(5);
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

  // 2026-11-08 owner bug: פארטלק › "קבוע מהיר/צף" showed "מתקדמים 5" and tapping it listed nothing; the level chips
  // counted the whole type while the list kept only the chosen group. Read only: nothing is opened or saved.
  test('every level chip lists exactly the number it shows, in every group of every quality type', async ({ page }, info) => {
    test.setTimeout(240_000);
    const audit = new PageAudit(page, info, 'flow-library-level-counts');
    await page.goto('/planning/templates');
    await audit.settle();
    const levelChips = page.getByTestId('lr-levels').filter({ visible: true }).locator('button');
    const checkLevels = async (where: string) => {
      const total = await levelChips.count();
      for (let index = 1; index < total; index += 1) {
        const chip = levelChips.nth(index);
        const label = (await chip.innerText()).trim();
        const count = Number((await chip.locator('.g-num').innerText()).trim());
        await chip.click();
        const shown = await page.getByTestId('lr-row').filter({ visible: true }).count();
        if (shown !== count) audit.add('fail', 'library', `${where} · ${label}: the chip says ${count}, the list shows ${shown}`);
        await chip.click();
      }
    };
    for (const type of ['intervals', 'tempo', 'progression', 'repetitions', 'fartlek', 'hills']) {
      const typeButton = page.getByTestId(`lr-type-${type}`).filter({ visible: true });
      if (!(await typeButton.count())) continue;
      await typeButton.click();
      await checkLevels(type);
      const groupChips = page.getByTestId('lr-chips').filter({ visible: true }).locator('button');
      const groups = await groupChips.count();
      for (let index = 0; index < groups; index += 1) {
        const chip = groupChips.nth(index);
        const label = (await chip.innerText()).trim();
        await chip.click();
        await checkLevels(`${type} › ${label}`);
        await chip.click();
      }
    }
    await audit.run();
    const failures = await audit.finish();
    expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
  });

  // 2026-11-28 owner: the interval chips were rep lengths only, so a pyramid or a combined session had no chip.
  // Read only: nothing is opened or saved.
  test('intervals offer "סולם ופירמידה" and "משולבים" after the rep lengths, and each lists workouts', async ({ page }, info) => {
    const audit = new PageAudit(page, info, 'flow-library-interval-groups');
    await page.goto('/planning/templates');
    await audit.settle();
    await page.getByTestId('lr-type-intervals').filter({ visible: true }).click();
    const chips = page.getByTestId('lr-chips').filter({ visible: true });
    for (const label of ['סולם ופירמידה', 'משולבים']) {
      const chip = chips.getByRole('button', { name: label, exact: true });
      await expect(chip).toBeVisible();
      await chip.click();
      const shown = await page.getByTestId('lr-row').filter({ visible: true }).count();
      if (shown === 0) audit.add('fail', 'library', `אינטרוולים › ${label}: the chip lists nothing`);
      if (label === 'סולם ופירמידה') await page.screenshot({ path: `test-results/interval-groups-${info.project.name}.png` });
      await chip.click();
    }
    await audit.run();
    const failures = await audit.finish();
    expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
  });

  // 2026-10-31 owner bug: leaving the Library mid-edit (to the assign flow, another tab, back) lost the workout.
  // A Library workout opens the assign flow at עריכה (2026-10-31); leaving the flow mid-edit keeps its change too.
  // Nothing is saved here: the change stays a draft in this tab, and only "שיבוץ" would save it.
  test('a workout left mid-edit opens again with its change', async ({ page }, info) => {
    const audit = new PageAudit(page, info, 'flow-library-draft');
    await page.goto('/planning/templates');
    await audit.settle();
    await page.getByTestId('lr-type-intervals').click();
    await page.getByTestId('lr-row').first().click();
    // Computer (2026-11-23): the row opens a quick look; "שיבוץ אימון" there opens the flow.
    if ((page.viewportSize()?.width ?? 0) >= 1024) await page.getByTestId('library-quick-look-assign').click();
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

// 2026-11-08 owner: the text is what the coach writes before sending, nothing composed for them; and the card
// sent on Saturday for next week never showed on Home (the next-week fallback was lost in a merge). The coach
// writes one message for everyone, rewrites Noa's, sends for NEXT week; Noa's Home shows that card at once, her
// text word for word. Writes one plan-ready broadcast to the QA_ tables (Home card only, no push).
test.describe('plan is ready', () => {
  test.use({ storageState: authFile('coach') });

  test("the coach's own text for everyone, sent for next week, shows on the athlete's Home at once", async ({ page, browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'the composer is written once on the desktop');
    await page.goto('/planning/assignments');
    await page.getByRole('button', { name: 'השבוע הבא' }).first().click();
    await page.getByTestId('plan-ready-button').click();
    const composer = page.getByTestId('plan-ready-composer');
    await expect(composer).toBeVisible();
    const noa = athlete('noa');
    const noaLine = composer.locator(`[data-testid="plan-ready-roster-line"][data-athlete-id="${noa.athleteId}"]`);
    await expect(noaLine).toBeVisible();

    // No text yet: nothing is composed for the coach, and the send waits for the message.
    await noaLine.getByRole('checkbox').check();
    await noaLine.locator('.g-pr-athlete').click();
    const text = composer.getByTestId('plan-ready-text');
    await expect(text).toHaveValue('');
    await expect(composer.getByTestId('plan-ready-send')).toBeDisabled();

    // The message for everyone reaches Noa as written; her personal box stays empty.
    const everyone = `האימונים כבר בשעון ${Date.now()}. שבוע מוצלח! 💪`;
    await composer.getByTestId('plan-ready-note').fill(everyone);
    await expect(text).toHaveValue('');
    // 2026-11-28 owner: on the computer the send button was dark text on a clear fill, unreadable. It is filled green.
    const sendFill = await composer.getByTestId('plan-ready-send').evaluate((el) => {
      const style = getComputedStyle(el);
      return style.backgroundImage !== 'none' ? 'filled' : style.backgroundColor;
    });
    expect(sendFill === 'filled' || sendFill === 'rgb(95, 212, 154)', `send button fill: ${sendFill}`).toBe(true);
    const preview = composer.getByTestId('plan-ready-home-preview');
    await expect(preview).toContainText(everyone);

    // 2026-11-14 owner: Noa's Home card shows ONLY the coach's personal text, without the message for everyone.
    const own = `טקסט משלי לנועה ${Date.now()}.`;
    await text.fill(own);
    await expect(noaLine).toContainText('אישי');
    await expect(preview).toContainText(own);
    await expect(preview).not.toContainText(everyone);
    // The notification is the message for everyone only.
    const pushPreview = composer.getByTestId('plan-ready-push-preview');
    await expect(pushPreview).toContainText(everyone);
    await expect(pushPreview).not.toContainText(own);

    // Only Noa, card only.
    for (const line of await composer.getByTestId('plan-ready-roster-line').all()) {
      if ((await line.getAttribute('data-athlete-id')) === noa.athleteId) continue;
      const box = line.getByRole('checkbox');
      if (await box.isChecked()) await box.uncheck();
    }
    // The channel pills hide their checkbox: the pill itself is the switch.
    await composer.locator('.g-pr-channels label', { hasText: 'התראה לטלפון' }).click();
    await expect(composer.getByRole('checkbox', { name: /התראה לטלפון/ })).not.toBeChecked();
    await composer.getByTestId('plan-ready-send').click();
    if (await composer.getByRole('alert').isVisible().catch(() => false)) await composer.getByTestId('plan-ready-send').click();
    await expect(composer).toBeHidden();

    // Noa's Home, this week: next week's card shows at once, ahead of any open card of this week.
    const context = await browser.newContext({ storageState: authFile('noa') });
    try {
      const home = await context.newPage();
      await home.goto('/dashboard');
      const card = home.getByTestId('plan-ready-home-card');
      await expect(card).toBeVisible();
      await expect(card.getByTestId('plan-ready-home-message')).toHaveText(own);
      await expect(card).not.toContainText(everyone);
      await expect(card).toContainText(/התכנית לשבוע ⁦?\d+–\d+⁩? ב\S+ מוכנה|התכנית לשבוע .+ – .+ מוכנה/);
      await expect(card).not.toContainText('מהמאמן/ת');
    } finally {
      await context.close();
    }
  });
});
