import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { getCoachDayReport, markCoachWorkoutSeen } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { CoachDayReportResponse } from '../../api/day-report-contracts';
import { DayAthleteCard, type DayCardAction } from './DayAthleteCard';
import {
  GlassCard,
  GlassEmptyState,
  GlassLoadingState,
  ProgressBar,
  Ring,
  StatusGlyph,
  ToneBadge,
} from '../glass';
import { getLocale, t, tn } from '../../i18n/i18n.ts';
import { withBackNavigation } from '../../navigation/backNavigation';
import { getPlanningSession } from '../../planning-session';
import { isEndpointUnavailable, toLocalIsoDay } from '../../utils/coachGlass';
import {
  DAY_FILTER_LABELS,
  DAY_FILTERS,
  DAY_SORTS,
  buildDayPath,
  countDayFilters,
  describeDayHeadline,
  filterDayRows,
  formatDeviation,
  getCompletionPercent,
    getDeviationTone,
  isRunUnseen,
  isWorkoutUnseen,
  markRowsSeen,
  isEveningSummary,
  normalizeDayParam,
  shiftDay,
  sortDayRows,
  type DayFilter,
  type DaySort,
} from '../../utils/dayReport';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: CoachDayReportResponse }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

function formatFullDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(date);
}

/** Short form for the navigator pill, e.g. "Thu 16 Oct". */
function formatShortDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date);
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(getLocale(), { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}

/** One "✓ Completed ........ 3" row next to the ring. Reads the same in LTR and RTL. */
function CountRow({ label, value, tone }: { label: string; value: number; tone: 'good' | 'partial' | 'bad' | 'planned' }) {
  return (
    <li className="flex min-w-0 items-center justify-between gap-3 py-1">
      <span className="g-small g-sub flex min-w-0 items-center gap-2">
        <StatusGlyph tone={tone} size={10} />
        <span className="truncate">{label}</span>
      </span>
      <span className={`g-num text-base font-semibold ${value > 0 ? 'text-g-text' : 'text-g-muted'}`}>{value}</span>
    </li>
  );
}

/** The "Today's workouts" part of the coach Today screen: who runs on a day, what was planned, what was done. */
export function DayReportPanel({ onCountChange, onTodaySummary }: {
  onCountChange?: (count: number | null) => void;
  /** Today's athletes who ran of those with a workout (the morning summary line). */
  onTodaySummary?: (ran: { done: number; total: number } | null) => void;
}) {
  const navigate = useNavigate();
  const { clubId } = getPlanningSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const todayIso = useMemo(() => toLocalIsoDay(), []);
  const date = normalizeDayParam(searchParams.get('date'), todayIso);
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  const [filter, setFilter] = useState<DayFilter>('all');
  const [groupId, setGroupId] = useState('');
  const [sort, setSort] = useState<DaySort>('status');
  const [now, setNow] = useState(() => new Date());

  // Re-read the clock each minute so the "day summary" framing flips at 19:00 without a reload.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    getCoachDayReport(date)
      .then((data) => {
        if (!cancelled) setState({ status: 'ready', data });
      })
      .catch((error) => {
        if (cancelled) return;
        setState(isEndpointUnavailable(error)
          ? { status: 'unavailable' }
          : { status: 'error', message: toApiError(error).message || t('Could not load the training day.') });
      });
    return () => {
      cancelled = true;
    };
  }, [date, reloadKey]);

  const goToDate = useCallback((next: string) => {
    setFilter('all');
    setSearchParams((current) => {
      const params = new URLSearchParams(current);
      if (next === todayIso) params.delete('date');
      else params.set('date', next);
      return params;
    }, { replace: true });
  }, [setSearchParams, todayIso]);

  const data = state.status === 'ready' ? state.data : null;
  const isToday = date === todayIso;
  const evening = isEveningSummary(isToday, now);
  const rows = data?.athletes ?? [];
  const counts = useMemo(() => countDayFilters(rows, groupId), [rows, groupId]);
  const visible = useMemo(() => sortDayRows(filterDayRows(rows, filter, groupId), sort), [rows, filter, groupId, sort]);
  const summary = data?.summary;
  const completionPercent = summary ? getCompletionPercent(summary) : null;
  const here = buildDayPath(date, todayIso);
  const plannedWorkouts = isToday ? (summary?.workoutsPlanned ?? null) : null;
  useEffect(() => { onCountChange?.(plannedWorkouts); }, [plannedWorkouts, onCountChange]);
  const ranDone = isToday && summary ? summary.completed + summary.partial : null;
  const ranTotal = isToday && summary ? summary.athletesPlanned : null;
  useEffect(() => {
    if (ranDone == null || ranTotal == null) return;
    onTodaySummary?.({ done: ranDone, total: ranTotal });
  }, [ranDone, ranTotal, onTodaySummary]);

  // Opening a finished workout clears its dot at once; the server call is idempotent and best-effort.
  const markSeen = (action: DayCardAction) => {
    const target = action.kind === 'run'
      ? (isRunUnseen(action.run) ? { kind: 'activity' as const, id: action.run.activityId } : null)
      : (isWorkoutUnseen(action.workout) ? { kind: 'assignment' as const, id: action.workout.assignedWorkoutId } : null);
    if (!target) return;
    setState((current) => current.status === 'ready'
      ? { status: 'ready', data: { ...current.data, athletes: markRowsSeen(current.data.athletes, action.athlete.athleteId, target) } }
      : current);
    markCoachWorkoutSeen({ athleteEmail: action.athlete.email, ...target }).catch(() => undefined);
  };

  const openAction = (action: DayCardAction) => {
    markSeen(action);
    const back = { to: here, label: t('Today') };
    const common = { clubId, athleteEmail: action.athlete.email, source: 'coach-day-report' };
    if (action.kind === 'run') {
      navigate(`/workout/${action.run.activityId}`, {
        state: withBackNavigation({ ...common, workoutTitle: action.run.name }, back),
      });
      return;
    }
    const { workout } = action;
    if (workout.activityId) {
      navigate(`/workout/${workout.activityId}`, {
        state: withBackNavigation({ ...common, workoutTitle: workout.name, plannedWorkoutKey: null, comparisonAvailable: true }, back),
      });
      return;
    }
    navigate(`/workouts/scheduled/${workout.assignedWorkoutId}`, {
      state: withBackNavigation({
        ...common,
        preview: {
          id: workout.assignedWorkoutId,
          title: workout.name,
          date,
          status: 'scheduled',
          type: 'planned',
          distanceMeters: workout.plannedDistanceKm != null ? Math.round(workout.plannedDistanceKm * 1000) : null,
          durationSeconds: workout.plannedDurationSeconds,
          avgPace: null,
          avgHr: null,
          targetSummary: '',
          activityId: null,
          assignedWorkoutId: workout.assignedWorkoutId,
          plannedWorkoutKey: null,
          comparisonAvailable: false,
          source: '',
        },
      }, back),
    });
  };

  const athleteLink = (athleteId: string) => `/planning/athlete-view?athleteId=${encodeURIComponent(athleteId)}`;
  const plannedKm = summary?.plannedKm ?? 0;
  const deviationText = summary ? formatDeviation(summary.distanceDeviationPercent) : '';
  const done = summary ? summary.completed + summary.partial : 0;
  const hasGroups = (data?.groups.length ?? 0) > 0;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-col">
          <h2 className="g-h3 m-0">{evening ? t('Day summary') : t("Today's workouts")}</h2>
          <p className="g-small g-sub m-0">
            {formatFullDay(date)}
            {data ? ` · ${describeDayHeadline(data.summary, data.isFuture)}` : ''}
          </p>
        </div>
        <div className="flex min-w-0 items-center gap-2" role="group" aria-label={`${t('Day')}: ${formatFullDay(date)}`}>
          <div className="g-seg flex-1 items-center justify-between sm:flex-none">
            <button type="button" className="g-seg-option h-9 px-2.5" aria-label={t('Previous day')} onClick={() => goToDate(shiftDay(date, -1))}>
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </button>
            <span className="g-small min-w-0 flex-1 truncate px-1 text-center font-semibold text-g-text-2" aria-live="polite">
              {formatShortDay(date)}
            </span>
            <button type="button" className="g-seg-option h-9 px-2.5" aria-label={t('Next day')} onClick={() => goToDate(shiftDay(date, 1))}>
              <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </button>
          </div>
          {!isToday ? (
            <button type="button" className="g-btn g-btn-sm shrink-0" onClick={() => goToDate(todayIso)}>{t('Today')}</button>
          ) : null}
          <button
            type="button"
            className="g-icon-btn shrink-0"
            aria-label={t('Refresh')}
            disabled={state.status === 'loading'}
            onClick={() => setReloadKey((value) => value + 1)}
          >
            <RefreshCw className={`h-4 w-4 ${state.status === 'loading' ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {state.status === 'loading' ? (
        <GlassLoadingState label={t('Loading the training day...')} />
      ) : state.status === 'unavailable' ? (
        <GlassEmptyState
          icon={<CalendarCheck className="h-5 w-5" />}
          title={t('The training day is not available yet')}
          description={t('The daily report will appear here once it is enabled for your club.')}
        />
      ) : state.status === 'error' ? (
        <GlassEmptyState
          title={t('Could not load the training day')}
          description={state.message}
          action={<button type="button" className="g-btn g-btn-sm" onClick={() => setReloadKey((value) => value + 1)}>{t('Try again')}</button>}
        />
      ) : data && summary ? (
        <>
          <GlassCard as="section" variant="tile" aria-labelledby="day-hero" className="flex min-w-0 flex-col gap-4">
            <h2 className="sr-only" id="day-hero">{t('Day totals')}</h2>

            {/* Ring on the start side, the four counts as rows beside it. Rows keep label and number aligned in RTL. */}
            <div className="flex min-w-0 items-center gap-5">
              <Ring
                value={done}
                max={Math.max(summary.athletesPlanned, 1)}
                size={108}
                strokeWidth={9}
                tone={summary.missed > 0 ? 'partial' : 'good'}
                label={<span dir="ltr">{done}/{summary.athletesPlanned}</span>}
                sub={completionPercent != null ? <span dir="ltr">{completionPercent}%</span> : undefined}
                ariaLabel={t('{done} of {planned} athletes did their workout', { done, planned: summary.athletesPlanned })}
              />
              <ul className="m-0 flex min-w-0 flex-1 list-none flex-col divide-y divide-g-hair-soft p-0">
                <CountRow label={t('Completed')} value={summary.completed} tone="good" />
                <CountRow label={t('Partial')} value={summary.partial} tone="partial" />
                <CountRow label={t('Missed')} value={summary.missed} tone="bad" />
                <CountRow label={t('Pending')} value={summary.pending} tone="planned" />
              </ul>
            </div>

            <div className="g-tile flex min-w-0 flex-col gap-3">
              <ProgressBar
                label={t('Team distance')}
                valueLabel={(
                  <span dir="ltr">
                    <span className="text-g-text">{summary.actualKm.toFixed(1)}</span>
                    <span className="g-muted"> / {plannedKm.toFixed(1)} {t('km')}</span>
                  </span>
                )}
                value={summary.actualKm}
                max={Math.max(plannedKm, summary.actualKm, 0.1)}
                tone="accent"
              />
              {deviationText || summary.avgComplianceScore != null || summary.unplannedRunCount > 0 ? (
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  {deviationText ? (
                    <ToneBadge tone={getDeviationTone(summary.distanceDeviationPercent)} className="max-w-full">
                      <span className="g-num" dir="ltr">{deviationText}</span> {t('vs plan on finished workouts')}
                    </ToneBadge>
                  ) : null}
                  {summary.avgComplianceScore != null ? (
                    <ToneBadge tone="neutral" plain className="max-w-full">
                      {t('Avg compliance')} <span className="g-num" dir="ltr">{Math.round(summary.avgComplianceScore * 100)}%</span>
                    </ToneBadge>
                  ) : null}
                  {summary.unplannedRunCount > 0 ? (
                    <ToneBadge tone="neutral" plain className="max-w-full">
                      {t('Unplanned runs')} <span className="g-num" dir="ltr">{summary.unplannedRunCount}</span>
                    </ToneBadge>
                  ) : null}
                </div>
              ) : null}
            </div>

            <p className="g-small g-muted m-0">
              {t('Updated {time}', { time: formatClock(data.generatedAt) })}
              {summary.rest > 0 ? ` · ${tn(summary.rest, '{count} without a workout', '{count} without a workout')}` : ''}
            </p>
          </GlassCard>

          {rows.length > 0 ? (
            <section className="flex min-w-0 flex-col gap-3" aria-label={t('Athletes')}>
              {/* Status chips scroll in one pill instead of wrapping into a ragged block. */}
              <div className="g-glass g-chips max-w-full" role="group" aria-label={t('Filter by status')}>
                {DAY_FILTERS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className="g-chip g-chip-sm"
                    aria-pressed={filter === key}
                    onClick={() => setFilter(key)}
                  >
                    {t(DAY_FILTER_LABELS[key])}
                    <span className="g-num opacity-70" dir="ltr">{counts[key]}</span>
                  </button>
                ))}
              </div>

              {/* Group and sort are chip rows, like the status filter: no dropdowns on the hub. */}
              {hasGroups ? (
                <div className="g-glass g-chips max-w-full" role="group" aria-label={t('Group')}>
                  <button type="button" className="g-chip g-chip-sm" aria-pressed={groupId === ''} onClick={() => setGroupId('')}>
                    {t('All groups')}
                  </button>
                  {data.groups.map((group) => (
                    <button
                      key={group.groupId}
                      type="button"
                      className="g-chip g-chip-sm"
                      aria-pressed={groupId === group.groupId}
                      onClick={() => setGroupId(group.groupId)}
                    >
                      {group.name}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="g-chips max-w-full" role="group" aria-label={t('Sort')}>
                {DAY_SORTS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className="g-chip g-chip-sm"
                    aria-pressed={sort === option.value}
                    onClick={() => setSort(option.value)}
                  >
                    {t(option.label)}
                  </button>
                ))}
              </div>

              {visible.length === 0 ? (
                <GlassEmptyState
                  title={t('No athletes match this filter')}
                  action={<button type="button" className="g-btn g-btn-sm" onClick={() => { setFilter('all'); setGroupId(''); }}>{t('Show everyone')}</button>}
                />
              ) : (
                <ul className="m-0 grid min-w-0 list-none grid-cols-1 gap-3 p-0">
                  {visible.map((athlete) => (
                    <DayAthleteCard key={athlete.athleteId} athlete={athlete} athleteLink={athleteLink(athlete.athleteId)} onOpen={openAction} />
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <GlassEmptyState
              title={t('No athletes in the club yet')}
              description={t('Add athletes and schedule workouts to see their day here.')}
            />
          )}
        </>
      ) : null}
    </div>
  );
}
