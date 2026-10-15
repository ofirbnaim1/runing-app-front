import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, RotateCcw, X } from 'lucide-react';
import { Link } from 'react-router';
import { markAttentionHandled } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { CoachNeedsAttentionItem, CoachUpcomingDay } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { getPlanningSession } from '../../planning-session';
import { withBackNavigation } from '../../navigation/backNavigation';
import { formatShortDay } from '../../utils/coachGlass';
import {
  buildInboxRows,
  describeHandledToast,
  formatRelativeTime,
  getNextSessions,
  splitInbox,
  type InboxRow,
} from '../../utils/coachInbox';
import { GlassAvatar, GlassCard, ToneBadge } from '../glass';
import { cn } from '../ui/utils';
import { AttentionReasonBadge } from './AttentionReasonBadge';

type BackTarget = { to: string; label: string };

type CoachTodayInboxProps = {
  needsAttention: CoachNeedsAttentionItem[] | null | undefined;
  upcoming: CoachUpcomingDay[] | null | undefined;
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
export function CoachTodayInbox({ needsAttention, upcoming, canMarkHandled, back }: CoachTodayInboxProps) {
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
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
  const nextSessions = useMemo(() => getNextSessions(upcoming, 3), [upcoming]);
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

  const renderRow = (row: InboxRow) => {
    const time = formatRelativeTime(row.occurredAt, now);
    const error = rowErrors[row.key];
    return (
      <li key={row.key} className={cn('flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start', row.handled && 'opacity-70')} data-handled={row.handled || undefined}>
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <GlassAvatar name={row.name} size="sm" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <Link
                className="truncate text-sm text-g-text no-underline hover:underline"
                to={athleteViewLink(row.athleteId)}
                state={withBackNavigation({}, back)}
              >
                {row.name}
              </Link>
              {time && row.occurredAt ? <time className="g-small g-muted" dateTime={row.occurredAt}>{time}</time> : null}
              {row.handled ? (
                <span className="g-small g-muted inline-flex items-center gap-1"><Check className="h-3.5 w-3.5" aria-hidden="true" />{t('Handled')}</span>
              ) : null}
            </div>
            <AttentionReasonBadge reason={row.reason} label={row.label} muted={row.handled} className="self-start" />
            {row.detail ? <p className="g-small g-sub m-0 break-words">{row.detail}</p> : null}
            {error ? <p className="g-small m-0 break-words text-missed" role="alert">{error}</p> : null}
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 ps-11 sm:shrink-0 sm:justify-end sm:ps-0">
          {row.handled ? (
            canMarkHandled ? (
              <button type="button" className="g-btn" onClick={() => reopen(row)} aria-label={t('Reopen {name}: {label}', { name: row.name, label: row.label })}>
                <RotateCcw aria-hidden="true" />
                {t('Reopen')}
              </button>
            ) : null
          ) : (
            <>
              <Link
                className="g-btn h-auto min-h-11 whitespace-normal py-2 text-start"
                to={row.link.to}
                state={withBackNavigation({}, back)}
                aria-label={t('{action} ({name})', { action: row.info.action, name: row.name })}
              >
                {row.info.action}
              </Link>
              {canMarkHandled ? (
                <button type="button" className="g-btn" onClick={() => markHandled(row)} aria-label={t('Mark handled: {name}, {label}', { name: row.name, label: row.label })}>
                  <Check aria-hidden="true" />
                  {t('Mark handled')}
                </button>
              ) : null}
            </>
          )}
        </div>
      </li>
    );
  };

  return (
    <GlassCard as="section" aria-labelledby="hub-attention" className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="g-label m-0 outline-none" id="hub-attention" ref={headingRef} tabIndex={-1}>
          {canMarkHandled ? t('Today') : t('Needs attention that week')}
        </h2>
        {open.length > 0 ? <ToneBadge tone="missed">{t('{count} to handle', { count: open.length })}</ToneBadge> : null}
        <Link className="g-link g-small ms-auto" to="/planning/athletes">{t('All athletes')}</Link>
      </div>

      {notice ? <p className="g-small m-0 text-missed" role="alert">{notice}</p> : null}

      {open.length === 0 ? (
        <div className="flex min-w-0 flex-col gap-3 py-3">
          <p className="g-body m-0 text-g-text">
            {canMarkHandled ? t('All clear. Nobody needs you right now.') : t('Nobody needed attention that week.')}
          </p>
          {canMarkHandled && nextSessions.length > 0 ? (
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="g-label">{t('Next up')}</span>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {nextSessions.map((item) => (
                  <li key={item.assignedWorkoutId} className="g-small flex min-w-0 items-baseline gap-2">
                    <span className="g-sub w-14 shrink-0">{formatShortDay(item.scheduledDate)}</span>
                    <span className="min-w-0 truncate text-g-text">{item.name}</span>
                    <span className="g-muted min-w-0 truncate">{item.athleteName?.trim() || t('Athlete')}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <ul className="g-list m-0 list-none p-0" aria-label={t('Needs you')}>
          {open.map(renderRow)}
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
              {handled.map(renderRow)}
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
