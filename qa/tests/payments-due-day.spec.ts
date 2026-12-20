import { expect, test, type Page, type Route } from '@playwright/test';
import { authFile } from './qa-env';

// Payments (owner 2026-12-20): a club payment day (10), an athlete still open after it is late, and each late athlete
// is a row of its own in "Needs you" on the coach's Home, where ✓ ("Handled") = paid. One tap marks a payment (no
// method) and offers Undo. The payment endpoints are answered here: nothing is written anywhere.
test.use({ serviceWorkers: 'block' });

// The worst case: the longest name, two late months.
const LONG = 'יונתן שפירא-רוזנברג בן דוד';
const late = {
  dueDay: 10,
  items: [
    { athleteId: 'a-long', athleteName: LONG, remaining: 700, daysLate: 40, months: [
      { period: '2026-11', remaining: 350, dueDate: '2026-11-10' },
      { period: '2026-12', remaining: 350, dueDate: '2026-12-10' },
    ] },
    { athleteId: 'a-noa', athleteName: 'נועה לוי', remaining: 150, daysLate: 10, months: [{ period: '2026-12', remaining: 150, dueDate: '2026-12-10' }] },
  ],
};

const row = (athleteId: string, athleteName: string, status: string, due: number, paid: number, isLate = false) => ({
  athleteId, athleteName, groupIds: [], due, paid, status, late: isLate, daysLate: isLate ? 10 : 0,
  payments: paid > 0 ? [{ paymentId: `p-${athleteId}`, athleteId, period: '2026-12', amount: paid, currency: 'ILS', paidAt: '2026-12-03', method: status === 'paid' ? '' : 'bit' }] : [],
});

const month = {
  month: '2026-12', dueDay: 10, dueDate: '2026-12-10',
  totals: { due: 1400, paid: 550, count: { paid: 1, unpaid: 1, partial: 1, exempt: 0 } },
  rows: [
    row('a-long', LONG, 'unpaid', 350, 0, true), row('a-noa', 'נועה לוי', 'partial', 350, 200, true), row('a-maya', 'מאיה בר', 'paid', 350, 350),
    // No monthly amount yet: set right from this row (owner 2026-12-20).
    row('a-tal', 'טל מזרחי', 'not_applicable', 0, 0),
  ],
};

type Calls = { created: Record<string, unknown>[]; voided: string[]; settings: Record<string, unknown>[] };

async function answerPayments(page: Page): Promise<Calls> {
  const calls: Calls = { created: [], voided: [], settings: [] };
  let next = 0;
  await page.route('**/api/coach/payments**', async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/payments/late')) return route.fulfill({ json: late });
    if (path.endsWith('/payments/settings')) {
      if (request.method() === 'PUT') {
        const body = request.postDataJSON() as Record<string, unknown>;
        calls.settings.push(body);
        return route.fulfill({ json: body });
      }
      return route.fulfill({ json: { dueDay: 10 } });
    }
    if (path.endsWith('/void')) {
      calls.voided.push(path.split('/').at(-2) ?? '');
      return route.fulfill({ json: {} });
    }
    if (path.endsWith('/payments') && request.method() === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown>;
      calls.created.push(body);
      next += 1;
      return route.fulfill({ status: 201, json: { ...body, paymentId: `new-${next}`, currency: 'ILS', method: '' } });
    }
    if (path.endsWith('/payments')) return route.fulfill({ json: month });
    return route.continue();
  });
  return calls;
}

test.describe('coach', () => {
  test.use({ storageState: authFile('coach') });

  test('Home: one row per late athlete, last in "Needs you"; ✓ pays every late month, Undo voids them', async ({ page }, info) => {
    test.setTimeout(90_000);
    const calls = await answerPayments(page);
    await page.goto('/planning');
    const rows = page.getByTestId('late-payment-row');
    await expect(rows).toHaveCount(2, { timeout: 30_000 });
    const first = rows.first();
    await expect(first).toContainText(LONG);
    await expect(first).toContainText('לא התקבל תשלום על נובמבר ודצמבר');
    await expect(first).toContainText('באיחור 40 ימים');
    await expect(rows.nth(1)).toContainText('באיחור 10 ימים');
    await expect(page.getByTestId('brand-splash')).toHaveCount(0);
    // The longest name stays on one line and nothing overflows the row.
    const overflow = await first.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await first.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`home-${info.project.name}.png`) });

    await first.getByTestId('late-payment-paid').click();
    await expect(page.getByTestId('paid-toast')).toContainText('סומן כשולם');
    await expect(rows).toHaveCount(1);
    expect(calls.created.map((c) => [c.athleteId, c.period, c.amount])).toEqual([['a-long', '2026-11', 350], ['a-long', '2026-12', 350]]);
    expect(calls.created.every((c) => !('method' in c))).toBe(true);
    await page.screenshot({ path: info.outputPath(`home-paid-${info.project.name}.png`) });

    await page.getByTestId('paid-undo').click();
    await expect.poll(() => calls.voided).toEqual(['new-1', 'new-2']);
    await expect(rows).toHaveCount(2);
  });

  test('Payments tab: the payment day line, "late N days", one-tap mark with Undo, and the day sheet', async ({ page }, info) => {
    test.setTimeout(90_000);
    const calls = await answerPayments(page);
    await page.goto('/planning/athletes?tab=payments');
    const day = page.getByTestId('payment-day');
    await expect(day).toContainText('יום תשלום: 10 בחודש', { timeout: 30_000 });
    const list = page.getByTestId('payments-list');
    await expect(list).toContainText('באיחור 10 ימים');
    await expect(page.getByTestId('brand-splash')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`tab-${info.project.name}.png`), fullPage: true });

    // Partial: one tap pays what is still open (150), today, no method.
    await list.getByTestId('payment-row').nth(1).getByTestId('mark-paid').click();
    await expect(page.getByTestId('paid-toast')).toContainText('סומן כשולם · נועה לוי');
    expect(calls.created).toHaveLength(1);
    expect(calls.created[0]).toMatchObject({ athleteId: 'a-noa', period: '2026-12', amount: 150 });
    expect('method' in calls.created[0]).toBe(false);
    await page.getByTestId('paid-undo').click();
    await expect.poll(() => calls.voided).toEqual(['new-1']);

    await page.getByTestId('payment-day-change').click();
    const sheet = page.getByTestId('payment-day-sheet');
    await expect(sheet).toContainText('יום תשלום');
    await sheet.getByRole('radio', { name: '5', exact: true }).or(sheet.getByRole('button', { name: '5', exact: true })).first().click();
    await page.screenshot({ path: info.outputPath(`sheet-${info.project.name}.png`) });
    await page.getByTestId('payment-day-save').click();
    await expect.poll(() => calls.settings).toEqual([{ dueDay: 5 }]);
  });

  test('Payments tab: the monthly amount is set right from the athlete row (no trip to the athlete page)', async ({ page }, info) => {
    test.setTimeout(90_000);
    await answerPayments(page);
    const saved: Record<string, unknown>[] = [];
    await page.route('**/api/coach/athletes/*/payment-plan', async (route) => {
      if (route.request().method() === 'PUT') {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        saved.push({ athleteId: new URL(route.request().url()).pathname.split('/').at(-2), ...body });
        return route.fulfill({ json: body });
      }
      const athleteId = new URL(route.request().url()).pathname.split('/').at(-2);
      return route.fulfill({ json: athleteId === 'a-tal'
        ? { monthlyFee: null, billingStartMonth: '', paymentExempt: false }
        : { monthlyFee: 350, billingStartMonth: '2026-09', paymentExempt: false } });
    });
    await page.goto('/planning/athletes?tab=payments');
    const tal = page.getByTestId('payment-row').filter({ hasText: 'טל מזרחי' });
    await expect(tal.getByTestId('set-fee')).toHaveText('הגדרת סכום', { timeout: 30_000 });
    await expect(page.getByTestId('brand-splash')).toHaveCount(0);

    // No plan yet: the amount and the first month billed (the month on screen).
    await tal.getByTestId('set-fee').click();
    const sheet = page.getByTestId('payment-plan-sheet');
    await expect(sheet).toContainText('מנוי חודשי');
    await expect(sheet).toContainText('טל מזרחי');
    await expect(sheet.getByTestId('payment-plan-start')).toContainText('דצמבר 2026');
    await page.getByTestId('payment-plan-save').click();
    await expect(sheet).toContainText('יש להזין סכום חודשי');
    await sheet.getByTestId('payment-plan-fee').locator('input').fill('350');
    await page.waitForTimeout(500);
    await page.screenshot({ path: info.outputPath(`plan-new-${info.project.name}.png`) });
    await page.getByTestId('payment-plan-save').click();
    await expect(sheet).toHaveCount(0);
    expect(saved).toEqual([{ athleteId: 'a-tal', monthlyFee: 350, billingStartMonth: '2026-12', paymentExempt: false }]);

    // An athlete with a plan: tapping the amount opens it; a change applies from next month (no start month).
    const maya = page.getByTestId('payment-row').filter({ hasText: 'מאיה בר' });
    await maya.getByTestId('payment-row-fee').click();
    await expect(sheet.getByTestId('payment-plan-fee').locator('input')).toHaveValue('350');
    await expect(sheet).toContainText('סכום חדש חל מהחודש הבא');
    await expect(sheet.getByTestId('payment-plan-start')).toHaveCount(0);
    await page.waitForTimeout(500); // the dialog's open animation
    await page.screenshot({ path: info.outputPath(`plan-edit-${info.project.name}.png`) });
    await sheet.getByTestId('payment-plan-fee').locator('input').fill('400');
    await page.getByTestId('payment-plan-save').click();
    await expect.poll(() => saved.length).toBe(2);
    expect(saved[1]).toMatchObject({ athleteId: 'a-maya', monthlyFee: 400 });
  });
});
