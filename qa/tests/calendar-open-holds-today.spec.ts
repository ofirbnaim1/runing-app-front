import { test, expect } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-12-12, an athlete's video (installed iPhone app): she opened "אימונים", the days opened on today with
// "טוען…" lines, and half a second later, as the months arrived, the screen jumped by itself six weeks ahead
// (24 January). Chromium and desktop WebKit do not move the page there by themselves, so one case does what the
// iPhone did: as a month's loading lines fill, the page is pushed 2000px down after the screen's own effects
// (failed before the fix: the days then took that far day as the top one). The robot opens the screen in the
// installed-app mode with a run on most days and the months arriving out of order and slowly, and checks the
// month stays on today. Read-only.

const HEBREW_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

test.use({ storageState: authFile('noa') });

const CASES = [
  { order: 'today-last', from: 'link', shift: true },
  { order: 'today-first', from: 'link', shift: false },
  { order: 'today-last', from: 'home', shift: false },
] as const;

for (const { order, from, shift } of CASES) {
  test(`the calendar opens on today and stays there while the months load (${order}, ${from}${shift ? ', late shift' : ''})`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'the phone agenda only');
    if (shift) {
      await page.addInitScript(() => {
        let pushes = 0;
        new MutationObserver((records) => {
          const filled = records.some((record) => Array.from(record.removedNodes)
            .some((node) => node instanceof HTMLElement && node.dataset.loading === 'true'));
          if (!filled || pushes >= 2) return;
          pushes += 1;
          const shell = document.documentElement.getAttribute('data-page-scroll') === 'shell'
            ? document.querySelector<HTMLElement>('.g-shell') : null;
          (shell ?? document.scrollingElement as HTMLElement).scrollTop += 2000;
        }).observe(document, { subtree: true, childList: true });
      });
    }
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        const list = original(query);
        if (!query.includes('display-mode: standalone')) return list;
        return {
          matches: true, media: query, onchange: null,
          addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
          dispatchEvent: () => false,
        } as MediaQueryList;
      };
    });
    const now = new Date();
    const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    await page.route(/localhost:5080\/.*(workouts|athlete)/i, async (route) => {
      const url = route.request().url();
      const mine = url.includes(`${thisMonth}-1`) || url.includes(`${thisMonth}-0`);
      const slow = order === 'today-last' ? mine : !mine;
      await new Promise((r) => setTimeout(r, slow ? 1_800 : 300));
      if (!/\/api\/workouts\?/.test(url)) { await route.continue(); return; }
      // A busy athlete: a run on most past days, so the loaded days grow well past the loading lines.
      const response = await route.fetch();
      const body = await response.json();
      const days = (url.match(/\d{4}-\d{2}-\d{2}/g) ?? []).sort();
      const today = now.toISOString().slice(0, 10);
      const items = [...(body.items ?? [])];
      if (days.length >= 2) {
        for (let d = new Date(`${days[0]}T06:00:00Z`); d.toISOString().slice(0, 10) <= days[days.length - 1]; d.setUTCDate(d.getUTCDate() + 1)) {
          const key = d.toISOString().slice(0, 10);
          if (key > today || d.getUTCDay() === 5) continue;
          for (let n = 0; n < (key === today ? 2 : 1); n += 1) {
            items.push({
              activityId: `fake-${key}-${n}`, workoutName: 'EASY·8K', sport: 'running', date: key, activityDate: key, localDate: key,
              startTimeUtc: `${key}T0${5 + n}:00:00Z`, totalTime: '0:45:00', totalTimeSeconds: 2700, totalDistanceKm: 8,
              avgHr: 140, avgPace: '5:37', isPlanned: false, executionStatus: null,
            });
          }
        }
      }
      await route.fulfill({ response, json: { ...body, items, totalCount: items.length } });
    });

    if (from === 'home') {
      await page.goto('/');
      await page.waitForTimeout(2_500);
      await page.locator('nav').getByText('אימונים', { exact: true }).last().click();
    } else {
      await page.goto('/workouts');
    }
    const screen = page.locator('[data-screen="training-calendar"]');
    await expect(page.getByTestId('away-days-button')).toBeVisible();
    const shown = async () => {
      const text = await screen.innerText();
      return text.match(new RegExp(`(${HEBREW_MONTHS.join('|')}) 20\\d\\d`))?.[0] ?? '?';
    };
    const expected = `${HEBREW_MONTHS[now.getMonth()]} ${now.getFullYear()}`;
    const samples: string[] = [];
    for (let i = 0; i < 16; i += 1) {
      samples.push(await shown());
      await page.waitForTimeout(250);
    }
    await expect(page.locator('[data-loading="true"]')).toHaveCount(0, { timeout: 15_000 });
    await page.waitForTimeout(1_000);
    samples.push(await shown());
    await page.screenshot({ path: `results/calendar-open-${order}.png` });
    expect(samples.every((s) => s === expected), `month moved by itself: ${samples.join(' → ')}`).toBe(true);
  });
}
