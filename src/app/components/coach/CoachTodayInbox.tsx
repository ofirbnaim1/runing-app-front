import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Check, ChevronDown, Lock, RotateCcw, Send, Wallet, X } from 'lucide-react';
import { Link } from 'react-router';
import { markAttentionHandled } from '../../api/coach';
import { approveMetricProposal, rejectMetricProposal, type MetricProposalDto } from '../../api/athlete-metrics';
import { toApiError } from '../../api/client';
import type { Athlete, CoachAttentionRace, CoachNeedsAttentionItem } from '../../api/planning-contracts';
import { findCoachCalendarEvent } from '../../api/range-events';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { t, tn } from '../../i18n/i18n.ts';
import { getPlanningSession } from '../../planning-session';
import { withBackNavigation } from '../../navigation/backNavigation';
import {
  buildInboxRows,
  canMarkReasonHandled,
  describeHandledToast,
  formatInboxRowTime,
  splitInbox,
  withoutRace,
  type InboxRow,
} from '../../utils/coachInbox';
import { inviteHistoryImport } from '../../api/history-import';
import { countCards, groupMorningInbox, type MorningCard, type MorningGroups, type MorningItem, type Severity } from '../../utils/coachMorning';
import { describeDecision, describeProposalReason, formatMetricValue, metricLabel, newRecordTag, type MetricProposalDecision } from '../../utils/athleteMetrics';
import { getAttentionShortAction } from '../../utils/needsAttention';
import { RaceRecordDecision } from '../metrics/RaceRecordDecision';
import { getProposalKind } from '../../utils/todayList';
import { markSwipePeekSeen, swipeCloses, swipeOffset, swipePeekSeen, SWIPE_PEEK_PX, type SwipeTone } from '../../utils/todaySwipe';
import { GlassAvatar, GlassCard, ToneBadge } from '../glass';
import { cn } from '../ui/utils';
import { AttentionReasonBadge } from './AttentionReasonBadge';
import { QuickReply } from './morning/QuickReply';
import { RaceChangeList, RaceRows } from './morning/RaceRows';
import { CalendarEventDialog } from '../calendar-events/CalendarEventDialog';
import { FitOneLine } from '../brand/FitOneLine';
import { createPayment, type LatePaymentItemDto } from '../../api/payments';
import { PaidUndoToast, type PaidToast } from '../payments/PaidUndoToast';
import { formatMoney, formatMonthNames, isolateLtr, quickPaymentRequest } from '../../utils/payments.ts';

type BackTarget = { to: string; label: string };

type CoachTodayInboxProps = {
  needsAttention: CoachNeedsAttentionItem[] | null | undefined;
  /** Pending metric and race proposals (one endpoint, shown in the same list). */
  proposals?: ReadonlyArray<MetricProposalDto>;
  proposalsError?: boolean;
  onProposalDecided?: (decision: MetricProposalDecision) => void;
  /** Tells the screen how many cards wait (for the tab badge). */
  onCountChange?: (count: number) => void;
  /** Tells the screen the tiers (for the morning summary line). */
  onGroupsChange?: (groups: MorningGroups) => void;
  /** Next week's workouts not yet sent to Garmin athletes: one group card with its own action. */
  draftsNextWeek?: { workoutCount: number; athleteCount: number } | null;
  /** The board on next week, where the drafts are sent. */
  draftsLink?: string;
  /** "13/18 ran today" under the all-clear check. */
  ranToday?: { done: number; total: number } | null;
  /** False on a past week: the list is read-only (handled state belongs to this week). */
  canMarkHandled: boolean;
  back: BackTarget;
  /** The clock the tiers are read against (tests). */
  now?: Date;
  /** Rows above the tiers inside the same card: next week's proposal and the race goal suggestions. */
  lead?: ReactNode;
  /** Athletes with a month still open after the payment day: one row each, last in the list. */
  latePayments?: ReadonlyArray<LatePaymentItemDto>;
  /** After a payment was marked or undone here (reload the late list). */
  onPaymentsChanged?: () => void;
  /** Athlete photos by id, from the day report the Today card already loaded (the inbox items carry none). */
  photos?: ReadonlyMap<string, string>;
};

type Toast = { rows: InboxRow[]; text: string };
type SwipeReveal = { tone: SwipeTone; label: string };

const TOAST_MS = 8000;
// A stable default: a fresh [] each render would reset the paid rows on every render.
const NO_LATE_PAYMENTS: ReadonlyArray<LatePaymentItemDto> = [];

const TIER_LABEL: Record<Severity, string> = {
  urgent: 'Urgent',
  important: 'Important',
  info: 'For your information',
};

function athleteViewLink(athleteId: string) {
  return `/planning/athlete-view?athleteId=${encodeURIComponent(athleteId)}`;
}

/** Rows of the card that "Mark handled" (✓, swipe, E) closes. */
function handleableRows(card: MorningCard): InboxRow[] {
  return card.items.flatMap((item) => (item.kind === 'attention' && canMarkReasonHandled(item.row.reason) ? [item.row] : []));
}

/** What a left swipe shows on this card; null when the card does not react to a swipe. */
function swipeRevealFor(card: MorningCard, closable: InboxRow[], canMarkHandled: boolean): SwipeReveal | null {
  if (!canMarkHandled) return null;
  if (closable.length > 1) return { tone: 'handled', label: t('Handled · {count}', { count: closable.length }) };
  if (closable.length === 1) return { tone: 'handled', label: t('Handled') };
  const first = card.items[0];
  if (first?.kind !== 'attention') return null;
  return { tone: 'locked', label: first.row.reason === 'workout_to_review' ? t('Closes only on review') : t('Closes only on approval') };
}

/**
 * A row with one swipe, to the left: what it does shows behind the row and strengthens past the line, and only then
 * does letting go close it. A right swipe does nothing. A row that closes only by review or approval says so and
 * springs back. Vertical scrolling stays with the page.
 */
function SwipeCard({ reveal, peek = false, onSwipe, className, children, ...rest }: {
  reveal: SwipeReveal | null;
  /** Once per device on a touch screen, this row opens a little by itself to teach the swipe. */
  peek?: boolean;
  onSwipe: () => void;
  className: string;
  children: ReactNode;
} & Record<`data-${string}`, string | undefined>) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const rowRef = useRef<HTMLLIElement | null>(null);
  const [dx, setDx] = useState(0);
  const [peekOffset, setPeekOffset] = useState(0);
  // The layer stays after the first move, so it closes along with the row instead of vanishing.
  const [revealed, setRevealed] = useState(false);
  // A swipe ends over a link or button: that click is not a tap.
  const swiped = useRef(false);
  const tone = reveal?.tone ?? 'handled';
  const offset = dx ? swipeOffset(dx, tone) : peekOffset;
  const armed = swipeCloses(dx, tone);

  useEffect(() => {
    if (!armed) return;
    try { navigator.vibrate?.(8); } catch { /* A device without it just shows the color. */ }
  }, [armed]);

  useEffect(() => {
    const row = rowRef.current;
    if (!peek || !row || swipePeekSeen() || typeof IntersectionObserver === 'undefined') return undefined;
    if (!window.matchMedia('(hover: none)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timers: number[] = [];
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      markSwipePeekSeen();
      timers.push(window.setTimeout(() => { setRevealed(true); setPeekOffset(-SWIPE_PEEK_PX); }, 500));
      timers.push(window.setTimeout(() => setPeekOffset(0), 1400));
    }, { threshold: 0.6 });
    observer.observe(row);
    return () => {
      observer.disconnect();
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [peek]);

  const onPointerDown = (event: ReactPointerEvent<HTMLLIElement>) => {
    swiped.current = false;
    if (!reveal || event.pointerType === 'mouse') return;
    setPeekOffset(0);
    start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLLIElement>) => {
    const origin = start.current;
    if (!origin || origin.id !== event.pointerId) return;
    const moveX = event.clientX - origin.x;
    if (dx === 0 && Math.abs(event.clientY - origin.y) > Math.abs(moveX)) {
      start.current = null;
      return;
    }
    setRevealed(true);
    setDx(moveX);
  };
  const reset = () => {
    swiped.current = Math.abs(dx) > 10;
    start.current = null;
    setDx(0);
  };
  const end = () => {
    const closes = armed;
    reset();
    if (closes) onSwipe();
  };
  const Icon = tone === 'handled' ? Check : Lock;
  return (
    <li
      {...rest}
      ref={rowRef}
      className={className}
      data-swiping={dx !== 0 || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={reset}
      onClickCapture={(event) => {
        if (!swiped.current) return;
        swiped.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {reveal && revealed ? (
        <div className="g-cm-swipe-reveal" data-tone={tone} data-armed={armed || undefined} style={{ width: Math.max(0, -offset) }} aria-hidden="true">
          <Icon />
          <span>{reveal.label}</span>
        </div>
      ) : null}
      <div className="g-cm-slide" style={offset ? { transform: `translateX(${offset}px)` } : undefined}>{children}</div>
    </li>
  );
}

/**
 * "Needs you": one card, one row per athlete in three tiers (urgent, important, for your information),
 * a severity dot on the avatar, the most severe reason first with one action. A left swipe (phone), the ✓
 * on the row or E marks the row handled at once and offers Undo; a failed request brings it back with an
 * error. Reasons that close only by review or approval have no ✓, and a swipe only says why.
 */
export function CoachTodayInbox({
  needsAttention: serverAttention,
  proposals = [],
  proposalsError = false,
  onProposalDecided,
  onCountChange,
  onGroupsChange,
  draftsNextWeek,
  draftsLink = '/planning/assignments',
  ranToday,
  canMarkHandled,
  back,
  now: fixedNow,
  lead,
  latePayments = NO_LATE_PAYMENTS,
  onPaymentsChanged,
  photos,
}: CoachTodayInboxProps) {
  // Late payments: ✓ ("Handled") = paid (owner 2026-12-20). The row leaves at once; Undo voids what was recorded.
  const [paidAthletes, setPaidAthletes] = useState<ReadonlyArray<string>>([]);
  const [payingAthlete, setPayingAthlete] = useState<string | null>(null);
  const [paidToast, setPaidToast] = useState<PaidToast | null>(null);
  const [paymentErrors, setPaymentErrors] = useState<Record<string, string>>({});
  useEffect(() => { setPaidAthletes([]); }, [latePayments]);
  const lateRows = canMarkHandled ? latePayments.filter((item) => !paidAthletes.includes(item.athleteId)) : [];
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
  // Races decided here leave at once; the next load of the screen agrees.
  const [decidedRaces, setDecidedRaces] = useState<ReadonlyArray<{ athleteId: string; eventId: string }>>([]);
  const [raceSheet, setRaceSheet] = useState<{ event: CalendarEvent; athleteId: string; name: string } | null>(null);
  const [raceSheetOpen, setRaceSheetOpen] = useState(false);
  const [busyRace, setBusyRace] = useState<string | null>(null);
  // "No past runs": the coach's tap sends the request from here (owner 2026-12-17: one tap, not a window and a second
  // tap). The row says "Request sent" where the tap was; the next load drops it (the server stops raising it once the
  // athlete is invited).
  const [askedHistory, setAskedHistory] = useState<ReadonlyArray<string>>([]);
  const [busyHistory, setBusyHistory] = useState<string | null>(null);
  const needsAttention = useMemo(
    () => decidedRaces.reduce((list, race) => withoutRace(list, race.athleteId, race.eventId), serverAttention ?? []),
    [serverAttention, decidedRaces],
  );

  // New data (another week, a reload) is the truth again.
  useEffect(() => {
    setOverrides({});
    setRowErrors({});
    setNotice('');
  }, [serverAttention]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => fixedNow ?? new Date(), [fixedNow, needsAttention, overrides]);
  const rows = useMemo(() => buildInboxRows(needsAttention ?? [], overrides, now), [needsAttention, overrides, now]);
  const { open, handled } = useMemo(() => splitInbox(rows), [rows]);
  const groups = useMemo(
    () => groupMorningInbox(open, needsAttention, canMarkHandled ? proposals : [], now),
    [open, needsAttention, proposals, canMarkHandled, now],
  );
  const emails = useMemo(() => new Map((needsAttention ?? []).map((item) => [item.athleteId, item.email?.trim() || ''])), [needsAttention]);
  const drafts = canMarkHandled && (draftsNextWeek?.workoutCount ?? 0) > 0 ? draftsNextWeek! : null;
  const cardCount = countCards(groups) + (drafts ? 1 : 0) + lateRows.length;
  useEffect(() => { onCountChange?.(cardCount); }, [cardCount, onCountChange]);
  useEffect(() => { onGroupsChange?.(groups); }, [groups, onGroupsChange]);
  const [busyProposal, setBusyProposal] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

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

  /** Closes every handleable reason of a card; one toast, one Undo for all of them. */
  const markHandled = (cardRows: InboxRow[]) => {
    if (!cardRows.length) return;
    const [row] = cardRows;
    setToast({ rows: cardRows, text: cardRows.length === 1 ? describeHandledToast(row) : t('Marked handled: {name}', { name: row.name }) });
    cardRows.forEach((item) => changeHandled(item, true, (message) => {
      setToast((current) => (current?.rows.some((entry) => entry.key === item.key) ? null : current));
      setRowError(item.key, t("Couldn't mark this handled. {message}", { message }));
    }));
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

  const decideRace = (athleteId: string, eventId: string) => {
    setDecidedRaces((current) => [...current, { athleteId, eventId }]);
  };

  /** Opens the approval sheet over Today; a race that stopped waiting leaves the card. */
  const openRace = async (row: InboxRow, race: CoachAttentionRace) => {
    setBusyRace(race.eventId);
    setRowError(row.key, '');
    setNotice('');
    try {
      const event = await findCoachCalendarEvent(getPlanningSession().clubId, row.athleteId, race.date, race.eventId);
      if (event?.status === 'suggested') {
        setRaceSheet({ event, athleteId: row.athleteId, name: row.name });
        setRaceSheetOpen(true);
      } else {
        decideRace(row.athleteId, race.eventId);
        setNotice(t('This race is no longer waiting for approval.'));
      }
    } catch (error) {
      setRowError(row.key, toApiError(error).message || t('Check your connection and try again.'));
    } finally {
      setBusyRace(null);
    }
  };

  /** "No past runs": sends the request (one push and the Home card for the athlete); the row leaves at once. */
  const askHistory = async (row: InboxRow) => {
    setBusyHistory(row.athleteId);
    setRowError(row.key, '');
    setNotice('');
    try {
      await inviteHistoryImport(row.athleteId);
      setAskedHistory((current) => [...current, row.athleteId]);
    } catch (error) {
      setRowError(row.key, toApiError(error).message || t('Check your connection and try again.'));
    } finally {
      setBusyHistory(null);
    }
  };

  /** The button of a reason: one that is done right here, else a link to the screen where it is done. */
  const reasonAction = (row: InboxRow, className: string, primary: boolean) => row.reason === 'history_missing' && askedHistory.includes(row.athleteId) ? (
    <span className="g-small inline-flex shrink-0 items-center gap-1 text-g-accent" role="status" data-today-history-sent="">
      <Check className="h-4 w-4" aria-hidden="true" />
      {t('Request sent')}
    </span>
  ) : row.reason === 'history_missing' ? (
    <button
      type="button"
      className={className}
      data-today-action={primary || undefined}
      data-today-ask-history=""
      disabled={busyHistory === row.athleteId}
      onClick={() => void askHistory(row)}
      title={row.info.action}
      aria-label={t('{action} ({name})', { action: row.info.action, name: row.name })}
    >
      {getAttentionShortAction(row.reason)}
    </button>
  ) : (
    <Link
      className={className}
      data-today-action={primary || undefined}
      to={row.link.to}
      state={withBackNavigation(row.link.state ?? {}, back)}
      title={row.info.action}
      aria-label={t('{action} ({name})', { action: row.info.action, name: row.name })}
    >
      {getAttentionShortAction(row.reason)}
    </Link>
  );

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

  const rejectProposal = async (proposal: MetricProposalDto, keepRecord = false) => {
    setBusyProposal(proposal.proposalId);
    setRowError(`proposal::${proposal.proposalId}`, '');
    try {
      const result = await rejectMetricProposal(proposal.proposalId, undefined, keepRecord);
      const decision: MetricProposalDecision = { kind: 'rejected', proposal: result.proposal ?? proposal, recordKept: keepRecord };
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
  const rowShell = 'flex min-w-0 items-start gap-2.5';
  const actionsShell = 'flex shrink-0 items-center gap-1 self-center';

  const renderHandledRow = (row: InboxRow) => {
    const time = formatInboxRowTime(row, now);
    return (
      <li key={row.key} className={cn(rowShell, 'py-2 opacity-70')} data-handled="true">
        <GlassAvatar name={row.name} size="sm" />
        <div className="flex min-w-0 flex-1 basis-[11rem] flex-col gap-0.5">
          <FitOneLine className="t-body text-g-text">{row.name}</FitOneLine>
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

  const renderProposal = (item: Extract<MorningItem, { kind: 'proposal' }>, primary: boolean, email: string) => {
    const { proposal } = item;
    const busy = busyProposal === proposal.proposalId;
    const reasonText = describeProposalReason(proposal);
    const recordTag = newRecordTag(proposal);
    // A race, or a max HR that waits for the coach: the run behind it opens with its HR graph.
    const isMaxHrRun = proposal.reason === 'activity_max_hr_review';
    const runId = proposal.reason === 'race_result' || isMaxHrRun ? proposal.evidence?.activityId?.trim() : '';
    const runLink = runId ? (
      <Link
        className="g-btn g-btn-sm"
        data-today-run
        to={`/workout/${encodeURIComponent(runId)}`}
        state={withBackNavigation({ athleteEmail: email || undefined, source: 'coach-inbox' }, back)}
        aria-label={t(isMaxHrRun ? 'Open the run of {name}' : 'Open the race of {name}', { name: proposal.athleteName ?? '' })}
      >
        {t('To the run')}
      </Link>
    ) : null;
    // A race that beats the record: the result and the paces are two separate decisions (2026-12-04).
    if (recordTag) {
      return (
        <div key={item.key} className="flex min-w-0" data-kind="proposal" aria-busy={busy || undefined}>
          <RaceRecordDecision
            proposal={proposal}
            busy={busy}
            extra={runLink}
            onDecide={(choice) => void (choice === 'approve' ? approveProposal(proposal) : rejectProposal(proposal, choice === 'keepPaces'))}
          />
        </div>
      );
    }
    return (
      <div key={item.key} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1" data-kind="proposal" aria-busy={busy || undefined}>
        <div className="flex min-w-0 flex-1 basis-[11rem] flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <ToneBadge tone="partial" plain>{getProposalKind(proposal) === 'race' ? t('Race to approve') : getProposalKind(proposal) === 'easy' ? t('Pace to approve') : t('Metric to approve')}</ToneBadge>
            <span className="g-small g-sub flex min-w-0 items-center gap-1.5">
              <span>{metricLabel(proposal.metric)}</span>
              <span className="g-num" dir="auto">{formatMetricValue(proposal.metric, proposal.currentValue)}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />
              <span className="g-num text-g-text" dir="auto">{formatMetricValue(proposal.metric, proposal.proposedValue)}</span>
            </span>
          </div>
          {primary && reasonText ? <span className="g-small g-muted min-w-0 break-words">{reasonText}</span> : null}
        </div>
        <div className={actionsShell}>
          <button
            type="button"
            className="g-btn g-btn-sm g-btn-accent"
            data-today-action={primary || undefined}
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
            {getProposalKind(proposal) === 'easy' ? t('Not now') : t('Reject')}
          </button>
          {runLink}
        </div>
      </div>
    );
  };

  /**
   * One reason of a card with several (owner 2026-12-20): its own swipe and its own ✓ close only it.
   * A reason that closes only by review or approval keeps the lock and says why.
   */
  const renderReasonRow = (item: Extract<MorningItem, { kind: 'attention' }>, index: number, peek: boolean) => {
    const reasonRow = item.row;
    const closes = canMarkHandled && canMarkReasonHandled(reasonRow.reason);
    const reveal: SwipeReveal | null = !canMarkHandled ? null
      : closes ? { tone: 'handled', label: t('Handled') }
      : { tone: 'locked', label: reasonRow.reason === 'workout_to_review' ? t('Closes only on review') : t('Closes only on approval') };
    const races = reasonRow.reason === 'race_to_approve' ? reasonRow.races : [];
    const oneRace = races.length === 1 ? races[0] : null;
    return (
      <SwipeCard
        key={item.key}
        reveal={reveal}
        peek={peek}
        onSwipe={() => markHandled(closes ? [reasonRow] : [])}
        className="g-cm-reason-row"
        data-today-row=""
        data-reason={reasonRow.reason}
        data-row-key={item.key}
        data-today-more={index ? reasonRow.reason : undefined}
        data-today-first={index ? undefined : reasonRow.reason}
      >
        <div className="g-cm-reason-line">
          <div className="flex min-w-0 flex-1 flex-col">
            <AttentionReasonBadge reason={reasonRow.reason} label={reasonRow.label} className="g-cm-reason self-start" />
            {races.length > 1 ? <RaceRows races={races} busyEventId={busyRace} onOpen={(race) => void openRace(reasonRow, race)} />
              : reasonRow.detail ? <p className="g-small g-sub g-cm-detail m-0 break-words">{reasonRow.detail}</p> : null}
            {oneRace ? <RaceChangeList race={oneRace} /> : null}
          </div>
          <div className="g-cm-card-act">
            {races.length > 1 ? null : oneRace ? (
              <button
                type="button"
                className="g-btn g-btn-sm g-cm-mini"
                data-today-action
                disabled={busyRace === oneRace.eventId}
                onClick={() => void openRace(reasonRow, oneRace)}
                title={reasonRow.info.action}
                aria-label={t('{action} ({name})', { action: reasonRow.info.action, name: reasonRow.name })}
              >
                {getAttentionShortAction(reasonRow.reason)}
              </button>
            ) : reasonAction(reasonRow, 'g-btn g-btn-sm g-cm-mini', index === 0)}
            {closes ? (
              <button type="button" className="g-icon-btn g-cm-mini g-cm-handle" data-today-handle onClick={() => markHandled([reasonRow])} title={t('Mark handled')} aria-label={t('Mark handled: {name}, {label}', { name: reasonRow.name, label: reasonRow.label })}>
                <Check aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      </SwipeCard>
    );
  };

  const peekCardKey = canMarkHandled
    ? [...groups.urgent, ...groups.important, ...groups.info].find((card) => handleableRows(card).length > 0)?.key
    : undefined;

  const renderCard = (card: MorningCard) => {
    const [first, ...others] = card.items;
    const closable = canMarkHandled ? handleableRows(card) : [];
    const errors = card.items.map((item) => rowErrors[item.key]).filter(Boolean);
    const row = first.kind === 'attention' ? first.row : null;
    const time = row ? formatInboxRowTime(row, now) : '';
    const email = emails.get(card.athleteId) ?? '';
    const reply = first.kind === 'attention' && first.row.reason === 'new_comment' && first.threadKey && email && canMarkHandled
      ? { threadKey: first.threadKey, row: first.row }
      : null;
    const restAttention = others.filter((item): item is Extract<MorningItem, { kind: 'attention' }> => item.kind === 'attention');
    const restProposals = others.filter((item): item is Extract<MorningItem, { kind: 'proposal' }> => item.kind === 'proposal');
    const raceRow = row?.reason === 'race_to_approve' ? row : null;
    const firstRace = raceRow?.races.length === 1 ? raceRow.races[0] : null;
    const raceList = raceRow && raceRow.races.length > 1 ? raceRow : null;
    // The action sits at the card's trailing edge. The ✓ shows on a computer only: the phone closes by swipe (owner 2026-12-20).
    // Two reasons or more: the card holds a row per reason, so a swipe or ✓ closes only the one handled.
    if (row && restAttention.length) {
      const reasons = card.items.filter((item): item is Extract<MorningItem, { kind: 'attention' }> => item.kind === 'attention');
      const peekRow = card.key === peekCardKey ? reasons.find((item) => canMarkReasonHandled(item.row.reason))?.key : undefined;
      return (
        <li
          key={card.key}
          data-today-card=""
          data-severity={card.severity}
          data-kind="attention"
          data-reason={row.reason}
          data-row-key={first.key}
          className="g-cm-card g-cm-athlete g-cm-multi"
        >
          <div className="g-cm-athlete-row">
            <GlassAvatar name={card.name} email={email || undefined} imageUrl={photos?.get(card.athleteId) || undefined} />
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
              <Link className="g-cm-athlete-name min-w-0 text-g-text no-underline hover:underline" to={athleteViewLink(card.athleteId)} state={withBackNavigation({}, back)}><FitOneLine minPx={11}>{card.name}</FitOneLine></Link>
              {time && row.occurredAt ? <time className="g-small g-muted whitespace-nowrap" dateTime={(row.reason === 'workout_to_review' && row.runDate) || row.occurredAt}>{time}</time> : null}
            </div>
          </div>
          <ul className="g-cm-reasons list-none p-0">
            {reasons.map((item, index) => renderReasonRow(item, index, item.key === peekRow))}
          </ul>
          {restProposals.map((item) => renderProposal(item, false, email))}
          {reply ? <QuickReply threadKey={reply.threadKey} athleteEmail={email} name={card.name} onSent={() => markHandled([reply.row])} /> : null}
          {errors.map((error) => <p key={error} className="g-small m-0 break-words text-missed" role="alert">{error}</p>)}
        </li>
      );
    }
    const firstActions = row && (!raceList || closable.length) ? (
      <div className="g-cm-card-act">
        {raceList ? null : firstRace ? (
          <button
            type="button"
            className="g-btn g-btn-sm g-cm-mini"
            data-today-action
            disabled={busyRace === firstRace.eventId}
            onClick={() => void openRace(row, firstRace)}
            title={row.info.action}
            aria-label={t('{action} ({name})', { action: row.info.action, name: row.name })}
          >
            {getAttentionShortAction(row.reason)}
          </button>
        ) : reasonAction(row, 'g-btn g-btn-sm g-cm-mini', true)}
        {closable.length ? (
          <button type="button" className="g-icon-btn g-cm-mini g-cm-handle" data-today-handle onClick={() => markHandled(closable)} title={t('Mark handled')} aria-label={t('Mark handled: {name}, {label}', { name: row.name, label: row.label })}>
            <Check aria-hidden="true" />
          </button>
        ) : null}
      </div>
    ) : null;
    return (
      <SwipeCard
        key={card.key}
        reveal={swipeRevealFor(card, closable, canMarkHandled)}
        peek={card.key === peekCardKey}
        onSwipe={() => markHandled(closable)}
        className="g-cm-card g-cm-athlete"
        data-today-card=""
        data-today-row=""
        data-severity={card.severity}
        data-kind={first.kind}
        data-reason={row?.reason}
        data-row-key={first.key}
      >
        <div className="g-cm-athlete-row">
          <GlassAvatar name={card.name} email={email || undefined} imageUrl={photos?.get(card.athleteId) || undefined} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <Link className="g-cm-athlete-name min-w-0 text-g-text no-underline hover:underline" to={athleteViewLink(card.athleteId)} state={withBackNavigation({}, back)}><FitOneLine minPx={11}>{card.name}</FitOneLine></Link>
              {time && row?.occurredAt ? <time className="g-small g-muted whitespace-nowrap" dateTime={(row.reason === 'workout_to_review' && row.runDate) || row.occurredAt}>{time}</time> : null}
            </div>
            {row ? (
              <div className="flex min-w-0 flex-col" data-today-first={row.reason}>
                <AttentionReasonBadge reason={row.reason} label={row.label} className="g-cm-reason self-start" />
                {raceList ? <RaceRows races={raceList.races} busyEventId={busyRace} onOpen={(race) => void openRace(raceList, race)} />
                  : row.detail ? <p className="g-small g-sub g-cm-detail m-0 break-words">{row.detail}</p> : null}
                {firstRace ? <RaceChangeList race={firstRace} /> : null}
              </div>
            ) : null}
          </div>
          {firstActions}
        </div>
        {/* Every reason has its own way in: a race to approve behind a pain report was a tag that led nowhere (owner 2026-11-04).
            The further reasons run the card's full width under the name, their action on the same trailing edge as the first. */}
        {restAttention.length ? (
          <div className="g-cm-rest">
            {restAttention.map((item) => item.row.reason === 'race_to_approve' && item.row.races.length ? (
              /* Races behind a more urgent reason keep their own rows, so they never wait for that reason to close. */
              <div key={item.key} className="flex min-w-0 flex-col gap-1" data-today-more={item.row.reason}>
                <AttentionReasonBadge reason={item.row.reason} label={item.row.label} className="g-cm-reason self-start" />
                <RaceRows races={item.row.races} busyEventId={busyRace} onOpen={(race) => void openRace(item.row, race)} />
              </div>
            ) : (
              <div key={item.key} className="g-cm-more" data-today-more={item.row.reason}>
                <div className="flex min-w-0 flex-1 flex-col">
                  <AttentionReasonBadge reason={item.row.reason} label={item.row.label} className="g-cm-reason self-start" />
                  {item.row.detail ? <p className="g-small g-sub g-cm-detail m-0 break-words">{item.row.detail}</p> : null}
                </div>
                {reasonAction(item.row, 'g-btn g-btn-sm g-cm-mini shrink-0', false)}
              </div>
            ))}
          </div>
        ) : null}
        {first.kind === 'proposal' ? renderProposal(first, true, email) : null}
        {restProposals.map((item) => renderProposal(item, false, email))}
        {reply ? <QuickReply threadKey={reply.threadKey} athleteEmail={email} name={card.name} onSent={() => markHandled([reply.row])} /> : null}
        {errors.map((error) => <p key={error} className="g-small m-0 break-words text-missed" role="alert">{error}</p>)}
      </SwipeCard>
    );
  };

  const renderDrafts = () => drafts ? (
    <li className="g-cm-card g-cm-athlete" data-severity="important" data-today-row="" data-kind="drafts" key="drafts">
      <div className={rowShell}>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/5 text-g-text" aria-hidden="true"><Send className="h-4 w-4 rtl:-scale-x-100" /></span>
        <div className="flex min-w-0 flex-1 basis-[11rem] flex-col gap-0.5">
          <span className="t-body min-w-0 text-g-text">{tn(drafts.workoutCount, '{count} drafts not sent', '{count} drafts not sent')}</span>
          <span className="g-small g-muted">{t("Next week's drafts")} · {tn(drafts.athleteCount, '{count} athlete', '{count} athletes')}</span>
        </div>
        <div className={actionsShell}>
          <Link className="g-btn g-btn-sm" data-today-action to={draftsLink} state={withBackNavigation({}, back)}>{t('Send drafts')}</Link>
        </div>
      </div>
    </li>
  ) : null;

  /** Records every late month of the athlete as paid (what is open, today, no method). */
  const markLatePaid = async (item: LatePaymentItemDto) => {
    setPayingAthlete(item.athleteId);
    setPaymentErrors((current) => ({ ...current, [item.athleteId]: '' }));
    const ids: string[] = [];
    try {
      for (const month of item.months) {
        if (month.remaining <= 0) continue;
        const record = await createPayment(quickPaymentRequest(item.athleteId, month.period, month.remaining));
        ids.push(record.paymentId);
      }
      setPaidAthletes((current) => [...current, item.athleteId]);
      setPaidToast({ text: t('Marked as paid · {name} · {amount}', { name: item.athleteName, amount: isolateLtr(formatMoney(item.remaining)) }), paymentIds: ids });
    } catch (error) {
      setPaymentErrors((current) => ({ ...current, [item.athleteId]: toApiError(error).message || t('Check your connection and try again.') }));
      if (ids.length) onPaymentsChanged?.();
    } finally {
      setPayingAthlete(null);
    }
  };

  const renderLatePayment = (item: LatePaymentItemDto) => (
    <li className="g-cm-card g-cm-athlete" data-severity="info" data-today-row="" data-kind="payment-late" key={`payment::${item.athleteId}`} data-testid="late-payment-row">
      <div className={rowShell}>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/5 text-g-text" aria-hidden="true"><Wallet className="h-4 w-4" /></span>
        <div className="flex min-w-0 flex-1 basis-[11rem] flex-col gap-0.5">
          <FitOneLine className="t-body text-g-text" minPx={11}>{item.athleteName}</FitOneLine>
          {/* Two lines that never break inside: the months, then the amount and how late. */}
          <span className="g-small g-muted">
            {t('No payment for {months}', { months: formatMonthNames(item.months.map((m) => m.period)) })}
          </span>
          <span className="g-small g-muted whitespace-nowrap" data-testid="late-payment-amount">
            <span className="g-num" dir="ltr">{formatMoney(item.remaining)}</span>
            {' · '}{tn(item.daysLate, 'Late {count} day', 'Late {count} days')}
          </span>
          {paymentErrors[item.athleteId] ? <span className="g-small text-missed" role="alert">{paymentErrors[item.athleteId]}</span> : null}
        </div>
        <div className={actionsShell}>
          <Link className="g-btn g-btn-sm g-cm-mini" data-today-action to="/planning/athletes?tab=payments" state={withBackNavigation({}, back)}>{t('Payments')}</Link>
          <button
            type="button"
            className="g-icon-btn g-cm-mini"
            data-today-handle
            data-testid="late-payment-paid"
            disabled={payingAthlete === item.athleteId}
            onClick={() => void markLatePaid(item)}
            title={t('Handled · marked as paid')}
            aria-label={t('Mark as paid: {name}', { name: item.athleteName })}
          >
            <Check aria-hidden="true" />
          </button>
        </div>
      </div>
    </li>
  );

  const renderTier = (severity: Severity) => {
    const cards = groups[severity];
    const extra = severity === 'important' ? renderDrafts() : null;
    const late = severity === 'info' ? lateRows : [];
    if (!cards.length && !extra && !late.length) return null;
    const count = cards.length + (extra ? 1 : 0) + late.length;
    return (
      <section key={severity} className="flex min-w-0 flex-col gap-2" aria-labelledby={`hub-tier-${severity}`}>
        <h3 className="g-cm-tier g-label sr-only" id={`hub-tier-${severity}`} data-tier={severity}>
          <span className="g-cm-tier-dot" aria-hidden="true" />
          {t(TIER_LABEL[severity])}
          <span className="g-num opacity-70" dir="ltr">{count}</span>
        </h3>
        <ul className="g-cm-rows m-0 flex min-w-0 list-none flex-col gap-2 p-0">
          {extra}
          {cards.map(renderCard)}
          {late.map(renderLatePayment)}
        </ul>
      </section>
    );
  };

  // J / K move between cards, E marks the focused card handled; Enter keeps its normal meaning on a button or link.
  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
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
    <>
    {lead ? <div className="g-cm-shortcuts" data-testid="today-shortcuts">{lead}</div> : null}
    <GlassCard as="section" aria-labelledby="hub-attention" className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-baseline gap-2">
        <h2 className="g-label m-0 outline-none" id="hub-attention" ref={headingRef} tabIndex={-1}>
          {canMarkHandled ? t('Needs you now') : t('Needs attention that week')}
        </h2>
        {cardCount > 0 ? <span className="g-small g-muted g-num" dir="ltr">{cardCount}</span> : null}
      </div>

      {notice ? <p className="g-small m-0 text-missed" role="alert">{notice}</p> : null}
      {approvedNotice ? <p className="g-small m-0 text-g-accent" role="status">{approvedNotice}</p> : null}
      {proposalsError ? <p className="g-small g-warn m-0">{t('Metric updates could not be loaded.')}</p> : null}

      {cardCount === 0 ? (
        <div className="g-cm-clear">
          <span className="g-cm-clear-mark" aria-hidden="true"><Check className="h-6 w-6" /></span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="t-lead m-0 text-g-text">{t('Everything is handled')}</p>
            <p className="g-small g-sub m-0">
              {!canMarkHandled
                ? t('Nobody needed attention that week.')
                : ranToday && ranToday.total > 0
                  ? t('{done}/{total} ran today', { done: ranToday.done, total: ranToday.total })
                  : t('All clear. Nobody needs you right now.')}
            </p>
          </div>
        </div>
      ) : (
        <div ref={listRef} onKeyDown={onListKeyDown} aria-keyshortcuts="J K E" className="flex min-w-0 flex-col gap-3" role="group" aria-label={t('Needs you')}>
          {(['urgent', 'important', 'info'] as const).map(renderTier)}
          <ul className="g-cm-legend m-0 list-none p-0" aria-hidden="true" data-testid="today-severity-legend">
            {(['urgent', 'important', 'info'] as const).map((severity) => (
              <li key={severity}><span className="g-cm-tier-dot" data-tier={severity} />{t(TIER_LABEL[severity])}</li>
            ))}
          </ul>
        </div>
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

      <CalendarEventDialog
        open={raceSheetOpen}
        onOpenChange={setRaceSheetOpen}
        mode="coach"
        event={raceSheet?.event ?? null}
        initialDate={raceSheet?.event.date ?? ''}
        initialAthleteId={raceSheet?.athleteId}
        athletes={raceSheet ? [{ athleteId: raceSheet.athleteId, displayName: raceSheet.name, status: 'active' } as Athlete] : []}
        groups={[]}
        onSaved={(saved) => { if (raceSheet && saved.status !== 'suggested') decideRace(raceSheet.athleteId, saved.eventId); }}
        onDeleted={(eventId) => { if (raceSheet) decideRace(raceSheet.athleteId, eventId); }}
      />

      {/* Portal: a fixed toast inside the blurred card would be positioned against the card. */}
      {toast ? createPortal(
        <div
          ref={toastRef}
          className="g-solid g-dock-floating flex w-[min(28rem,calc(100vw-32px))] items-center gap-2 rounded-g-lg py-1.5 ps-4 pe-1.5"
          role="status"
          aria-live="polite"
        >
          <span className="g-small min-w-0 flex-1 text-g-text">{toast.text}</span>
          <button type="button" className="g-btn g-btn-sm h-11 shrink-0" onClick={() => toast.rows.forEach(undo)}>{t('Undo')}</button>
          <button type="button" className="g-icon-btn shrink-0" onClick={closeToast} aria-label={t('Dismiss')}>
            <X aria-hidden="true" />
          </button>
        </div>,
        document.body,
      ) : null}
      <PaidUndoToast toast={paidToast} onClose={() => setPaidToast(null)} onUndone={() => onPaymentsChanged?.()} />
    </GlassCard>
    </>
  );
}
