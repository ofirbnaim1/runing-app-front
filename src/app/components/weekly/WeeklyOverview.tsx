import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type {
  AthleteWorkoutListItemDto,
  TrainingLoadResponseDto,
  WeeklyRunningTargetDto,
  WorkoutSummaryListItemDto,
} from '../../api/contracts';
import { toApiError } from '../../api/client';
import {
  fetchAthleteWorkouts,
  fetchMyTrainingLoad,
  fetchMyWeeklySummary,
  fetchMyWeeklyRunningTarget,
  fetchWorkouts,
} from '../../api/runcompare';
import { useSession } from '../../session-provider';
import { formatDuration, formatPace, formatWeekRangeCompact } from '../../utils/formatters';
import { isRunningWorkoutSummary } from '../../utils/runningActivities';
import {
  addDaysToKey,
  buildBaseline,
  buildWeekSummary,
  buildWeeklyHistory,
  compareWeekToBaseline,
  formatKmDelta,
  formatMinutesDelta,
  formatPaceDelta,
  formatRunsDelta,
  getWeekStartKey,
  type WeekDaySummary,
  type WeeklyBaselineMode,
} from '../../utils/weeklySummary';
import { ChipDock, GlassCard, GlassEmptyState, GlassLoadingState, HrZoneBar, PageHeader, Ring, SegmentedControl, StatTile, StatusBadge, ToneBadge } from '../glass';
import { PlanScoresInline } from '../PlanScores';
import { buildPlanScores } from '../../utils/planScores';
import { buildWeeklyInsight, buildWeeklyMetricItems, readZoneMinutes, resolveWeekDayLink, type WeekDayLink, type WeeklyMetric } from '../../utils/weeklyInsight';
import { withBackNavigation } from '../../navigation/backNavigation';
import { cn } from '../ui/utils';
import { WeeklyBarsChart, type WeeklyBarPoint } from './WeeklyBarsChart';
import { getLocale, t, tk, tn } from '../../i18n/i18n.ts';

const HISTORY_WEEKS = 8;

const BASELINE_OPTIONS = [
  { value: 'last-week', label: tk('vs last week') },
  { value: 'four-week-avg', label: tk('vs 4-week avg') },
] as const;

function formatKm(value: number) {
  return (Math.round(value * 10) / 10).toFixed(1);
}

function formatWeekTick(weekStart: string, currentWeekStart: string) {
  if (weekStart === currentWeekStart) return t('This wk');
  const [year, month, day] = weekStart.split('-').map(Number);
  return new Intl.DateTimeFormat(getLocale(), { month: 'short', day: 'numeric' }).format(new Date(year, month - 1, day));
}

function DayRow({ day, onOpen }: { day: WeekDaySummary; onOpen: (link: WeekDayLink) => void }) {
  const plan = day.planned[0] ?? null;
  const title = day.planned.length > 0
    ? day.planned.map((entry) => entry.title).join(' + ')
    : day.runCount > 0
      ? (day.runCount > 1 ? t('Run × {count}', { count: day.runCount }) : t('Run'))
      : t('Rest');
  const kmLabel = day.actualKm > 0 ? formatKm(day.actualKm) : null;

  let badge: ReactNode = <ToneBadge tone="neutral" title={t('No workout')}>—</ToneBadge>;
  if (plan?.executionStatus) {
    // A done plan reads as the km run that day; the colour still follows executionStatus.
    const label = (plan.executionStatus === 'completed' || plan.executionStatus === 'partial') && kmLabel ? kmLabel : null;
    badge = <StatusBadge status={plan.executionStatus} label={label} />;
  } else if (day.runCount > 0) {
    badge = <StatusBadge status="unplanned" label={kmLabel ? `${kmLabel} ${t('km')}` : null} />;
  } else if (plan) {
    badge = <ToneBadge tone="planned">{t('Planned')}</ToneBadge>;
  }

  const link = resolveWeekDayLink(day);
  const content = (
    <>
      <span className="g-small g-muted w-9 shrink-0">{t(day.weekday)}</span>
      <span className={cn('min-w-0 flex-1 truncate text-[14.5px]', day.planned.length || day.runCount ? 'text-g-text' : 'text-g-muted')}>{title}</span>
      {badge}
      {link ? <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" /> : <span aria-hidden="true" className="w-4 shrink-0" />}
    </>
  );

  return (
    <li className="min-w-0 border-b border-g-hair-soft last:border-0">
      {link ? (
        <button
          type="button"
          onClick={() => onOpen(link)}
          className="flex min-h-[48px] w-full min-w-0 items-center gap-3 bg-transparent py-2 text-start text-inherit"
          aria-label={`${t(day.weekday)}: ${title}. ${link.kind === 'run' ? t('Workout details') : t('Open the planned workout')}`}
        >
          {content}
        </button>
      ) : (
        <div className="flex min-h-[48px] min-w-0 items-center gap-3 py-2">{content}</div>
      )}
    </li>
  );
}

// Shown while the week loads, so no 0.0 km figure appears before the data does.
function WeeklySkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-4" aria-hidden="true" data-testid="weekly-skeleton">
      <div className="g-glass g-card h-[232px] animate-pulse lg:hidden" />
      <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {[0, 1, 2, 3].map((index) => <div key={index} className={cn('g-glass g-card h-[92px] animate-pulse', index === 0 && 'hidden lg:block')} />)}
      </div>
      <div className="g-glass g-card h-[280px] animate-pulse" />
    </div>
  );
}

type WeeklyOverviewProps = {
  /** Week-by-week table rendered under the overview, given the loaded runs (null while loading). */
  renderHistory?: (runs: WorkoutSummaryListItemDto[] | null) => ReactNode;
  /** Extra section at the very bottom of the screen (e.g. the "Fitness & form" card). */
  footer?: ReactNode;
};

export function WeeklyOverview({ renderHistory, footer }: WeeklyOverviewProps) {
  const navigate = useNavigate();
  const { athleteEmail, authContext } = useSession();
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const currentWeekStart = getWeekStartKey(new Date());
  const [weekStart, setWeekStart] = useState(currentWeekStart);
  const [baselineMode, setBaselineMode] = useState<WeeklyBaselineMode>('last-week');
  const [metric, setMetric] = useState<WeeklyMetric>('distance');
  const [runs, setRuns] = useState<WorkoutSummaryListItemDto[] | null>(null);
  const [plans, setPlans] = useState<AthleteWorkoutListItemDto[]>([]);
  const [target, setTarget] = useState<WeeklyRunningTargetDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [load, setLoad] = useState<TrainingLoadResponseDto | null>(null);
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
  // B11: minutes in Z1..Z5 for the shown week, from the backend weekly summary (athletes only).
  const [weekZoneMinutes, setWeekZoneMinutes] = useState<number[] | null>(null);

  useEffect(() => {
    if (!athleteEmail) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    setRuns(null);

    Promise.all([
      fetchWorkouts({ athleteEmail }),
      isAthlete ? fetchAthleteWorkouts().catch(() => ({ items: [] as AthleteWorkoutListItemDto[] })) : Promise.resolve({ items: [] as AthleteWorkoutListItemDto[] }),
      isAthlete ? fetchMyWeeklyRunningTarget().catch(() => null) : Promise.resolve(null),
    ])
      .then(([workoutResponse, athleteWorkouts, weeklyTarget]) => {
        if (cancelled) return;
        setRuns(workoutResponse.items);
        setPlans(athleteWorkouts.items);
        setTarget(weeklyTarget);
      })
      .catch((err) => {
        if (cancelled) return;
        setRuns([]);
        setError(toApiError(err).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [athleteEmail, isAthlete]);

  useEffect(() => {
    setWeekZoneMinutes(null);
    if (!isAthlete) return;
    let cancelled = false;
    fetchMyWeeklySummary(weekStart === currentWeekStart ? undefined : weekStart)
      .then((summary) => {
        if (!cancelled) setWeekZoneMinutes(readZoneMinutes(summary.zoneMinutes));
      })
      .catch(() => {
        if (!cancelled) setWeekZoneMinutes(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isAthlete, weekStart, currentWeekStart]);

  // D5 data is loaded only when its chip is opened.
  useEffect(() => {
    if (metric !== 'load' || loadState !== 'idle') return;
    if (!isAthlete) {
      setLoadState('unavailable');
      return;
    }
    setLoadState('loading');
    fetchMyTrainingLoad(HISTORY_WEEKS - 1)
      .then((response) => {
        setLoad(response);
        setLoadState('ready');
      })
      .catch(() => setLoadState('unavailable'));
  }, [isAthlete, loadState, metric]);

  const runningRuns = useMemo(() => (runs ?? []).filter(isRunningWorkoutSummary), [runs]);
  const targetKm = target?.hasTarget && target.targetKm ? target.targetKm : null;
  const summary = useMemo(
    () => buildWeekSummary({ weekStart, plans, runs: runningRuns, targetKm }),
    [plans, runningRuns, targetKm, weekStart],
  );
  const history = useMemo(() => buildWeeklyHistory(weekStart, HISTORY_WEEKS, plans, runningRuns), [plans, runningRuns, weekStart]);
  const baseline = useMemo(() => buildBaseline(history, weekStart, baselineMode), [baselineMode, history, weekStart]);
  const deltas = compareWeekToBaseline(summary, baseline);
  // Adherence (done of due) and execution (how well the done runs hit their targets), never blended.
  const weekScores = buildPlanScores({ doneCount: summary.doneCount, dueCount: summary.dueCount, executionScore: summary.avgComplianceScore });
  const upcomingCount = summary.days.reduce((sum, day) => sum + day.planned.filter((entry) => entry.executionStatus === 'planned').length, 0);
  const baselineLabel = baselineMode === 'last-week' ? t('vs last week') : t('vs 4-week avg');
  const baselineOptions = BASELINE_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }));
  // Time in each heart-rate zone for the shown week; the Zones chip stays hidden without data.
  const zoneMinutes = weekZoneMinutes;
  const metricItems = buildWeeklyMetricItems(zoneMinutes).map((item) => ({ ...item, label: t(item.label) }));
  const activeMetric: WeeklyMetric = metric === 'zones' && !zoneMinutes ? 'distance' : metric;

  if (!athleteEmail) {
    return (
      <div className="flex min-w-0 flex-col px-4 pt-safe pt-8 pb-8 lg:p-0">
        <GlassEmptyState title={t('Missing athlete context')} description={t('Sign in again before loading weekly analysis.')} />
      </div>
    );
  }

  const isCurrentWeek = weekStart === currentWeekStart;
  // Skeletons until the runs are in: never 0.0 km tiles under a loader.
  const ready = !loading && runs !== null;
  const insight = buildWeeklyInsight({ summary, distanceDeltaKm: deltas.distanceKm, baselineMode, isCurrentWeek, scores: weekScores, upcomingCount });
  const distanceDeltaText = formatKmDelta(deltas.distanceKm);

  const openDay = (link: WeekDayLink) => {
    const back = { to: '/weekly', label: t('Weekly') };
    if (link.kind === 'day') {
      navigate(`/calendar?date=${link.dayKey}`, { state: withBackNavigation({ source: 'weekly' }, back) });
      return;
    }
    if (link.kind === 'run') {
      navigate(`/workout/${link.activityId}`, {
        state: withBackNavigation({ workoutTitle: link.title, source: 'weekly', focusPlannedVsActual: true }, back),
      });
      return;
    }
    navigate(`/workouts/scheduled/${link.assignedWorkoutId}`, { state: withBackNavigation({ source: 'weekly' }, back) });
  };
  const rangeLabel = formatWeekRangeCompact(summary.weekStart, summary.weekEnd) || `${summary.weekStart} – ${summary.weekEnd}`;
  const ringMax = summary.targetKm ?? (summary.plannedKm > 0 ? summary.plannedKm : null);
  const ringSub = summary.targetKm ? t('of {km} km target', { km: formatKm(summary.targetKm) }) : summary.plannedKm > 0 ? t('of {km} km planned', { km: formatKm(summary.plannedKm) }) : t('km this week');

  const distancePoints: WeeklyBarPoint[] = history.map((point) => ({
    key: point.weekStart,
    label: formatWeekTick(point.weekStart, currentWeekStart),
    planned: point.plannedKm > 0 ? point.plannedKm : null,
    actual: point.actualKm,
    isCurrent: point.weekStart === currentWeekStart,
  }));
  const timePoints: WeeklyBarPoint[] = history.map((point) => ({
    key: point.weekStart,
    label: formatWeekTick(point.weekStart, currentWeekStart),
    planned: point.plannedSeconds > 0 ? point.plannedSeconds / 3600 : null,
    actual: point.actualSeconds / 3600,
    isCurrent: point.weekStart === currentWeekStart,
  }));
  const loadPoints: WeeklyBarPoint[] = (load?.weeks ?? []).map((week) => ({
    key: week.weekStart,
    label: week.isCurrentWeek ? t('This wk') : formatWeekTick(week.weekStart, currentWeekStart),
    planned: null,
    actual: week.trimp,
    isCurrent: week.isCurrentWeek,
  }));
  const withoutHr = (load?.weeks ?? []).reduce((sum, week) => sum + week.activitiesWithoutHr, 0);

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pt-safe pt-6 pb-8 lg:gap-5 lg:p-0" data-screen="weekly">
      <PageHeader
        title={t('Weekly Comparison')}
        subtitle={t('{range} · planned vs actual volume', { range: rangeLabel })}
        actions={(
          <>
            <div className="flex items-center gap-2">
              <button type="button" className="g-icon-btn" aria-label={t('Previous week')} onClick={() => setWeekStart((current) => addDaysToKey(current, -7))}>
                <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
              </button>
              <button type="button" className="g-btn g-btn-sm" onClick={() => setWeekStart(currentWeekStart)} disabled={isCurrentWeek}>
                {t('This week')}
              </button>
              <button
                type="button"
                className="g-icon-btn disabled:opacity-40"
                aria-label={t('Next week')}
                disabled={isCurrentWeek}
                onClick={() => setWeekStart((current) => addDaysToKey(current, 7))}
              >
                <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
              </button>
            </div>
            <SegmentedControl ariaLabel={t('Compare with')} options={baselineOptions} value={baselineMode} onChange={setBaselineMode} />
          </>
        )}
      />

      {error ? <div role="alert" className="g-glass g-card p-4 text-[13.5px] text-missed">{error}</div> : null}
      {loading ? <GlassLoadingState variant="inline" label={t('Loading your weeks...')} /> : null}

      {!ready ? <WeeklySkeleton /> : (
      <>
      <p className="g-body g-sub m-0 px-1" data-testid="weekly-insight">{insight}</p>

      <GlassCard variant="solid" className="flex flex-col items-center gap-2 lg:hidden">
        {ringMax ? (
          <Ring
            value={summary.actualKm}
            max={ringMax}
            size={200}
            strokeWidth={10}
            tone="actual"
            label={formatKm(summary.actualKm)}
            sub={ringSub}
            ariaLabel={`${formatKm(summary.actualKm)} ${t('km')} ${ringSub}`}
          />
        ) : (
          <StatTile variant="none" size="lg" label={t('Distance')} value={formatKm(summary.actualKm)} unit={` ${t('km')}`} />
        )}
        {distanceDeltaText ? <p className="g-small g-sub m-0" data-testid="weekly-distance-change">{distanceDeltaText} {baselineLabel}</p> : null}
      </GlassCard>

      <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatTile
          variant="glass"
          className="hidden lg:flex"
          label={t('Distance')}
          value={formatKm(summary.actualKm)}
          unit={` ${t('km')}`}
          sub={formatKmDelta(deltas.distanceKm) ? `${formatKmDelta(deltas.distanceKm)} ${baselineLabel}` : undefined}
          hint={summary.targetKm ? t('{percent}% of {km} km target', { percent: summary.targetPercent, km: formatKm(summary.targetKm) }) : undefined}
        />
        <StatTile
          variant="glass"
          label={t('Duration')}
          value={formatDuration(summary.actualSeconds)}
          sub={formatMinutesDelta(deltas.seconds) ? `${formatMinutesDelta(deltas.seconds)} ${baselineLabel}` : undefined}
        />
        <StatTile
          variant="glass"
          label={t('Runs')}
          value={String(summary.runCount)}
          sub={summary.plannedCount > 0 ? weekScores.adherence?.label ?? t('Nothing due yet') : t('No planned workouts')}
          hint={formatRunsDelta(deltas.runs) ? `${formatRunsDelta(deltas.runs)} ${baselineLabel}` : undefined}
        />
        <StatTile
          variant="glass"
          className="col-span-2 lg:col-span-1"
          label={t('Avg pace')}
          value={summary.avgPaceSecondsPerKm ? formatPace(summary.avgPaceSecondsPerKm) : '—'}
          sub={formatPaceDelta(deltas.paceSeconds) ? `${formatPaceDelta(deltas.paceSeconds)} ${baselineLabel}` : undefined}
        />
      </div>

      <ChipDock ariaLabel={t('Weekly metric')} items={metricItems} value={activeMetric} onChange={setMetric} size="sm" className="max-w-full overflow-x-auto" />

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        <GlassCard as="section" aria-labelledby="weekly-chart-title" className="flex min-w-0 flex-col gap-4">
          {activeMetric === 'distance' || activeMetric === 'time' ? (
            <>
              <h2 className="g-label m-0" id="weekly-chart-title">{activeMetric === 'distance' ? t('Last {count} weeks · km', { count: HISTORY_WEEKS }) : t('Last {count} weeks · hours', { count: HISTORY_WEEKS })}</h2>
              <WeeklyBarsChart
                points={activeMetric === 'distance' ? distancePoints : timePoints}
                formatValue={activeMetric === 'distance' ? (value) => `${formatKm(value)} ${t('km')}` : (value) => formatDuration(value * 3600)}
                ariaLabel={activeMetric === 'distance' ? t('Planned and actual kilometres per week, last {count} weeks', { count: HISTORY_WEEKS }) : t('Planned and actual time per week, last {count} weeks', { count: HISTORY_WEEKS })}
                plannedLabel={activeMetric === 'distance' ? t('Planned') : t('Planned (est.)')}
              />
              <p className="g-small g-muted m-0">{t("Planned uses your coach's estimated distance and time; weeks start on Sunday.")}</p>
            </>
          ) : activeMetric === 'load' ? (
            <>
              <h2 className="g-label m-0" id="weekly-chart-title">{t('Training load · TRIMP per week')}</h2>
              {loadState === 'loading' || loadState === 'idle' ? (
                <GlassLoadingState variant="inline" label={t('Loading training load...')} />
              ) : loadState === 'unavailable' || !load ? (
                <p className="g-small g-muted m-0">{t('Training load is not available yet.')}</p>
              ) : !load.hrInputsAvailable ? (
                <p className="g-small g-sub m-0">{t('Add resting HR and max HR to your profile to see training load.')}</p>
              ) : (
                <>
                  <WeeklyBarsChart
                    points={loadPoints}
                    showPlanned={false}
                    actualLabel={t('Load')}
                    formatValue={(value) => `${Math.round(value)}`}
                    ariaLabel={t('Training load (TRIMP) per week; the current week is still in progress')}
                  />
                  {withoutHr > 0 ? (
                    <p className="g-small g-muted m-0">{tn(withoutHr, '{count} run without heart-rate data could not be scored.', '{count} runs without heart-rate data could not be scored.')}</p>
                  ) : null}
                </>
              )}
            </>
          ) : (
            <>
              <h2 className="g-label m-0" id="weekly-chart-title">{t('Time in heart-rate zones')}</h2>
              {zoneMinutes ? <HrZoneBar minutes={zoneMinutes} /> : null}
            </>
          )}
        </GlassCard>

        <GlassCard as="section" aria-labelledby="weekly-days-title" className="flex min-w-0 flex-col gap-2">
          <h2 className="g-label m-0" id="weekly-days-title">{t('Day by day')}</h2>
          <ul className="m-0 flex list-none flex-col p-0">
            {summary.days.map((day) => (
              <DayRow key={day.dayKey} day={day} onOpen={openDay} />
            ))}
          </ul>
          {summary.plannedCount > 0 ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 pt-1">
              <PlanScoresInline scores={weekScores} />
              <p className="g-small g-muted m-0">
                {[
                  t('{count} planned', { count: summary.plannedCount }),
                  summary.missedCount > 0 ? t('{count} missed', { count: summary.missedCount }) : '',
                  upcomingCount > 0 ? t('{count} to come', { count: upcomingCount }) : '',
                ].filter(Boolean).join(' · ')}
              </p>
            </div>
          ) : null}
        </GlassCard>
      </div>
      </>
      )}

      {renderHistory ? (
        <section className="flex min-w-0 flex-col gap-3" aria-labelledby="weekly-history-title">
          <h2 className="g-label m-0 px-1" id="weekly-history-title">{t('Week by week')}</h2>
          {renderHistory(loading ? null : runs)}
        </section>
      ) : null}

      {footer}
    </div>
  );
}
