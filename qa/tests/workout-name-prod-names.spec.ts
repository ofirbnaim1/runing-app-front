import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// Every real workout name and code from production (library + assigned), read-only export in QA_PROD_NAMES
// ([{kind, id, status, name, code, steps}]), shown in this build on every card surface. Rule (owner, 2026-11-08):
// one line that shrinks, never "…"; narrow board cells shrink to 10px and only then wrap, at the joints.
const FILE = process.env.QA_PROD_NAMES ?? '';
const OUT = process.env.QA_SHOTS_DIR ?? 'test-results/prod-names';
type Row = { kind: string; id: string; status: string; name: string; code: string; steps: unknown[] };
const rows: Row[] = FILE && fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf-8')) : [];
const label = (row: Row) => row.code || row.name;
const names = [...new Set(rows.map(label))];
const longest = [...names].sort((a, b) => b.length - a.length).slice(0, Number(process.env.QA_HOME_COUNT ?? 40));

test.skip(!rows.length, 'QA_PROD_NAMES not set');
test.beforeEach(() => test.setTimeout(600_000));

type Fact = { surface: string; width: number; text: string; font: number; lines: number; overflow: boolean; ellipsis: boolean };

async function measure(page: Page, selector: string, surface: string): Promise<Fact[]> {
  const width = page.viewportSize()?.width ?? 0;
  const raw = await page.locator(selector).evaluateAll((nodes) => nodes
    .filter((el) => (el as HTMLElement).offsetParent !== null)
    .map((el) => {
      const style = getComputedStyle(el);
      const font = parseFloat(style.fontSize);
      const line = parseFloat(style.lineHeight) || font * 1.3;
      return {
        text: (el.textContent ?? '').replace(/​/g, ''), font, lines: Math.round((el.getBoundingClientRect().height / line) * 10) / 10,
        overflow: el.scrollWidth > el.clientWidth + 1, ellipsis: style.textOverflow === 'ellipsis' || (el.textContent ?? '').includes('…'),
      };
    }));
  return raw.map((fact) => ({ surface, width, ...fact }));
}

/** The rule per surface: board cells may wrap only at the 10px floor; everything else stays one line. */
function problems(facts: Fact[], boardCell: boolean) {
  return facts.filter((f) => f.overflow || f.ellipsis || (boardCell ? f.font < 9.5 || (f.lines > 1.5 && f.font > 10.05) : f.lines > 1.5));
}

function save(name: string, page: Page, facts: Fact[]) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, `prod-names-${name}-${page.viewportSize()?.width}.json`), JSON.stringify(facts, null, 1));
}

async function rewrite(page: Page, pathname: string, change: (body: any) => void) {
  await page.route('**/api/**', async (route) => {
    if (route.request().method() !== 'GET' || new URL(route.request().url()).pathname !== pathname) return route.fallback();
    const response = await route.fetch();
    const body = await response.json();
    change(body);
    return route.fulfill({ response, json: body });
  });
}

const day = (offset: number, from = new Date()) => {
  const date = new Date(from);
  date.setDate(date.getDate() + offset);
  return date.toISOString().slice(0, 10);
};

test.describe('athlete', () => {
  test.use({ storageState: authFile('noa') });

  test('Home today card: the longest production names', async ({ page }) => {
    let current = longest[0];
    await rewrite(page, '/api/athlete/workouts', (body) => {
      const base = body.items.find((item: any) => item.type === 'planned');
      body.items.unshift({
        ...base, id: 'qa-prod-today', assignedWorkoutId: 'qa-prod-today', plannedWorkoutKey: 'pwk:qa-prod-today', status: 'planned',
        executionStatus: 'planned', scheduledDate: day(0), completedAt: null, activityId: null, compliance: null, comparisonAvailable: false,
        coachReviewedAtUtc: null, title: current,
      });
    });
    const facts: Fact[] = [];
    for (const name of longest) {
      current = name;
      await page.goto('/');
      const title = page.locator('[data-testid="today-plan"] h3 span').first();
      await expect(title).toContainText(name.slice(0, 12));
      facts.push(...await measure(page, '[data-testid="today-plan"] h3 span', 'home-today'));
    }
    save('home', page, facts);
    await page.screenshot({ path: path.join(OUT, `prod-names-home-${page.viewportSize()?.width}.png`) });
    expect(problems(facts, false)).toEqual([]);
  });

  test('workouts agenda: every production name', async ({ page }) => {
    await rewrite(page, '/api/athlete/workouts', (body) => {
      const base = body.items.find((item: any) => item.type === 'planned');
      body.items = names.map((name, index) => ({
        ...base, id: `qa-prod-${index}`, assignedWorkoutId: `qa-prod-${index}`, plannedWorkoutKey: `pwk:qa-prod-${index}`, status: 'planned',
        executionStatus: 'planned', scheduledDate: day(index % 7), completedAt: null, activityId: null, compliance: null,
        comparisonAvailable: false, coachReviewedAtUtc: null, title: name,
      }));
    });
    await page.goto('/workouts');
    await expect(page.locator('.g-ag-name b span').first()).toBeVisible();
    const facts = await measure(page, '.g-ag-name b span', 'agenda');
    save('agenda', page, facts);
    const seen = new Set(facts.map((f) => f.text));
    console.log(`agenda ${page.viewportSize()?.width}: ${facts.length} rows, ${names.filter((n) => seen.has(n)).length}/${names.length} names`);
    expect(problems(facts, false)).toEqual([]);
  });
});

test.describe('coach', () => {
  test.use({ storageState: authFile('coach') });

  test('board: every production workout in a board cell', async ({ page }) => {
    const width = page.viewportSize()?.width ?? 0;
    await rewrite(page, '/api/coach/assignments', (body) => {
      const base = body.items[0];
      const athletes = [...new Set(body.items.map((item: any) => item.athleteId))];
      body.items = rows.map((row, index) => ({
        ...base, assignedWorkoutId: `qa-prod-${index}`, plannedWorkoutKey: `pwk:qa-prod-${index}`, name: label(row), resolvedSteps: row.steps,
        status: 'assigned', athleteId: athletes[index % athletes.length], completedAt: null, garminActivityId: '', compliance: null,
        scheduledDate: width < 700 ? '2026-11-01' : day(index % 7, new Date('2026-11-01T12:00:00')),
      }));
    });
    await page.goto('/planning/assignments?week=2026-11-01');
    await page.waitForLoadState('networkidle');
    const selector = width < 700 ? '[data-testid="mboard-code"]' : '[data-testid="board-chip-code"], span.leading-tight[title]';
    await expect(page.locator(selector).first()).toBeVisible();
    const facts = await measure(page, selector, width < 700 ? 'board-phone-cell' : 'board-desktop-chip');
    save('board', page, facts);
    console.log(`board ${width}: ${facts.length} cells of ${rows.length} workouts`);
    await page.screenshot({ path: path.join(OUT, `prod-names-board-${width}.png`) });
    expect(problems(facts, true)).toEqual([]);
  });

  test('Library: every production template row', async ({ page }) => {
    const templates = rows.filter((row) => row.kind === 'template');
    await rewrite(page, '/api/coach/workout-templates', (body) => {
      const base = body.items[0];
      body.items = templates.map((row) => {
        const own = row as Row & { workoutType?: string };
        return { ...base, templateId: row.id, name: row.name, code: row.code, steps: row.steps, status: row.status || 'active', workoutType: own.workoutType ?? base.workoutType, folderId: '' };
      });
    });
    await page.goto('/planning/templates');
    await page.waitForLoadState('networkidle');
    const types = page.locator('[data-testid^="lr-type-"]:visible');
    const facts: Fact[] = [];
    for (let index = 0; index < await types.count(); index += 1) {
      await types.nth(index).click();
      await page.waitForTimeout(300);
      facts.push(...await measure(page, '.g-rl-row-code', 'library-row'));
    }
    save('library', page, facts);
    const seen = new Set(facts.map((f) => f.text));
    console.log(`library ${page.viewportSize()?.width}: ${facts.length} rows, ${templates.filter((t) => seen.has(label(t))).length}/${templates.length} templates`);
    expect(problems(facts, false)).toEqual([]);
  });
});
