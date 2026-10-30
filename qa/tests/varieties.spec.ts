import { test, expect, type Page } from '@playwright/test';
import { PageAudit } from './checks';
import { athlete, authFile } from './qa-env';

// Athletes unlike Noa: one who just joined (no watch, no plan, no runs, a very long name) and Itay with a race
// in two weeks and two away days. Screens must not break, show NaN/empty shells, or cut the long name. Read-only.

const EMPTY_LEAKS = /NaN|undefined|Infinity|null ק"מ|-?\d+:\d\d:\d\d:\d\d/;

async function checkEmptyLeaks(page: Page, audit: PageAudit) {
  const text = await page.locator('body').innerText();
  const leak = text.match(EMPTY_LEAKS);
  if (leak) audit.add('fail', 'empty-data', `"${leak[0]}" on a screen with no data`);
}

// The name may wrap or shrink, never end in "…" (the club-name rule, applied to people).
async function checkNameNotCut(page: Page, audit: PageAudit, name: string) {
  const first = name.split(' ')[0];
  const cut = await page.evaluate((first) => [...document.querySelectorAll('body *')]
    .filter((e) => {
      const he = e as HTMLElement;
      if (!he.offsetParent || !he.innerText?.includes(first) || he.children.length > 3) return false;
      const s = getComputedStyle(he);
      return s.textOverflow === 'ellipsis' && he.scrollWidth > he.clientWidth + 1;
    })
    .map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').slice(0, 50)), first);
  for (const text of new Set(cut)) audit.add('fail', 'name-truncated', `the athlete name is cut with "…": ${text}`);
}

const ATHLETE_SCREENS = [
  { who: 'long', paths: ['/dashboard', '/workouts', '/progress', '/week', '/compare', '/messages'] },
  { who: 'itay', paths: ['/dashboard', '/workouts', '/week'] },
];

for (const { who, paths } of ATHLETE_SCREENS) {
  test.describe(`athlete ${who}`, () => {
    test.use({ storageState: authFile(who) });
    for (const path of paths) {
      test(`${who} ${path}`, async ({ page }, info) => {
        const audit = new PageAudit(page, info, `variety-${who}${path.replaceAll('/', '-')}`);
        await page.goto(path);
        await audit.settle();
        await audit.run();
        await checkEmptyLeaks(page, audit);
        if (who === 'itay' && path === '/dashboard') {
          const text = await page.locator('body').innerText();
          if (!text.includes('מרוץ בדיקה 10K')) audit.add('warn', 'race-week', 'the race in two weeks is not on the home screen');
        }
        const failures = await audit.finish();
        expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
      });
    }
  });
}

test.describe('coach sees the varieties', () => {
  test.use({ storageState: authFile('coach') });
  for (const path of ['/planning', '/planning/athletes', '/planning/proposal', '/planning/assign']) {
    test(`long name on ${path}`, async ({ page }, info) => {
      const audit = new PageAudit(page, info, `variety-coach${path.replaceAll('/', '-')}`);
      await page.goto(path);
      await audit.settle();
      await audit.run();
      await checkNameNotCut(page, audit, athlete('long').name);
      const failures = await audit.finish();
      expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
    });
  }
  test('new athlete profile and Itay away days', async ({ page }, info) => {
    const audit = new PageAudit(page, info, 'variety-coach-athlete-view');
    await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('long').athleteId)}`);
    await audit.settle();
    await checkEmptyLeaks(page, audit);
    await checkNameNotCut(page, audit, athlete('long').name);
    await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('itay').athleteId)}`);
    await audit.settle();
    // Seeded on Thursday and Friday of this week: the week list must carry them as chips (round 2, R4).
    const away = await page.locator('[data-testid="athlete-week-days"] [data-event-chip="unavailable"]').count();
    if (away === 0) audit.add('fail', 'away-days', 'Itay\'s away days do not show on his week');
    await audit.run();
    const failures = await audit.finish();
    expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
  });
});
