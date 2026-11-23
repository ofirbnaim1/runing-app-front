import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-08: a long workout name or code never breaks onto a second line and is never cut with "…" on a card:
// the font shrinks until it fits (FitOneLine). The real QA server answers; every response is read and the seeded
// names are swapped for a long code, and one planned workout for today is added to the athlete's list.
const LONG = 'PROG·16K[8]:1K@T→T-10s/1K@T+5s→T·~24.6KM';
const SEEDED = ['INT · 5×1K@I', 'EASY · 8K'];
const SHOTS = process.env.QA_SHOTS_DIR ?? 'test-results/oneline';

// The board cell shows the main block generated from the steps, so its long text comes from a long sequence.
const FEEL = ['fast', 'medium', 'fast', 'easy', 'fast', 'medium', 'fast', 'easy'];
const LONG_SEQUENCE = {
  stepKey: 'qa-seq', stepType: 'repeat', advancementType: '', durationKind: '', durationValue: null, durationUnit: '', plannedNotes: '', repeatCount: 3,
  targetKind: 'free_text', resolvedDisplayText: '', resolvedPaceSecondsPerKm: null, resolvedHeartRateBpm: null, effortLabel: '', isNumericComparable: false,
  children: FEEL.map((word, index) => ({
    stepKey: `qa-seq-${index}`, stepType: 'run', advancementType: 'automatic', durationKind: 'time', durationValue: index + 1, durationUnit: 'minutes',
    plannedNotes: word, repeatCount: null, targetKind: 'free_text', resolvedDisplayText: '', resolvedPaceSecondsPerKm: null, resolvedHeartRateBpm: null,
    effortLabel: '', isNumericComparable: false, children: [],
  })),
};

async function longNames(page: Page, addToday = false) {
  await page.route('**/api/**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    if (!(response.headers()['content-type'] ?? '').includes('json')) return route.fulfill({ response });
    let text = await response.text();
    for (const name of SEEDED) text = text.split(name).join(LONG);
    if (!addToday && new URL(route.request().url()).pathname === '/api/coach/assignments') {
      const body = JSON.parse(text) as { items?: { name: string; resolvedSteps?: unknown[] }[] };
      for (const item of body.items ?? []) if (item.name === LONG) item.resolvedSteps = [LONG_SEQUENCE];
      text = JSON.stringify(body);
    }
    if (addToday && new URL(route.request().url()).pathname === '/api/athlete/workouts') {
      const body = JSON.parse(text) as { items: Record<string, unknown>[] };
      const today = new Date().toISOString().slice(0, 10);
      const base = body.items.find((item) => item.type === 'planned' && item.title === LONG);
      if (base) {
        body.items.unshift({
          ...base, id: 'qa-long-today', assignedWorkoutId: 'qa-long-today', plannedWorkoutKey: 'pwk:qa-long-today',
          status: 'planned', executionStatus: 'planned', scheduledDate: today, completedAt: null, activityId: null,
          compliance: null, comparisonAvailable: false, coachReviewedAtUtc: null, title: LONG,
        });
        text = JSON.stringify(body);
      }
    }
    return route.fulfill({ response, body: text });
  });
}

/** One line: not taller than ~1.5 lines, not wider than its box, whole text, no ellipsis. */
async function expectOneLine(locator: Locator, needle = 'PROG·16K[8]:1K@T', boardCell = false) {
  await expect(locator.first()).toBeVisible();
  const count = await locator.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index += 1) {
    const node = locator.nth(index);
    const facts = await node.evaluate((el) => {
      const style = getComputedStyle(el);
      const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.3;
      return {
        height: el.getBoundingClientRect().height, line, scroll: el.scrollWidth, client: el.clientWidth,
        text: el.textContent ?? '', font: parseFloat(style.fontSize), overflow: style.textOverflow,
      };
    });
    expect(facts.text.replace(/​/g, '').replace(/‑/g, '-'), 'full name').toContain(needle);
    expect(facts.text).not.toContain('…');
    // Owner, 2026-11-08 + 2026-11-11: one line that shrinks down to a readable floor (10px in a narrow board cell,
    // 11px elsewhere), and only at the floor a second line.
    const floor = boardCell ? 10 : 11;
    expect(facts.font, 'readable font').toBeGreaterThanOrEqual(floor - 0.5);
    if (facts.height > facts.line * 1.5) expect(facts.font, 'wraps only at the floor').toBeLessThanOrEqual(floor);
    expect(facts.scroll, 'scrollWidth').toBeLessThanOrEqual(facts.client + 1);
    expect(facts.overflow).not.toBe('ellipsis');
  }
}

async function shot(target: Locator | Page, surface: string, page: Page) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const width = page.viewportSize()?.width ?? 0;
  const file = path.join(SHOTS, `oneline-${surface}-${width}.png`);
  await (target as Locator).screenshot({ path: file });
}

test.describe('athlete', () => {
  test.use({ storageState: authFile('noa') });

  test('Home today card and the workouts agenda keep the long code on one line', async ({ page }) => {
    await longNames(page, true);
    await page.goto('/');
    const title = page.locator('[data-testid="today-plan"] h3').first();
    await expectOneLine(title.locator('span').first());
    await shot(page.getByTestId('today-plan').first(), 'home-today', page);

    await page.goto('/workouts');
    // Computer (2026-11-23 redesign): a day's rows show beside the month once the day is picked.
    const deskCell = page.locator('[data-testid="workouts-desk"] [data-testid="month-cell"]').filter({ hasText: 'PROG·16K' }).first();
    if ((page.viewportSize()?.width ?? 0) >= 1024) await deskCell.click();
    const names = page.locator('.g-ag-name b span').filter({ hasText: 'PROG·16K' });
    await expectOneLine(names);
    await names.first().scrollIntoViewIfNeeded();
    await shot(page.locator('.g-ag-name').filter({ hasText: 'PROG·16K' }).first(), 'agenda-row', page);
    await page.screenshot({ path: path.join(SHOTS, `oneline-agenda-page-${page.viewportSize()?.width}.png`) });
  });
});

test.describe('coach', () => {
  test.use({ storageState: authFile('coach') });

  test('board chips / phone cells and the Library rows keep the long code on one line', async ({ page }) => {
    await longNames(page);
    await page.goto('/planning/assignments?week=2026-11-01');
    const width = page.viewportSize()?.width ?? 0;
    const surface = width < 700 ? '[data-testid="mboard-code"]' : '[data-testid="board-chip-code"]';
    await page.waitForLoadState('networkidle');
    const codes = page.locator(surface).filter({ hasText: '3×(' });
    await expectOneLine(codes, '3×(', true);
    await shot(codes.first(), width < 700 ? 'board-phone-cell' : 'board-desktop-chip', page);
    await page.screenshot({ path: path.join(SHOTS, `oneline-board-page-${width}.png`) });

    await page.goto('/planning/templates');
    await page.waitForLoadState('networkidle');
    const rows = page.locator('.g-rl-row-code');
    if (await rows.count() > 0) {
      await expect(rows.first()).toBeVisible();
      for (let index = 0; index < Math.min(await rows.count(), 40); index += 1) {
        const f = await rows.nth(index).evaluate((el) => ({ h: el.getBoundingClientRect().height, l: parseFloat(getComputedStyle(el).lineHeight) || 16, s: el.scrollWidth, c: el.clientWidth, t: el.textContent ?? '', px: parseFloat(getComputedStyle(el).fontSize) }));
        // 2026-11-11: Library rows shrank to 2px. The floor is 11px; only at the floor may a row wrap.
        expect(f.px, 'readable library row').toBeGreaterThanOrEqual(10.5);
        if (f.h > f.l * 1.5) expect(f.px).toBeLessThanOrEqual(11);
        expect(f.t).not.toContain('…');
        expect(f.s).toBeLessThanOrEqual(f.c + 1);
      }
      await shot(rows.first(), 'library-row', page);
    }
    await page.screenshot({ path: path.join(SHOTS, `oneline-library-page-${width}.png`) });
  });
});
