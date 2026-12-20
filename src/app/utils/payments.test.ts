import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { buildPrimaryNavItems } from '../navigation/primaryNavigation.ts';
import { setLang } from '../i18n/i18n.ts';
import type { PaymentRowDto } from '../api/payments';
import {
  buildPaymentRequest,
  buildPlanRequest,
  countByStatus,
  currentMonth,
  filterRows,
  formatMoney,
  paymentFormProblems,
  paymentStatusLabel,
  planProblems,
  remainingDue,
  rowAction,
  shiftMonth,
  sumRows,
  summarizeMonth,
  isLateRow,
  latestActivePayment,
  formatMonthNames,
  isValidDueDay,
  methodLabel,
  quickPaymentRequest,
} from './payments.ts';

const row = (athleteId: string, athleteName: string, status: PaymentRowDto['status'], due: number, paid: number, groupIds: string[] = []): PaymentRowDto => ({
  athleteId, athleteName, groupIds, due, paid, status, payments: [],
});

const rows = [
  row('a', 'Dana Levi', 'paid', 350, 350, ['g1']),
  row('b', 'Yossi Cohen', 'unpaid', 350, 0, ['g1']),
  row('c', 'Noa Bar', 'partial', 500, 200, ['g2']),
  row('d', 'Eli Mor', 'exempt', 0, 0),
  row('e', 'Tal Ron', 'not_applicable', 0, 0),
];

test('status chip counts: All is every row, the four statuses are counted, not-applicable is only in All', () => {
  assert.deepEqual(countByStatus(rows), { all: 5, paid: 1, unpaid: 1, partial: 1, exempt: 1 });
});

test('filters combine: status, group and search', () => {
  assert.deepEqual(filterRows(rows, { status: 'all', groupId: '', query: '' }).length, 5);
  assert.deepEqual(filterRows(rows, { status: 'unpaid', groupId: '', query: '' }).map((r) => r.athleteId), ['b']);
  assert.deepEqual(filterRows(rows, { status: 'all', groupId: 'g1', query: '' }).map((r) => r.athleteId), ['a', 'b']);
  assert.deepEqual(filterRows(rows, { status: 'all', groupId: '', query: ' noa ' }).map((r) => r.athleteId), ['c']);
  assert.deepEqual(filterRows(rows, { status: 'paid', groupId: 'g2', query: '' }), []);
});

test('totals line sums the rows on screen; remaining due never goes negative; the row action follows the status', () => {
  assert.deepEqual(sumRows(rows), { due: 1200, paid: 550 });
  assert.deepEqual(sumRows(filterRows(rows, { status: 'partial', groupId: '', query: '' })), { due: 500, paid: 200 });
  assert.equal(remainingDue({ due: 500, paid: 200 }), 300);
  assert.equal(remainingDue({ due: 350, paid: 400 }), 0);
  assert.equal(rowAction({ status: 'unpaid' }), 'mark');
  assert.equal(rowAction({ status: 'partial' }), 'add');
  assert.equal(rowAction({ status: 'paid' }), 'details');
  assert.equal(rowAction({ status: 'exempt' }), 'details');
});

test('months: shift across a year, and Hebrew status labels', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.match(currentMonth(new Date(2026, 9, 18)), /^2026-10$/);
  assert.equal(formatMoney(350), '350 ₪');
  assert.equal(formatMoney(1234.5), '1,234.5 ₪');
  setLang('he');
  try {
    assert.equal(paymentStatusLabel('paid'), 'שולם');
    assert.equal(paymentStatusLabel('unpaid'), 'לא שולם');
    assert.equal(paymentStatusLabel('partial'), 'חלקי');
    assert.equal(paymentStatusLabel('exempt'), 'פטור');
  } finally {
    setLang('en');
  }
});

test('payment form: amount, date and method are checked; the request is rounded and trims the note', () => {
  const ok = { amount: '350', paidAt: '2026-10-18', method: 'bit', note: ' ' };
  assert.deepEqual(paymentFormProblems(ok), []);
  assert.deepEqual(paymentFormProblems({ ...ok, amount: '' }), ['amount']);
  assert.deepEqual(paymentFormProblems({ ...ok, amount: '0' }), ['amount']);
  assert.deepEqual(paymentFormProblems({ ...ok, amount: 'abc', paidAt: '18/10/2026', method: 'gold' }), ['amount', 'date', 'method']);
  assert.deepEqual(buildPaymentRequest('a', '2026-10', { ...ok, amount: '350,555', note: ' cash drawer ' }), {
    athleteId: 'a', period: '2026-10', amount: 350.56, paidAt: '2026-10-18', method: 'bit', note: 'cash drawer',
  });
  assert.equal('note' in buildPaymentRequest('a', '2026-10', ok), false);
});

test('payment plan form: fee and billing start month; an exempt athlete needs no fee', () => {
  assert.deepEqual(planProblems({ monthlyFee: '350', billingStartMonth: '2026-10', paymentExempt: false }), []);
  assert.deepEqual(planProblems({ monthlyFee: '', billingStartMonth: '2026-10', paymentExempt: false }), ['fee']);
  assert.deepEqual(planProblems({ monthlyFee: '', billingStartMonth: '2026-10', paymentExempt: true }), []);
  assert.deepEqual(planProblems({ monthlyFee: '350', billingStartMonth: '2026-13', paymentExempt: false }), ['month']);
  assert.deepEqual(buildPlanRequest({ monthlyFee: '350', billingStartMonth: '2026-10', paymentExempt: false }), { monthlyFee: 350, billingStartMonth: '2026-10', paymentExempt: false });
});

// --- Ofir's rule: payment amounts are never shown to athletes --------------------------------------------

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(full.replace(/\\/g, '/'));
  }
  return out;
}

test('no athlete navigation item or athlete route links to payments', () => {
  for (const showCoach of [false, true]) {
    const athleteItems = buildPrimaryNavItems({ isAthlete: true, showCoach, showOwner: false });
    assert.equal(athleteItems.some((item) => /payment/i.test(item.path) || item.key === 'payments'), false);
  }
  const coachItems = buildPrimaryNavItems({ isAthlete: false, showCoach: true, showOwner: false });
  // Payments is a tab of Athletes: the coach primary nav has no Payments item any more.
  assert.equal(coachItems.some((item) => /payment/i.test(item.path) || item.key === ('payments' as string)), false);

  const routes = readFileSync('src/app/routes.tsx', 'utf8');
  // C3: payments is a tab of the coach-only Athletes screen; the old URL redirects there.
  assert.match(routes, /path: "\/planning\/athletes",\s*element: <CoachRoute><PlanningAthletes \/><\/CoachRoute>/);
  assert.doesNotMatch(routes, /PlanningPayments/);
});

test('only coach-side modules import the payments API, helpers and components', () => {
  const allowed = new Set([
    'src/app/api/payments.ts',
    'src/app/utils/payments.ts',
    'src/app/utils/payments.test.ts',
    'src/app/screens/PlanningPayments.tsx',
    'src/app/screens/PlanningAthletes.tsx', // coach route: Payments tab and the coach-only payment dot
    'src/app/components/coach/athlete-view/AthleteDetailsCard.tsx', // coach route: payment plan section of the profile
    'src/app/components/payments/MarkPaymentDialog.tsx',
    'src/app/components/payments/PaymentHistoryDialog.tsx',
    'src/app/components/payments/PaymentPlanCard.tsx',
    'src/app/components/payments/PaymentDaySheet.tsx',
    'src/app/components/payments/PaymentPlanSheet.tsx',
    'src/app/components/payments/PaidUndoToast.tsx',
    'src/app/screens/PlanningDashboard.tsx', // coach Home: the late-payment rows of "Needs you"
    'src/app/components/coach/CoachTodayInbox.tsx', // coach Home: one row per late athlete, ✓ = paid
    'src/app/routes.tsx', // CoachRoute only (asserted above)
  ]);
  const offenders = sourceFiles('src/app').filter((file) => {
    if (allowed.has(file)) return false;
    const text = readFileSync(file, 'utf8');
    return /from ['"][^'"]*(api\/payments|utils\/payments|components\/payments\/|screens\/PlanningPayments)/.test(text);
  });
  assert.deepEqual(offenders, []);

  // Athlete-facing screens never mention money amounts at all.
  const athleteScreens = ['Home', 'Workouts', 'WorkoutDetails', 'TrainingCalendar', 'Progress', 'WorkoutComparison', 'Me', 'ScheduledWorkoutDetails', 'HealthDeclaration'];
  for (const name of athleteScreens) {
    const text = readFileSync(`src/app/screens/${name}.tsx`, 'utf8');
    assert.doesNotMatch(text, /₪|monthlyFee|paymentExempt|api\/payments/, `${name} must not show payment data`);
  }

  const planView = readFileSync('src/app/components/coach/athlete-view/AthleteDetailsCard.tsx', 'utf8');
  assert.match(planView, /<PaymentPlanCard athleteId=/);
});

test('the payments tab: summaries on top, one row per athlete, undo, CSV in the menu, standard controls', () => {
  const screen = readFileSync('src/app/screens/PlanningPayments.tsx', 'utf8');
  assert.match(screen, /<AppSelect/);
  assert.doesNotMatch(screen, /<select/);
  assert.match(screen, /data-testid="payments-summary"/);
  assert.match(screen, /data-testid="payment-row"/);
  assert.match(screen, /<Link to=\{athleteHref\(row\.athleteId\)\}/);
  assert.match(screen, /t\('Mark as paid'\)/);
  assert.match(screen, /voidPayment\(payment\.paymentId, t\('Cancelled by the coach'\)\)/);
  assert.match(screen, /data-testid="payments-menu"/);
  assert.match(screen, /exportPaymentsCsv\(month\)/);
  assert.match(screen, /<DateNavigator/);
  assert.doesNotMatch(screen, /RunCompare/);
});

test('month summary: paid, open and late (an open row of an ended month is late)', () => {
  const october = new Date(2026, 9, 18);
  const open = summarizeMonth(rows, '2026-10', october);
  assert.deepEqual(open.paid, { amount: 550, count: 1 });
  assert.deepEqual(open.open, { amount: 650, count: 2 });
  assert.deepEqual(open.late, { amount: 0, count: 0 });
  const past = summarizeMonth(rows, '2026-09', october);
  assert.deepEqual(past.late, { amount: 650, count: 2 });
  assert.equal(isLateRow({ status: 'paid' }, '2026-09', october), false);
  assert.equal(isLateRow({ status: 'unpaid' }, '2026-10', october), false);
  assert.equal(isLateRow({ status: 'unpaid' }, '2026-09', october), true);
});

test('late comes from the server (the club payment day) when it says so', () => {
  const october = new Date(2026, 9, 18);
  assert.equal(isLateRow({ status: 'unpaid', late: true }, '2026-10', october), true);
  assert.equal(isLateRow({ status: 'unpaid', late: false }, '2026-09', october), false);
  const lateRows = [{ ...row('b', 'Yossi Cohen', 'unpaid', 350, 0), late: true, daysLate: 8 }, { ...row('c', 'Noa Bar', 'partial', 500, 200), late: true, daysLate: 8 }];
  assert.deepEqual(summarizeMonth(lateRows, '2026-10', october).late, { amount: 650, count: 2 });
});

test('one-tap mark: what is open, today, no method; a payment without a method has no label', () => {
  setLang('he');
  assert.deepEqual(quickPaymentRequest('b', '2026-12', 150.004, new Date(2026, 11, 20)), { athleteId: 'b', period: '2026-12', amount: 150, paidAt: '2026-12-20' });
  assert.equal('method' in quickPaymentRequest('b', '2026-12', 150), false);
  assert.equal(methodLabel(''), '');
  assert.equal(methodLabel('bit'), 'ביט');
});

test('payment day: 1 to 28 only; late months read as Hebrew month names', () => {
  setLang('he');
  assert.deepEqual(['1', '10', '28', ' 5 '].map(isValidDueDay), [true, true, true, true]);
  assert.deepEqual(['0', '29', '', 'x', '1.5'].map(isValidDueDay), [false, false, false, false, false]);
  assert.equal(formatMonthNames(['2026-12']), 'דצמבר');
  assert.equal(formatMonthNames(['2026-11', '2026-12']), 'נובמבר ודצמבר');
  assert.equal(formatMonthNames(['2026-10', '2026-11', '2026-12']), 'אוקטובר, נובמבר ודצמבר');
});

test('undo cancels the newest payment that is not voided', () => {
  const payment = (paymentId: string, paidAt: string, voidedAt: string | null = null) => ({ paymentId, athleteId: 'a', period: '2026-10', amount: 100, currency: 'ILS' as const, paidAt, method: 'cash' as const, voidedAt });
  assert.equal(latestActivePayment({ payments: [] }), null);
  assert.equal(latestActivePayment({ payments: [payment('p1', '2026-10-02'), payment('p2', '2026-10-09'), payment('p3', '2026-10-12', '2026-10-13')] })?.paymentId, 'p2');
});

test('no native month input remains (it shows English month names); error codes of the new endpoints have Hebrew text', () => {
  const offenders = sourceFiles('src').filter((file) => /type=["']month["']/.test(readFileSync(file, 'utf8')));
  assert.deepEqual(offenders, []);
  assert.match(readFileSync('src/app/components/payments/PaymentPlanCard.tsx', 'utf8'), /data-testid="plan-start-stepper"/);
  assert.match(readFileSync('src/app/api/client.ts', 'utf8'), /GUARDIAN_REQUIRED: \(\) => t\(/);
});
