// S10-01: pure helpers for the coach payments screen (months, statuses, filters, totals, form rules).
// Payment amounts are coach/owner/admin data. Nothing here is imported by an athlete screen.
import { t, tk, getLocale } from '../i18n/i18n.ts';
import type { PaymentMethod, PaymentRecordDto, PaymentRowDto, PaymentStatus } from '../api/payments';
import type { GlassTone } from '../components/glass/glass-utils.ts';

export const PAYMENT_METHODS: readonly PaymentMethod[] = ['cash', 'bit', 'paybox', 'bank_transfer', 'check', 'other'];

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: tk('Cash'),
  bit: tk('Bit'),
  paybox: tk('PayBox'),
  bank_transfer: tk('Bank transfer'),
  check: tk('Check'),
  other: tk('Other'),
};

/** '' for a payment marked in one tap (no method). */
export function methodLabel(method: string | null | undefined): string {
  if (!method) return '';
  return method in METHOD_LABELS ? t(METHOD_LABELS[method as PaymentMethod]) : t('Other');
}

/** An amount inside a Hebrew sentence (a toast): FSI…PDI keeps "350 ₪" in its own direction. */
export function isolateLtr(text: string): string {
  return `\u2068${text}\u2069`;
}

/** The payment days offered as chips; "Other" takes any day 1-28. */
export const DUE_DAY_CHOICES: readonly number[] = [1, 5, 10, 15];
export const DEFAULT_DUE_DAY = 10;

export function isValidDueDay(value: string): boolean {
  if (!/^\d{1,2}$/.test(value.trim())) return false;
  const day = Number(value);
  return day >= 1 && day <= 28;
}

/** The one-tap "mark as paid": what is still open, today, no method. */
export function quickPaymentRequest(athleteId: string, period: string, amount: number, now: Date = new Date()) {
  return { athleteId, period, amount: Math.round(amount * 100) / 100, paidAt: todayIso(now) };
}

/** "נובמבר ודצמבר": month names (no year) of YYYY-MM periods, oldest first. */
export function formatMonthNames(periods: readonly string[]): string {
  const names = periods.filter((p) => MONTH_PATTERN.test(p)).map((p) => {
    const [year, mon] = p.split('-').map(Number);
    return new Intl.DateTimeFormat(getLocale(), { month: 'long' }).format(new Date(year, mon - 1, 1));
  });
  if (names.length < 2) return names[0] ?? '';
  return t('{list} and {last}', { list: names.slice(0, -1).join(', '), last: names[names.length - 1] });
}

export const STATUS_LABELS: Record<PaymentStatus, string> = {
  paid: tk('Paid'),
  unpaid: tk('Unpaid'),
  partial: tk('Partial'),
  exempt: tk('Exempt'),
  not_applicable: tk('Not applicable'),
};

export const STATUS_TONES: Record<PaymentStatus, GlassTone> = {
  paid: 'good',
  unpaid: 'bad',
  partial: 'partial',
  exempt: 'neutral',
  not_applicable: 'neutral',
};

export function paymentStatusLabel(status: string): string {
  return status in STATUS_LABELS ? t(STATUS_LABELS[status as PaymentStatus]) : t('Not applicable');
}

export type StatusFilter = 'all' | 'paid' | 'unpaid' | 'partial' | 'exempt';
export const STATUS_FILTERS: readonly StatusFilter[] = ['all', 'paid', 'unpaid', 'partial', 'exempt'];

export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
export const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function currentMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [year, mon] = month.split('-').map(Number);
  const date = new Date(year, mon - 1 + delta, 1);
  return currentMonth(date);
}

/** "October 2026" in Hebrew: "אוקטובר 2026". */
export function formatMonthLabel(month: string): string {
  if (!MONTH_PATTERN.test(month)) return month;
  const [year, mon] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(getLocale(), { month: 'long', year: 'numeric' }).format(new Date(year, mon - 1, 1));
}

export function todayIso(now: Date = new Date()): string {
  return `${currentMonth(now)}-${String(now.getDate()).padStart(2, '0')}`;
}

/** 350 -> "350 ₪", 1234.5 -> "1,234.5 ₪". Render inside a dir=ltr span so the sign stays next to the digits. */
export function formatMoney(amount: number | null | undefined): string {
  const value = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)} ₪`;
}

/** 03.10 for a YYYY-MM-DD day. */
export function formatPaidDay(day: string): string {
  const match = DAY_PATTERN.exec(day ?? '');
  return match ? `${day.slice(8, 10)}.${day.slice(5, 7)}` : day ?? '';
}

export function activePayments(row: Pick<PaymentRowDto, 'payments'>): PaymentRecordDto[] {
  return (row.payments ?? []).filter((payment) => !payment.voidedAt);
}

export type StatusCounts = Record<StatusFilter, number>;

/** The chip counts: "All" is every row of the month (including not-applicable ones). */
export function countByStatus(rows: readonly PaymentRowDto[]): StatusCounts {
  const counts: StatusCounts = { all: rows.length, paid: 0, unpaid: 0, partial: 0, exempt: 0 };
  for (const row of rows) {
    if (row.status === 'paid' || row.status === 'unpaid' || row.status === 'partial' || row.status === 'exempt') counts[row.status] += 1;
  }
  return counts;
}

export type PaymentFilters = { status: StatusFilter; groupId: string; query: string };

export function filterRows(rows: readonly PaymentRowDto[], filters: PaymentFilters): PaymentRowDto[] {
  const needle = filters.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.status !== 'all' && row.status !== filters.status) return false;
    if (filters.groupId && !(row.groupIds ?? []).includes(filters.groupId)) return false;
    if (needle && !row.athleteName.toLowerCase().includes(needle)) return false;
    return true;
  });
}

/** The totals line for the rows on screen. */
export function sumRows(rows: readonly PaymentRowDto[]): { due: number; paid: number } {
  let due = 0;
  let paid = 0;
  for (const row of rows) {
    due += row.due || 0;
    paid += row.paid || 0;
  }
  return { due, paid };
}

/** What is still open for a row (never negative: an overpayment is shown as a credit elsewhere). */
export function remainingDue(row: Pick<PaymentRowDto, 'due' | 'paid'>): number {
  return Math.max(0, Math.round(((row.due || 0) - (row.paid || 0)) * 100) / 100);
}

/** Which action a row offers: mark an unpaid month, add to a partial one, or just open the details. */
export function rowAction(row: Pick<PaymentRowDto, 'status'>): 'mark' | 'add' | 'details' {
  if (row.status === 'unpaid') return 'mark';
  if (row.status === 'partial') return 'add';
  return 'details';
}

export type PaymentFormValues = { amount: string; paidAt: string; method: string; note: string };
export type PaymentFormProblem = 'amount' | 'date' | 'method';

export function paymentFormProblems(values: PaymentFormValues): PaymentFormProblem[] {
  const problems: PaymentFormProblem[] = [];
  const amount = Number(values.amount.replace(',', '.'));
  if (!values.amount.trim() || !Number.isFinite(amount) || amount <= 0) problems.push('amount');
  if (!DAY_PATTERN.test(values.paidAt)) problems.push('date');
  if (!PAYMENT_METHODS.includes(values.method as PaymentMethod)) problems.push('method');
  return problems;
}

export function buildPaymentRequest(athleteId: string, period: string, values: PaymentFormValues) {
  const note = values.note.trim();
  return {
    athleteId,
    period,
    amount: Math.round(Number(values.amount.replace(',', '.')) * 100) / 100,
    paidAt: values.paidAt,
    method: values.method as PaymentMethod,
    ...(note ? { note } : {}),
  };
}

export type PlanFormValues = { monthlyFee: string; billingStartMonth: string; paymentExempt: boolean };

export function planProblems(values: PlanFormValues): Array<'fee' | 'month'> {
  const problems: Array<'fee' | 'month'> = [];
  const fee = Number(values.monthlyFee.replace(',', '.'));
  if (!values.paymentExempt && (!values.monthlyFee.trim() || !Number.isFinite(fee) || fee < 0)) problems.push('fee');
  if (!MONTH_PATTERN.test(values.billingStartMonth)) problems.push('month');
  return problems;
}

export function buildPlanRequest(values: PlanFormValues) {
  const fee = Number(values.monthlyFee.replace(',', '.'));
  return {
    monthlyFee: Number.isFinite(fee) && fee >= 0 ? Math.round(fee * 100) / 100 : 0,
    billingStartMonth: values.billingStartMonth,
    paymentExempt: values.paymentExempt,
  };
}

/** A month that already ended (YYYY-MM compares as text). */
export function isPastMonth(month: string, now: Date = new Date()): boolean {
  return MONTH_PATTERN.test(month) && month < currentMonth(now);
}

/**
 * Late = still open after the club's payment day: the server says so (row.late). A server without the field
 * falls back to the old rule, an open row of a month that already ended.
 */
export function isLateRow(row: Pick<PaymentRowDto, 'status' | 'late'>, month: string, now: Date = new Date()): boolean {
  if (typeof row.late === 'boolean') return row.late;
  return (row.status === 'unpaid' || row.status === 'partial') && isPastMonth(month, now);
}

export type MonthSummary = {
  paid: { amount: number; count: number };
  open: { amount: number; count: number };
  late: { amount: number; count: number };
};

/** The three tiles on top: paid, still open (late rows included in open), and late among them. */
export function summarizeMonth(rows: readonly PaymentRowDto[], month: string, now: Date = new Date()): MonthSummary {
  const summary: MonthSummary = { paid: { amount: 0, count: 0 }, open: { amount: 0, count: 0 }, late: { amount: 0, count: 0 } };
  for (const row of rows) {
    summary.paid.amount += row.paid || 0;
    if (row.status === 'paid') summary.paid.count += 1;
    if (row.status === 'unpaid' || row.status === 'partial') {
      const remaining = remainingDue(row);
      summary.open.amount += remaining;
      summary.open.count += 1;
      if (isLateRow(row, month, now)) {
        summary.late.amount += remaining;
        summary.late.count += 1;
      }
    }
  }
  return summary;
}

/** The newest payment that is not voided: what "undo" cancels. */
export function latestActivePayment(row: Pick<PaymentRowDto, 'payments'>): PaymentRecordDto | null {
  return [...activePayments(row)].sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || '') || (b.createdAt || '').localeCompare(a.createdAt || ''))[0] ?? null;
}
