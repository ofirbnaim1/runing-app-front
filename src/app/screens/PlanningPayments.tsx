// S10-01: coach "Payments" screen: who paid for a month, mark a payment, void it, history, CSV.
// Coach / owner / admin only (CoachRoute). Athletes have no route here and never see amounts.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Download, MoreHorizontal, Search, Wallet } from 'lucide-react';
import { createPayment, fetchPaymentsMonth, exportPaymentsCsv, voidPayment, type PaymentRowDto, type PaymentsMonthDto } from '../api/payments';
import { PaymentDaySheet } from '../components/payments/PaymentDaySheet';
import { PaymentPlanSheet } from '../components/payments/PaymentPlanSheet';
import { PaidUndoToast, type PaidToast } from '../components/payments/PaidUndoToast';
import { getPlanningGroups } from '../api/coach';
import type { AthleteGroup } from '../api/planning-contracts';
import { toApiError } from '../api/client';
import { AppSelect, DateNavigator, GlassCard, GlassEmptyState, GlassErrorState, GlassLoadingState, StatTile, ToneBadge } from '../components/glass';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../components/ui/dropdown-menu';
import { athleteViewSearch } from '../navigation/athleteViewUrl';
import { MarkPaymentDialog } from '../components/payments/MarkPaymentDialog';
import { PaymentHistoryDialog } from '../components/payments/PaymentHistoryDialog';
import { getPlanningSession } from '../planning-session';
import { t, tn } from '../i18n/i18n.ts';
import { saveBlob } from '../utils/download';
import {
  STATUS_FILTERS,
  STATUS_TONES,
  countByStatus,
  isLateRow,
  latestActivePayment,
  summarizeMonth,
  currentMonth,
  filterRows,
  formatMoney,
  isolateLtr,
  formatMonthLabel,
  formatPaidDay,
  methodLabel,
  paymentStatusLabel,
  DEFAULT_DUE_DAY,
  quickPaymentRequest,
  remainingDue,
  rowAction,
  shiftMonth,
  activePayments,
  type StatusFilter,
} from '../utils/payments.ts';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; data: PaymentsMonthDto }
  | { kind: 'forbidden' }
  | { kind: 'error'; message: string };

const FILTER_LABELS: Record<StatusFilter, () => string> = {
  all: () => t('All'),
  paid: () => t('Paid'),
  unpaid: () => t('Unpaid'),
  partial: () => t('Partial'),
  exempt: () => t('Exempt'),
};

function lastPaymentText(row: PaymentRowDto): string {
  const latest = activePayments(row).sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || ''))[0];
  if (!latest) return '';
  const method = methodLabel(latest.method);
  return method ? `${method} · ${formatPaidDay(latest.paidAt)}` : formatPaidDay(latest.paidAt);
}

const athleteHref = (athleteId: string) => `/planning/athlete-view${athleteViewSearch({ view: 'athlete', athleteId, groupId: '' })}`;

/**
 * Coach-only payments body, the "Payments" tab of the Athletes screen: month summaries on top, one row per
 * athlete (name links to the athlete view, amount, status, "Mark as paid" with undo), CSV in the menu.
 * Amounts exist only here and in the coach athlete profile; no athlete screen imports this module.
 */
export function PlanningPaymentsPanel() {
  const [month, setMonth] = useState(currentMonth());
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [groupId, setGroupId] = useState('');
  const [query, setQuery] = useState('');
  const [markRow, setMarkRow] = useState<PaymentRowDto | null>(null);
  const [historyRow, setHistoryRow] = useState<PaymentRowDto | null>(null);
  // The monthly amount, set right here (owner 2026-12-20): no trip to the athlete's page.
  const [planRow, setPlanRow] = useState<PaymentRowDto | null>(null);
  const [undoId, setUndoId] = useState('');
  const [undoBusy, setUndoBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [daySheetOpen, setDaySheetOpen] = useState(false);
  const [markingId, setMarkingId] = useState('');
  const [paidToast, setPaidToast] = useState<PaidToast | null>(null);
  const thisMonth = currentMonth();

  const load = useCallback(async (target: string, showLoading = true) => {
    if (showLoading) setState({ kind: 'loading' });
    try {
      const data = await fetchPaymentsMonth(target);
      setState({ kind: 'ready', data });
    } catch (err) {
      const httpStatus = (err as { response?: { status?: number } } | null)?.response?.status;
      setState(httpStatus === 403 ? { kind: 'forbidden' } : { kind: 'error', message: toApiError(err).message });
    }
  }, []);

  useEffect(() => {
    setUndoId('');
    void load(month);
  }, [load, month]);

  useEffect(() => {
    const { clubId } = getPlanningSession();
    if (!clubId) return;
    getPlanningGroups(clubId)
      .then((response) => setGroups(response.items.filter((group) => group.status !== 'archived')))
      .catch(() => setGroups([]));
  }, []);

  const rows = state.kind === 'ready' ? state.data.rows : [];
  const dueDay = state.kind === 'ready' ? state.data.dueDay ?? DEFAULT_DUE_DAY : DEFAULT_DUE_DAY;
  const counts = useMemo(() => countByStatus(rows), [rows]);
  const summary = useMemo(() => summarizeMonth(rows, month), [rows, month]);
  const visible = useMemo(() => filterRows(rows, { status, groupId, query }), [rows, status, groupId, query]);
  const groupName = useMemo(() => new Map(groups.map((group) => [group.groupId, group.name])), [groups]);
  const groupLabel = (row: PaymentRowDto) => (row.groupIds ?? []).map((id) => groupName.get(id)).filter(Boolean).join(', ');

  const groupOptions = [{ value: '', label: t('All groups') }, ...groups.map((group) => ({ value: group.groupId, label: group.name }))];

  const exportCsv = async () => {
    try {
      setExporting(true);
      setActionError('');
      saveBlob(await exportPaymentsCsv(month), `payments-${month}.csv`);
    } catch (err) {
      setActionError(toApiError(err).message);
    } finally {
      setExporting(false);
    }
  };

  const undoPayment = async (row: PaymentRowDto) => {
    const payment = latestActivePayment(row);
    if (!payment) return;
    try {
      setUndoBusy(true);
      setActionError('');
      await voidPayment(payment.paymentId, t('Cancelled by the coach'));
      setUndoId('');
      await load(month, false);
    } catch (err) {
      setActionError(toApiError(err).message);
    } finally {
      setUndoBusy(false);
    }
  };

  /** One tap: what is still open, today, no method. A toast offers Undo; "Details" opens the full form. */
  const markPaid = async (row: PaymentRowDto) => {
    const amount = remainingDue(row) || row.due;
    if (amount <= 0) return;
    try {
      setMarkingId(row.athleteId);
      setActionError('');
      const record = await createPayment(quickPaymentRequest(row.athleteId, month, amount));
      setPaidToast({ text: t('Marked as paid · {name} · {amount}', { name: row.athleteName, amount: isolateLtr(formatMoney(amount)) }), paymentIds: [record.paymentId] });
      await load(month, false);
    } catch (err) {
      setActionError(toApiError(err).message);
    } finally {
      setMarkingId('');
    }
  };

  const renderStatus = (row: PaymentRowDto) => (
    isLateRow(row, month)
      ? <ToneBadge tone="bad">{row.daysLate ? tn(row.daysLate, 'Late {count} day', 'Late {count} days') : t('Late')}</ToneBadge>
      : <ToneBadge tone={STATUS_TONES[row.status] ?? 'neutral'}>{paymentStatusLabel(row.status)}</ToneBadge>
  );

  const renderActions = (row: PaymentRowDto) => {
    const action = rowAction(row);
    const canUndo = latestActivePayment(row) !== null;
    if (undoId === row.athleteId) {
      return (
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2" role="group" aria-label={t('Cancel this payment?')}>
          <span className="g-small g-sub">{t('Cancel this payment?')}</span>
          <button type="button" className="g-btn g-btn-danger g-btn-sm" disabled={undoBusy} onClick={() => void undoPayment(row)}>{undoBusy ? t('Saving…') : t('Confirm')}</button>
          <button type="button" className="g-btn g-btn-sm" disabled={undoBusy} onClick={() => setUndoId('')}>{t('Back')}</button>
        </div>
      );
    }
    return (
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
        {row.status === 'not_applicable' ? (
          <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={() => setPlanRow(row)} data-testid="set-fee">{t('Set amount')}</button>
        ) : null}
        {action !== 'details' ? (
          <button type="button" className="g-btn g-btn-accent g-btn-sm" disabled={markingId === row.athleteId} onClick={() => void markPaid(row)} data-testid="mark-paid">
            {markingId === row.athleteId ? t('Saving…') : t('Mark as paid')}
          </button>
        ) : null}
        {canUndo ? (
          <button type="button" className="g-btn g-btn-sm" onClick={() => setUndoId(row.athleteId)} data-testid="undo-payment">{t('Undo payment')}</button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="g-icon-btn shrink-0" title={t('More actions')} aria-label={t('More actions for {name}', { name: row.athleteName })}>
              <MoreHorizontal aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8} className="z-[60] w-52">
            {action !== 'details' ? (
              <DropdownMenuItem onClick={() => setMarkRow(row)} data-testid="payment-details">{t('Another amount or date')}</DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onClick={() => setPlanRow(row)} data-testid="payment-plan-menu">{t('Monthly subscription')}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setHistoryRow(row)}>{t('Payment history')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  };

  const money = (value: number) => <span dir="ltr">{formatMoney(value)}</span>;
  const tileClass = 'p-3 lg:p-4 lg:[&_.g-num]:text-[26px]';

  return (
    <div className="g-page-stack flex min-w-0 flex-col" data-testid="planning-payments">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <DateNavigator
          label={formatMonthLabel(month)}
          prevLabel={t('Previous month')}
          nextLabel={t('Next month')}
          onPrev={() => setMonth(shiftMonth(month, -1))}
          onNext={() => setMonth(shiftMonth(month, 1))}
          nextDisabled={month >= shiftMonth(thisMonth, 1)}
          onToday={() => setMonth(thisMonth)}
          isCurrent={month === thisMonth}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="g-icon-btn shrink-0" title={t('More actions')} aria-label={t('More actions')} data-testid="payments-menu">
              <MoreHorizontal aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8} className="z-[60] w-52">
            <DropdownMenuItem disabled={exporting || state.kind !== 'ready'} onClick={() => void exportCsv()}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting ? t('Preparing…') : t('Export to CSV')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {actionError ? <p role="alert" className="g-small m-0 text-missed">{actionError}</p> : null}

      {state.kind === 'ready' ? (
        <GlassCard padding="none" className="flex min-w-0 items-center justify-between gap-3 px-4 py-2" data-testid="payment-day">
          <span className="t-body min-w-0 text-g-text-2">
            {t('Payment day:')} <b className="text-g-text">{t('{day} of the month', { day: dueDay })}</b>
          </span>
          <button type="button" className="g-btn g-btn-sm shrink-0" onClick={() => setDaySheetOpen(true)} data-testid="payment-day-change">{t('Change')}</button>
        </GlassCard>
      ) : null}

      {state.kind === 'ready' && rows.length > 0 ? (
        <div className="grid min-w-0 grid-cols-3 gap-2 lg:gap-3" data-testid="payments-summary">
          <StatTile variant="glass" size="sm" tone="good" label={t('Paid')} value={money(summary.paid.amount)}
            sub={tn(summary.paid.count, '{count} athlete', '{count} athletes')} className={tileClass} />
          <StatTile variant="glass" size="sm" tone="partial" label={t('Still open')} value={money(summary.open.amount)}
            sub={tn(summary.open.count, '{count} athlete', '{count} athletes')} className={tileClass} />
          <StatTile variant="glass" size="sm" tone={summary.late.count > 0 ? 'bad' : 'default'} label={t('Late')} value={money(summary.late.amount)}
            sub={tn(summary.late.count, '{count} athlete', '{count} athletes')} className={tileClass} />
        </div>
      ) : null}

      <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center">
        <label className="g-search min-w-0 lg:w-72">
          <Search className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
          <span className="sr-only">{t('Search athletes')}</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('Search athletes')} />
        </label>
        {groups.length > 0 ? (
          <AppSelect className="min-w-0 lg:w-56" aria-label={t('Group')} value={groupId} onChange={setGroupId} options={groupOptions} />
        ) : null}
        <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label={t('Payment status')}>
          {STATUS_FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              className="g-chip g-chip-sm g-glass"
              aria-pressed={status === value}
              onClick={() => setStatus(value)}
              data-testid={`status-filter-${value}`}
            >
              {FILTER_LABELS[value]()}
              <span className="g-num" dir="ltr">{counts[value]}</span>
            </button>
          ))}
        </div>
      </div>

      {state.kind === 'loading' ? <GlassLoadingState label={t('Loading payments…')} /> : null}
      {state.kind === 'forbidden' ? (
        <GlassEmptyState icon={<Wallet />} title={t('You do not have access to payments')} description={t('Payments are managed by the assigned coach and the club owner.')} />
      ) : null}
      {state.kind === 'error' ? <GlassErrorState title={t('Could not load payments')} description={state.message} onRetry={() => void load(month)} /> : null}

      {state.kind === 'ready' && rows.length === 0 ? (
        <GlassEmptyState icon={<Wallet />} title={t('No athletes to bill for this month.')} description={t('Set a monthly fee in an athlete profile to start tracking payments.')} />
      ) : null}
      {state.kind === 'ready' && rows.length > 0 && visible.length === 0 ? (
        <GlassEmptyState title={t('No athletes match these filters.')} description={t('Clear the search or pick another status.')} />
      ) : null}

      {state.kind === 'ready' && visible.length > 0 ? (
        <GlassCard padding="none" as="section" aria-label={t('Payments')} className="min-w-0 overflow-hidden" data-testid="payments-list">
          <ul className="m-0 list-none p-0">
            {visible.map((row) => {
              const group = groupLabel(row);
              const last = lastPaymentText(row);
              const amount = row.status === 'exempt' || row.status === 'not_applicable' ? null : row.due;
              return (
                <li
                  key={row.athleteId}
                  className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-g-hair px-4 py-3 first:border-t-0 lg:grid-cols-[minmax(0,1fr)_7rem_7rem_auto] lg:gap-x-4"
                  data-testid="payment-row"
                >
                  <div className="flex min-w-0 flex-col">
                    <Link to={athleteHref(row.athleteId)} className="g-link t-body min-w-0 break-words font-semibold text-g-text">{row.athleteName}</Link>
                    {group || last ? (
                      <span className="g-small g-muted break-words">
                        {group}
                        {last ? <span className="whitespace-nowrap">{group ? ' · ' : ''}{last}</span> : null}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex min-w-0 flex-col items-end text-end lg:items-start lg:text-start">
                    <button
                      type="button"
                      className={`g-num t-body cursor-pointer border-0 bg-transparent p-0 font-semibold text-g-text hover:text-g-accent${amount === null ? '' : ' underline decoration-dotted decoration-1 underline-offset-4'}`}
                      onClick={() => setPlanRow(row)}
                      aria-label={t('Monthly subscription: {name}', { name: row.athleteName })}
                      data-testid="payment-row-fee"
                    >
                      {amount === null ? '—' : money(amount)}
                    </button>
                    {row.status === 'partial' ? <span className="g-small g-muted">{t('Paid')} {money(row.paid)}</span> : null}
                  </div>
                  <div className="col-span-2 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 lg:contents">
                    <div className="flex min-w-0 items-center">{renderStatus(row)}</div>
                    <div className="flex min-w-0 justify-end">{renderActions(row)}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </GlassCard>
      ) : null}

      <MarkPaymentDialog
        open={Boolean(markRow)}
        onOpenChange={(open) => !open && setMarkRow(null)}
        row={markRow}
        period={month}
        onSaved={() => void load(month, false)}
      />
      <PaymentHistoryDialog
        open={Boolean(historyRow)}
        onOpenChange={(open) => !open && setHistoryRow(null)}
        athlete={historyRow}
        onChanged={() => void load(month, false)}
      />
      <PaymentDaySheet open={daySheetOpen} onOpenChange={setDaySheetOpen} dueDay={dueDay} onSaved={() => void load(month, false)} />
      <PaymentPlanSheet
        open={Boolean(planRow)}
        onOpenChange={(open) => !open && setPlanRow(null)}
        athleteId={planRow?.athleteId ?? ''}
        athleteName={planRow?.athleteName ?? ''}
        month={month}
        onSaved={() => void load(month, false)}
      />
      <PaidUndoToast toast={paidToast} onClose={() => setPaidToast(null)} onUndone={() => void load(month, false)} />
    </div>
  );
}
