import { expect, test, type Page } from '@playwright/test';
import { athlete, authFile, RUN_WITH_PLAN } from './qa-env';

// 2026-11-18, owner's phone: on a run with a long fartlek code the coach top bar shrank the name to ~6px (no floor
// on the bars), and the plan vs execution chart split each 1K rep pace into "5:" over "23".
// Now: the name stops at a readable size and wraps at its joints; a column pace is one line or none.
const LONG = 'FRTK·1K@T+5s›600@T-10s›1K@T+3s›600@T-12s›1K@T›600@T-13s›1K@T-2s›600@T-14s›1K@T-2s›600@T-15s/5m›4×(30s@10K/1m)·~17.6KM';
const SEEDED = 'INT · 5×1K@I';
const COACH_RUN = () => `/workout/${RUN_WITH_PLAN}?athleteEmail=${encodeURIComponent(athlete('noa').email)}`;

async function longName(page: Page) {
  await page.route('**/api/**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    // A request still in flight when the page closes has nothing to answer.
    const response = await route.fetch().catch(() => null);
    if (!response) return route.abort().catch(() => undefined);
    if (!(response.headers()['content-type'] ?? '').includes('json')) return route.fulfill({ response });
    const text = (await response.text()).split(SEEDED).join(LONG);
    return route.fulfill({ response, body: text });
  });
}

async function fontPx(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
}

test.describe('coach', () => {
  test.use({ storageState: authFile('coach') });

  test('the run name in the coach top bar stays readable and whole', async ({ page }) => {
    await longName(page);
    await page.goto(COACH_RUN());
    const title = page.getByTestId('coach-topbar-title');
    await expect(title).toContainText('17.6KM');
    expect(await fontPx(page, '[data-testid="coach-topbar-title"]')).toBeGreaterThanOrEqual(12);
    const plain = (await title.textContent() ?? '').replace(/​/g, '').replace(/‑/g, '-');
    expect(plain).toBe(LONG);
    expect(plain).not.toContain('…');
    // The bar does not spill sideways: the text sits inside it.
    const box = (await title.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
    await page.screenshot({ path: `test-results/run-header-long-name-coach-${test.info().project.name}.png` });
  });

  test('a column pace in the plan vs execution chart is never split over two lines', async ({ page }) => {
    await page.goto(COACH_RUN());
    const stage = page.getByTestId('execution-stage');
    await expect(stage).toBeVisible();
    // Open the rightmost block (RTL: the first), so its columns write their paces, and let the rise settle.
    const box = (await stage.boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.5);
    await page.waitForTimeout(2500);
    const split = await stage.locator('text.g-num').evaluateAll((nodes) => nodes.filter((node) => node.querySelectorAll('tspan').length > 1).length);
    expect(split).toBe(0);
    await stage.screenshot({ path: `test-results/run-chart-one-line-${test.info().project.name}.png` });
  });
});

test.describe('athlete', () => {
  test.use({ storageState: authFile('noa') });

  test('the run name in the page title stays readable and whole', async ({ page }) => {
    await longName(page);
    await page.goto(`/workout/${RUN_WITH_PLAN}`);
    const title = page.locator('h1.g-page-title').first();
    await expect(title).toContainText('17.6KM');
    expect(await title.locator('span').first().evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(14);
    await page.screenshot({ path: `test-results/run-header-long-name-athlete-${test.info().project.name}.png` });
    // Scrolled past the title: the thin bar carries the name at 11px or more.
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(500);
    const bar = page.locator('.g-collapsed-bar .g-h3');
    if (await bar.isVisible()) {
      expect(await bar.evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(11);
      await page.screenshot({ path: `test-results/run-header-long-name-bar-${test.info().project.name}.png` });
    }
  });
});
