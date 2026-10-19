import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Check, ChevronDown, RotateCcw, X } from 'lucide-react';
import { Link } from 'react-router';
import { markAttentionHandled } from '../../api/coach';
import { approveMetricProposal, rejectMetricProposal, type MetricProposalDto } from '../../api/athlete-metrics';
import { toApiError } from '../../api/client';
import type { CoachNeedsAttentionItem } from '../../api/planning-contracts';
import { t, tn } from '../../i18n/i18n.ts';
import { getPlanningSession } from '../../planning-session';
import { withBackNavigation } from '../../navigation/backNavigation';
import {
  buildInboxRows,
  canMarkReasonHandled,
  describeHandledToast,
  formatRelativeTime,
  splitInbox,
  type InboxRow,
} from '../../utils/coachInbox';
import { describeDecision, describeProposalReason, formatMetricValue, metricLabel, type MetricProposalDecision } from '../../utils/athleteMetrics';
import { getAttentionShortAction } from '../../utils/needsAttention';
import { countTodayAthletes, mergeTodayEntries, type TodayEntry } from '../../utils/todayList';
import { GlassAvatar, GlassCard, ToneBadge } from '../glass';
import { cn } from '../ui/utils';
import { AttentionReasonBadge } from './AttentionReasonBadge';

type BackTarget = { to: string; label: string };

type CoachTodayInboxProps = {
  needsAttention: CoachNeedsAttentionItem[] | null | undefined;
  /** Pending metric and race proposals (one endpoint, shown in the same list). */
  proposals?: ReadonlyArray<MetricProposalDto>;
  proposalsError?: boolean;
  onProposalDecided?: (decision: MetricProposalDecision) => void;
  /** Tells the screen how many rows wait (for the tab badge). */
  onCountChange?: (count: number) => void;
  /** False on a past week: the list is read-only (handled state belongs to this week). */
  canMarkHandled: boolean;
  back: BackTarget;
};

type Toast = { row: InboxRow; text: string };

const TOAST_MS = 8000;

function athleteViewLink(athleteId: string) {
  return `/planning/athlete-view?athleteId=${encodeURIComponent(athleteId)}`;
}

/**
 * Coach home "Today" (B5): one row per athlete × reason, most urgent first. "Mark handled" hides
 * the row at once and offers Undo; a failed request brings the row back with an error.
 */
export function CoachTodayInbox({ needsAttention, proposals = [], proposalsError = false, onProposalDecided, onCountChange, canMarkHandled, back }: CoachTodayInboxProps) {
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const [approvedNotice, setApprovedNotice] = useState('');
  const [toast, setToast] = useState<Toast | null>(null);
  const [showHandled, setShowHandled] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const toastRef = useRef<HTMLDivElement>(null);
  // Requests for one row run in order (mark, then undo), and only the latest action may roll back.
  const queues = useRef<Record<string, Promise<unknown>>>({});
  const versions = useRef<Record<string, number>>({});

  // New data (another week, a reload) is the truth again.
  useEffect(() => {
    setOverrides({});
    setRowErrors({});
    setNotice('');
  }, [needsAttention]);

  const rows = useMemo(() => buildInboxRows(needsAttention ?? [], overrides), [needsAttention, overrides]);
  const { open, handled } = useMemo(() => splitInbox(rows), [rows]);
  const entries = useMemo(() => mergeTodayEntries(open, canMarkHandled ? proposals : []), [open, proposals, canMarkHandled]);
  const athleteCount = countTodayAthletes(entries);
  useEffect(() => { onCountChange?.(entries.length); }, [entries.length, onCountChange]);
  const [busyProposal, setBusyProposal] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const now = new Date();

  const closeToast = useCallback(() => {
    // Keep keyboard focus in the inbox when the toast that held it goes away.
    if (toastRef.current?.contains(document.activeElement)) headingRef.current?.focus();
    setToast(null);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(closeToast, TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [closeToast, toast]);

  const setRowError = (key: string, message: string) => {
    setRowErrors((current) => {
      const next = { ...current };
      if (message) next[key] = message;
      else delete next[key];
      return next;
    });
  };

  /** Sets the row's handled state now, sends it, and rolls back with `onError` if it fails. */
  const changeHandled = (row: InboxRow, handledNext: boolean, onError: (message: string) => void) => {
    const version = (versions.current[row.key] ?? 0) + 1;
    versions.current[row.key] = version;
    setOverrides((current) => ({ ...current, [row.key]: handledNext }));
    setRowError(row.key, '');
    setNotice('');

    const { clubId, coachEmail } = getPlanningSession();
    const previous = queues.current[row.key] ?? Promise.resolve();
    const request = previous
      .catch(() => undefined)
      .then(() => markAttentionHandled({ clubId, coachEmail, athleteId: row.athleteId, reason: row.reason, handled: handledNext }));
    queues.current[row.key] = request;
    request.catch((error) => {
      if (versions.current[row.key] !== version) return;
      setOverrides((current) => ({ ...current, [row.key]: !handledNext }));
      onError(toApiError(error).message || t('Check your connection and try again.'));
    });
  };

  const markHandled = (row: InboxRow) => {
    setToast({ row, text: describeHandledToast(row) });
    changeHandled(row, true, (message) => {
      setToast((current) => (current?.row.key === row.key ? null : current));
      setRowError(row.key, t("Couldn't mark this handled. {message}", { message }));
    });
  };

  const undo = (row: InboxRow) => {
    closeToast();
    changeHandled(row, false, (message) => {
      setNotice(t("Couldn't undo for {name}, so it's still handled. {message}", { name: row.name, message }));
    });
  };

  const reopen = (row: InboxRow) => {
    changeHandled(row, false, (message) => {
      setRowError(row.key, t("Couldn't reopen this. {message}", { message }));
    });
  };

  const approveProposal = async (proposal: MetricProposalDto) => {
    setBusyProposal(proposal.proposalId);
    setRowError(`proposal::${proposal.proposalId}`, '');
    try {
      const result = await approveMetricProposal(proposal.proposalId);
      const decision: MetricProposalDecision = { kind: 'approved', proposal, result };
      setNotice('');
      setApprovedNotice(describeDecision(decision, { withAthlete: true }));
      onProposalDecided?.(decision);
    } catch (error) {
      const message = toApiError(error).message || t('Check your connection and try again.');
      setRowError(`proposal::${proposal.proposalId}`, t("Couldn't approve. {message}", { message }));
    } finally {
      setBusyProposal(null);
    }
  };

  const rejectProposal = async (proposal: MetricProposalDto) => {
    setBusyProposal(proposal.proposalId);
    setRowError(`proposal::${proposal.proposalId}`, '');
    try {
      const result = await rejectMetricProposal(proposal.proposalId);
      const decision: MetricProposalDecision = { kind: 'rejected', proposal: result.proposal ?? proposal };
      setNotice('');
      setApprovedNotice(describeDecision(decision, { withAthlete: true }));
      onProposalDecided?.(decision);
    } catch (error) {
      const message = toApiError(error).message || t('Check your connection and try again.');
      setRowError(`proposal::${proposal.proposalId}`, t("Couldn't reject. {message}", { message }));
    } finally {
      setBusyProposal(null);
    }
  };

  // Compact rows: the actions stay on the row's own line (trailing edge), never on a line of their own.
  const rowShell = 'flex min-w-0 items-start gap-2.5 py-2';
  const actionsShell = 'flex shrink-0 items-center gap-1 self-center';

  const renderHandledRow = (row: InboxRow) => {
    const time = formatRelativeTime(row.occurredAt, now);
    return (
      <li key={row.key} className={cn(rowShell, 'opacity-70')} data-handled="true">
        <GlassAvatar name={row.name} size="sm" />
        <div className="flex min-w-0 flex-1 basis-[11rem] flex-col gap-0.5">
          <span className="t-body min-w-0 truncate text-g-text">{row.name}</span>
          <span className="g-small g-muted min-w-0 break-words">{row.label}{time ? ` · ${time}` : ''}</span>
        </div>
        {canMarkHandled ? (
          <button type="button" className="g-btn g-btn-sm" onClick={() => reopen(row)} aria-label={t('Reopen {name}: {label}', { name: row.name, label: row.label })}>
            <RotateCcw aria-hidden="true" />
            {t('Reopen')}
          </button>
        ) : null}
      </li>
    );
  };

  const renderEntry = (entry: TodayEntry) => {
    if (entry.kind === 'proposal') {
      const { proposal } = entry;
      const name = proposal.athleteName?.trim() || t('Athlete');
      const busy = busyProposal === proposal.proposalId;
      const error = rowErrors[entry.key];
      const reasonText = describeProposalReason(proposal);
      return (
        <li key={entry.key} className="flex min-w-0 flex-col gap-1" data-today-row data-kind="proposal" aria-busy={busy || undefined}>
          <div className={rowShell}>
            <GlassAvatar name={name} size="sm" />
            <div className="flex min-w-0 flex-1 basis-[11rem] flex-col gap-1">
              <Link className="t-body min-w-0 truncate text-g-text no-underline hover:underline" to={athleteViewLink(proposal.athleteId)} state={withBackNavigation({}, back)}>{name}</Link>
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <ToneBadge tone="partial" plain>{entry.proposalKind === 'race' ? t('Race to approve') : t('Metric to approve')}</ToneBadge>
                <span className="g-small g-sub flex min-w-0 items-center gap-1.5">
                  <span>{metricLabel(proposal.metric)}</span>
                  <span className="g-num" dir="ltr">{formatMetricValue(proposal.metric, proposal.currentValue)}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />
                  <span className="g-num text-g-text" dir="ltr">{formatMetricValue(proposal.metric, proposal.proposedValue)}</span>
                </span>
              </div>
              {reasonText ? <span className="g-small g-muted min-w-0 break-words">{reasonText}</span> : null}
            </div>
            <div className={actionsShell}>
              <button
                type="button"
                className="g-btn g-btn-sm g-btn-accent"
                data-today-action
                disabled={busy}
                onClick={() => void approveProposal(proposal)}
                aria-label={t('Approve {metric} {value}', { metric: metricLabel(proposal.metric), value: formatMetricValue(proposal.metric, proposal.proposedValue) })}
              >
                {t('Approve')}
              </button>
              <button
                type="button"
                className="g-btn g-btn-sm"
                data-today-reject
                disabled={busy}
                onClick={() => void rejectProposal(proposal)}
                aria-label={t('Reject {metric} {value}', { metric: metricLabel(proposal.metric), value: formatMetricValue(proposal.metric, proposal.proposedValue) })}
              >
                {t('Reject')}
              </button>
            </div>
          </div>
          {error ? <p className="g-small m-0 break-words text-missed" role="alert">{error}</p> : null}
        </li>
      );
    }

    const { row } = entry;
    const time = formatRelativeTime(row.occurredAt, now);
    const error = rowErrors[row.key];
    return (
      <li key={row.key} className="flex min-w-0 flex-col gap-1" data-today-row data-kind="attention" data-reason={row.reason} data-row-key={row.key}>
        <div className={rowShell}>
          <GlassAvatar name={row.name} size="sm" />
          <div className="flex min-w-0 flex-1 basis-[11rem] flex-col gap-1">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <Link className="t-body min-w-0 truncate text-g-text no-underline hover:underline" to={athleteViewLink(row.athleteId)} state={withBackNavigation({}, back)}>{row.name}</Link>
              {time && row.occurredAt ? <time className="g-small g-muted" dateTime={row.occurredAt}>{time}</time> : null}
            </div>
            <AttentionReasonBadge reason={row.reason} label={row.label} className="self-start" />
            {row.detail ? <p className="g-small g-sub m-0 break-words">{row.detail}</p> : null}
          </div>
          <div className={actionsShell}>
            <Link
              className="g-btn g-btn-sm"
              data-today-action
              to={row.link.to}
              state={withBackNavigation(row.link.state ?? {}, back)}
              title={row.info.action}
              aria-label={t('{action} ({name})', { action: row.info.action, name: row.name })}
            >
              {getAttentionShortAction(row.reason)}
            </Link>
            {canMarkHandled && canMarkReasonHandled(row.reason) ? (
              <button type="button" className="g-icon-btn" data-today-handle onClick={() => markHandled(row)} title={t('Mark handled')} aria-label={t('Mark handled: {name}, {label}', { name: row.name, label: row.label })}>
                <Check aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
        {error ? <p className="g-small m-0 break-words text-missed" role="alert">{error}</p> : null}
      </li>
    );
  };

  // J / K move between rows, E marks the focused row handled; Enter keeps its normal meaning on a button or link.
  const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key !== 'j' && key !== 'k' && key !== 'e') return;
    const rowEls = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-today-row]') ?? []);
    const current = rowEls.findIndex((el) => el.contains(document.activeElement));
    if (key === 'e') {
      if (current < 0 || !canMarkHandled) return;
      rowEls[current].querySelector<HTMLButtonElement>('[data-today-handle]')?.click();
      return;
    }
    event.preventDefault();
    const next = Math.max(0, Math.min(rowEls.length - 1, current < 0 ? 0 : current + (key === 'j' ? 1 : -1)));
    rowEls[next]?.querySelector<HTMLElement>('[data-today-action]')?.focus();
  };

  return (
    <GlassCard as="section" aria-labelledby="hub-attention" className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="g-h3 m-0 outline-none max-lg:sr-only" id="hub-attention" ref={headingRef} tabIndex={-1}>
          {canMarkHandled ? t('To handle') : t('Needs attention that week')}
        </h2>
        {entries.length > 0 ? <ToneBadge tone="missed" className="max-lg:hidden">{entries.length}</ToneBadge> : null}
        <Link className="g-link g-small ms-auto" to="/planning/athletes">{t('All athletes')}</Link>
      </div>
      {entries.length > 0 ? <p className="g-small g-muted m-0">{tn(athleteCount, '{count} athlete', '{count} athletes')}</p> : null}

      {notice ? <p className="g-small m-0 text-missed" role="alert">{notice}</p> : null}
      {approvedNotice ? <p className="g-small m-0 text-g-accent" role="status">{approvedNotice}</p> : null}
      {proposalsError ? <p className="g-small g-warn m-0">{t('Metric updates could not be loaded.')}</p> : null}

      {entries.length === 0 ? (
        <div className="flex min-w-0 flex-col gap-1 py-3">
          <p className="t-lead m-0 text-g-text">{t('Everything is handled')}</p>
          <p className="g-small g-sub m-0">
            {canMarkHandled ? t('All clear. Nobody needs you right now.') : t('Nobody needed attention that week.')}
          </p>
        </div>
      ) : (
        <ul ref={listRef} onKeyDown={onListKeyDown} aria-keyshortcuts="J K E" className="g-list m-0 list-none p-0" aria-label={t('Needs you')}>
          {entries.map(renderEntry)}
        </ul>
      )}

      {handled.length > 0 ? (
        <div className="flex min-w-0 flex-col gap-1">
          <button
            type="button"
            className="g-small g-sub inline-flex min-h-11 items-center gap-1.5 self-start"
            aria-expanded={showHandled}
            aria-controls="hub-attention-handled"
            onClick={() => setShowHandled((value) => !value)}
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${showHandled ? 'rotate-180' : ''}`} aria-hidden="true" />
            {showHandled ? t('Hide handled') : t('Show handled ({count})', { count: handled.length })}
          </button>
          {showHandled ? (
            <ul className="g-list m-0 list-none p-0" id="hub-attention-handled" aria-label={t('Handled')}>
              {handled.map(renderHandledRow)}
            </ul>
          ) : null}
        </div>
      ) : null}

      {/* Portal: a fixed toast inside the blurred card would be positioned against the card. */}
      {toast ? createPortal(
        <div
          ref={toastRef}
          className="g-solid g-dock-floating flex w-[min(28rem,calc(100vw-32px))] items-center gap-2 rounded-g-lg py-1.5 ps-4 pe-1.5"
          role="status"
          aria-live="polite"
        >
          <span className="g-small min-w-0 flex-1 text-g-text">{toast.text}</span>
          <button type="button" className="g-btn g-btn-sm h-11 shrink-0" onClick={() => undo(toast.row)}>{t('Undo')}</button>
          <button type="button" className="g-icon-btn shrink-0" onClick={closeToast} aria-label={t('Dismiss')}>
            <X aria-hidden="true" />
          </button>
        </div>,
        document.body,
      ) : null}
    </GlassCard>
  );
}
