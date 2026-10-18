// S10-01: coach "Payments" screen: who paid for a month, mark a payment, void it, history, CSV.
// Coach / owner / admin only (CoachRoute). Athletes have no route here and never see amounts.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Search, Wallet } from 'lucide-react';
import { fetchPaymentsMonth, exportPaymentsCsv, type PaymentRowDto, type PaymentsMonthDto } from '../api/payments';
import { getPlanningGroups } from '../api/coach';
import type { AthleteGroup } from '../api/planning-contracts';
import { toApiError } from '../api/client';
import { AppSelect, GlassCard, GlassEmptyState, GlassErrorState, GlassLoadingState, PageHeader, ToneBadge } from '../components/glass';
import { MarkPaymentDialog } from '../components/payments/MarkPaymentDialog';
import { PaymentHistoryDialog } from '../components/payments/PaymentHistoryDialog';
import { getPlanningSession } from '../planning-session';
import { t } from '../i18n/i18n.ts';
import { saveBlob } from '../utils/download';
import {
  STATUS_FILTERS,
  STATUS_TONES,
  countByStatus,
  currentMonth,
  filterRows,
  formatMoney,
  formatMonthLabel,
  formatPaidDay,
  methodLabel,
  paymentStatusLabel,
  rowAction,
  shiftMonth,
  sumRows,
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

function Money({ value, className }: { value: number; className?: string }) {
  return <span className={`g-num ${className ?? ''}`} dir="ltr">{formatMoney(value)}</span>;
}

function lastPaymentText(row: PaymentRowDto): string {
  const latest = activePayments(row).sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || ''))[0];
  return latest ? `${methodLabel(latest.method)} · ${formatPaidDay(latest.paidAt)}` : '';
}

/**
 * Coach-only payments body. It renders inside the Athletes screen ("Payments" tab) and, for the old
 * /planning/payments URL, under its own header (PlanningPayments below).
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
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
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
  const counts = useMemo(() => countByStatus(rows), [rows]);
  const visible = useMemo(() => filterRows(rows, { status, groupId, query }), [rows, status, groupId, query]);
  const totals = useMemo(() => sumRows(visible), [visible]);
  const groupName = useMemo(() => new Map(groups.map((group) => [group.groupId, group.name])), [groups]);
  const groupLabel = (row: PaymentRowDto) => (row.groupIds ?? []).map((id) => groupName.get(id)).filter(Boolean).join(', ');

  const groupOptions = [{ value: '', label: t('All groups') }, ...groups.map((group) => ({ value: group.groupId, label: group.name }))];

  const exportCsv = async () => {
    try {
      setExporting(true);
      setExportError('');
      saveBlob(await exportPaymentsCsv(month), `payments-${month}.csv`);
    } catch (err) {
      setExportError(toApiError(err).message);
    } finally {
      setExporting(false);
    }
  };

  const renderActions = (row: PaymentRowDto) => {
    const action = rowAction(row);
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {action !== 'details' ? (
          <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={() => setMarkRow(row)}>
            {action === 'mark' ? t('Mark as paid') : t('Add payment')}
          </button>
        ) : null}
        <button type="button" className="g-btn g-btn-sm" onClick={() => setHistoryRow(row)}>{t('Details')}</button>
      </div>
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:gap-5" data-testid="planning-payments">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <p className="g-small g-muted m-0">{t('Who paid and when. Visible to coaches and club owners only.')}</p>
        <button type="button" className="g-btn g-btn-sm" onClick={() => void exportCsv()} disabled={exporting || state.kind !== 'ready'}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {exporting ? t('Preparing…') : t('Export to CSV')}
        </button>
      </div>
      {exportError ? <p role="alert" className="g-small m-0 text-missed">{exportError}</p> : null}

      <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label={`${t('Month')}: ${formatMonthLabel(month)}`}>
          <button type="button" className="g-icon-btn" aria-label={t('Previous month')} onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </button>
          <span className="g-small min-w-[8.5rem] text-center font-semibold text-g-text" aria-live="polite">{formatMonthLabel(month)}</span>
          <button type="button" className="g-icon-btn disabled:cursor-not-allowed disabled:opacity-40" aria-label={t('Next month')} disabled={month >= shiftMonth(thisMonth, 1)} onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </button>
          {month !== thisMonth ? <button type="button" className="g-btn g-btn-sm" onClick={() => setMonth(thisMonth)}>{t('This month')}</button> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
          {groups.length > 0 ? (
            <AppSelect className="min-w-0 sm:w-56" aria-label={t('Group')} value={groupId} onChange={setGroupId} options={groupOptions} />
          ) : null}
          <label className="g-search min-w-0 lg:w-72">
            <Search className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
            <span className="sr-only">{t('Search athletes')}</span>
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('Search athletes')} />
          </label>
        </div>
      </div>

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
        <>
          <GlassCard padding="none" as="section" aria-label={t('Payments')} className="hidden min-w-0 lg:block">
            <div className="g-table-scroll">
              <table className="g-table" data-testid="payments-table">
                <thead>
                  <tr>
                    <th scope="col">{t('Athlete')}</th>
                    <th scope="col">{t('Group')}</th>
                    <th scope="col">{t('Due')}</th>
                    <th scope="col">{t('Paid')}</th>
                    <th scope="col">{t('Status')}</th>
                    <th scope="col">{t('Last payment')}</th>
                    <th scope="col"><span className="sr-only">{t('Actions')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <tr key={row.athleteId}>
                      <td><span className="break-words text-g-text">{row.athleteName}</span></td>
                      <td className="g-sub">{groupLabel(row) || '—'}</td>
                      <td><Money value={row.due} /></td>
                      <td><Money value={row.paid} /></td>
                      <td><ToneBadge tone={STATUS_TONES[row.status] ?? 'neutral'}>{paymentStatusLabel(row.status)}</ToneBadge></td>
                      <td className="g-sub g-num"><span dir="ltr">{lastPaymentText(row) || '—'}</span></td>
                      <td>{renderActions(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassCard>

          <ul className="m-0 flex min-w-0 list-none flex-col gap-3 p-0 lg:hidden" aria-label={t('Payments')} data-testid="payments-cards">
            {visible.map((row) => (
              <GlassCard key={row.athleteId} as="li" padding="sm" className="flex min-w-0 flex-col gap-3">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="g-h3 break-words">{row.athleteName}</span>
                    {groupLabel(row) ? <span className="g-small g-muted break-words">{groupLabel(row)}</span> : null}
                  </div>
                  <ToneBadge tone={STATUS_TONES[row.status] ?? 'neutral'} className="shrink-0">{paymentStatusLabel(row.status)}</ToneBadge>
                </div>
                <div className="grid min-w-0 grid-cols-2 gap-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="g-small g-muted">{t('Due')}</span>
                    <Money value={row.due} className="text-base font-semibold text-g-text" />
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="g-small g-muted">{t('Paid')}</span>
                    <Money value={row.paid} className="text-base font-semibold text-g-text" />
                    {lastPaymentText(row) ? <span className="g-small g-muted g-num" dir="ltr">{lastPaymentText(row)}</span> : null}
                  </div>
                </div>
                {renderActions(row)}
              </GlassCard>
            ))}
          </ul>

          <GlassCard padding="sm" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1" data-testid="payments-totals">
            <span className="g-small g-sub">{t('Total paid')}</span>
            <Money value={totals.paid} className="text-base font-semibold text-g-text" />
            <span className="g-small g-sub">{t('out of')}</span>
            <Money value={totals.due} className="text-base font-semibold text-g-text" />
          </GlassCard>
        </>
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
    </div>
  );
}

/** The old /planning/payments screen: the same body under its own header. */
export function PlanningPayments() {
  return (
    <div className="app-screen flex min-w-0 flex-col gap-4 px-4 pb-24 pt-4 lg:gap-5 lg:px-0 lg:pb-6 lg:pt-0">
      <PageHeader title={t('Payments')} />
      <PlanningPaymentsPanel />
    </div>
  );
}
