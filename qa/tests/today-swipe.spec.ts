import { expect, test, type Page } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-05: on coach Today both swipe directions marked a row handled and nothing showed what would happen. Now only
// a left swipe closes, the action shows behind the row, a right swipe does nothing, and a row that closes only by
// review says so and stays. The ✓ is visible on phone and computer. The server's rows are given here, nothing is saved.
test.use({ storageState: authFile('coach') });

const item = (id: string, name: string, reasons: string[]) => ({
  athleteId: id, displayName: name, email: `${id}@qa.test`, reasons,
  attentionItems: reasons.map((reason) => ({ reason, occurredAt: new Date(Date.now() - 3_600_000).toISOString(), detail: null, handled: false })),
});

async function openToday(page: Page) {
  const handled: string[] = [];
  await page.route('**/api/coach/dashboard**', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: {
        ...await response.json(),
        needsAttention: [
          item('qa-one', 'בדיקה אחת', ['missed_key_session']),
          item('qa-two', 'בדיקה שתיים', ['missed_workouts', 'no_upcoming_plan']),
          item('qa-review', 'בדיקה שלוש', ['workout_to_review']),
        ],
      },
    });
  });
  await page.route('**/api/coach/metric-proposals?**', (route) => route.fulfill({ json: { pendingCount: 0, items: [] } }));
  await page.route('**/api/coach/attention/handled', async (route) => {
    handled.push((route.request().postDataJSON() as { reason: string }).reason);
    await route.fulfill({ json: { handledAt: new Date().toISOString() } });
  });
  await page.goto('/planning');
  await expect(row(page, 'בדיקה אחת')).toBeVisible();
  return handled;
}

const row = (page: Page, name: string) => page.locator('[data-today-row]').filter({ hasText: name });

/** A finger on the row, moved by dx. Without `release` it stays down, so the layer behind the row can be read. */
async function swipe(page: Page, name: string, dx: number, release = true) {
  await row(page, name).evaluate(async (element, { dx, release }) => {
    const box = element.getBoundingClientRect();
    const finger = { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: 200, clientY: box.top + 12 };
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    element.dispatchEvent(new PointerEvent('pointerdown', finger));
    await frame();
    element.dispatchEvent(new PointerEvent('pointermove', { ...finger, clientX: 200 + dx / 2 }));
    await frame();
    element.dispatchEvent(new PointerEvent('pointermove', { ...finger, clientX: 200 + dx }));
    await frame();
    await frame();
    if (release) element.dispatchEvent(new PointerEvent('pointerup', { ...finger, clientX: 200 + dx }));
  }, { dx, release });
}

// Owner 2026-12-20: on the phone a card closes by swipe only (no ✓); on the computer the ✓ is on every card that can close.
test('the ✓ is on every card that can close on the computer, none on the phone, and a review card has none', async ({ page }, info) => {
  await openToday(page);
  const handle = row(page, 'בדיקה אחת').locator('[data-today-handle]');
  if (info.project.name === 'phone') await expect(handle).toBeHidden();
  else await expect(handle).toBeVisible();
  await expect(row(page, 'בדיקה שלוש').locator('[data-today-handle]')).toHaveCount(0);
  await expect(page.getByText('החלקה על שורה מסמנת כטופל')).toHaveCount(0);
});

test.describe('phone', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'A swipe is a touch gesture.'));

  test('a right swipe closes nothing', async ({ page }) => {
    const handled = await openToday(page);
    await swipe(page, 'בדיקה אחת', 160);
    await page.waitForTimeout(300);
    await expect(row(page, 'בדיקה אחת')).toBeVisible();
    expect(handled).toEqual([]);
  });

  test('a short left swipe springs back', async ({ page }) => {
    const handled = await openToday(page);
    await swipe(page, 'בדיקה אחת', -60);
    await page.waitForTimeout(300);
    await expect(row(page, 'בדיקה אחת')).toBeVisible();
    expect(handled).toEqual([]);
  });

  test('a left swipe shows "טופל" and closes the card, with Undo', async ({ page }) => {
    const handled = await openToday(page);
    await swipe(page, 'בדיקה אחת', -120, false);
    const reveal = row(page, 'בדיקה אחת').locator('.g-cm-swipe-reveal');
    await expect(reveal).toContainText('טופל');
    await expect(reveal).toHaveAttribute('data-armed', 'true');
    await row(page, 'בדיקה אחת').evaluate((element) => element.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'touch' })));
    await expect(row(page, 'בדיקה אחת')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'ביטול פעולה' })).toBeVisible();
    expect(handled).toEqual(['missed_key_session']);
  });

  // Owner 2026-12-20: on a card with two reasons, swiping one closed both. Now each reason is its own row.
  test('on a card with two reasons, a swipe closes only the reason swiped', async ({ page }) => {
    const handled = await openToday(page);
    const card = page.locator('[data-today-card]').filter({ hasText: 'בדיקה שתיים' });
    const second = card.locator('[data-today-row][data-reason="no_upcoming_plan"]');
    await second.evaluate(async (element) => {
      const box = element.getBoundingClientRect();
      const finger = { bubbles: true, pointerId: 8, pointerType: 'touch', clientX: 200, clientY: box.top + 12 };
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      element.dispatchEvent(new PointerEvent('pointerdown', finger));
      await frame();
      element.dispatchEvent(new PointerEvent('pointermove', { ...finger, clientX: 140 }));
      await frame();
      element.dispatchEvent(new PointerEvent('pointermove', { ...finger, clientX: 80 }));
      await frame();
      await frame();
    });
    await expect(second.locator('.g-cm-swipe-reveal')).toContainText('טופל');
    await expect(second.locator('.g-cm-swipe-reveal')).not.toContainText('2');
    await second.evaluate((element) => element.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 8, pointerType: 'touch' })));
    await expect(card).toContainText('בדיקה שתיים');
    await expect(card).not.toContainText('אין תוכנית לשבוע הבא');
    expect(handled).toEqual(['no_upcoming_plan']);
  });

  test('a review row says why and stays', async ({ page }) => {
    const handled = await openToday(page);
    await swipe(page, 'בדיקה שלוש', -200, false);
    await expect(row(page, 'בדיקה שלוש').locator('.g-cm-swipe-reveal')).toContainText('נסגר רק בבדיקה');
    await row(page, 'בדיקה שלוש').evaluate((element) => element.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'touch' })));
    await page.waitForTimeout(300);
    await expect(row(page, 'בדיקה שלוש')).toBeVisible();
    expect(handled).toEqual([]);
  });
});
