import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import type { AthleteWorkoutListItemDto, WeeklyRunningTargetDto, WorkoutSummaryListItemDto } from '../../api/contracts';
import { toApiError } from '../../api/client';
import { fetchAthleteWorkouts, fetchMyWeeklyRunningTarget, fetchWorkouts } from '../../api/runcompare';
import { useSession } from '../../session-provider';
import { withBackNavigation } from '../../navigation/backNavigation';
import { CollapsibleCard, DateNavigator, GlassCard, GlassEmptyState, GlassErrorState, SegmentedControl, StatTile } from '../glass';
import { formatDuration, formatWeekRangeCompact } from '../../utils/formatters';
import { isRunningWorkoutSummary } from '../../utils/runningActivities';
import {
  addDaysToKey,
  buildWeekSummary,
  buildWeeklyHistory,
  formatKmDelta,
  formatMinutesDelta,
  formatRunsDelta,
  getRunDay,
  getWeekStartKey,
  type WeeklyBaselineMode,
} from '../../utils/weeklySummary';
import type { WeekDayLink } from '../../utils/weeklyInsight';
import {
  DEFAULT_PROGRESS_RANGE,
  PROGRESS_RANGES,
  baselineThrough,
  buildProgressSentence,
  buildWeekTableRows,
  lastWeeksNewestFirst,
  pointOffset,
  totalsThrough,
  weekBarTone,
  type ProgressRange,
} from '../../utils/progressWeeks';
import { PlannedDoneChart, type PlannedDoneWeek } from './PlannedDoneChart';
import { WeekTable } from './WeekTable';
import { DayList } from './DayList';
import { WeekRunsPanel } from './WeekRunsPanel';
import { PlanScoresInline } from '../PlanScores';
import { buildPlanScores } from '../../utils/planScores';
import { getLocale, t, tk } from '../../i18n/i18n.ts';

const MAX_HISTORY_WEEKS = 26;

const BASELINE_OPTIONS = [
  { value: 'last-week', label: tk('vs last week') },
  { value: 'four-week-avg', label: tk('vs 4-week avg') },
] as const;

function formatWeekTick(weekStart: string, currentWeekStart: string) {
  if (weekStart === currentWeekStart) return t('This wk');
  const [year, month, day] = weekStart.split('-').map(Number);
  return new Intl.DateTimeFormat(getLocale(), { month: 'short', day: 'numeric' }).format(new Date(year, month - 1, day));
}

function isDesktopNow() {
  try {
    return typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
  } catch {
    return false;
  }
}

function Skeleton() {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]" aria-hidden="true" data-testid="progress-skeleton">
      <div className="g-glass g-card h-[300px] animate-pulse" />
      <div className="g-glass g-card h-[300px] animate-pulse" />
    </div>
  );
}

/** Weekly tab: the shown week in one sentence and three numbers, 4/12/26 weeks of planned against done, the table. */
export function WeeklyTab() {
  const navigate = useNavigate();
  const { athleteEmail, authContext } = useSession();
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const currentWeekStart = getWeekStartKey(new Date());
  const [weekStart, setWeekStart] = useState(currentWeekStart);
  const [baselineMode, setBaselineMode] = useState<WeeklyBaselineMode>('last-week');
  const [range, setRange] = useState<ProgressRange>(DEFAULT_PROGRESS_RANGE);
  const [chartWeek, setChartWeek] = useState<string | null>(null);
  const [runs, setRuns] = useState<WorkoutSummaryListItemDto[] | null>(null);
  const [plans, setPlans] = useState<AthleteWorkoutListItemDto[]>([]);
  const [target, setTarget] = useState<WeeklyRunningTargetDto | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [desktop] = useState(isDesktopNow);

  useEffect(() => {
    if (!athleteEmail) return;
    let cancelled = false;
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
      });
    return () => {
      cancelled = true;
    };
  }, [athleteEmail, isAthlete, reloadKey]);

  const runningRuns = useMemo(() => (runs ?? []).filter(isRunningWorkoutSummary), [runs]);
  const targetKm = target?.hasTarget && target.targetKm ? target.targetKm : null;
  const summary = useMemo(() => buildWeekSummary({ weekStart, plans, runs: runningRuns, targetKm }), [plans, runningRuns, targetKm, weekStart]);
  const history = useMemo(() => buildWeeklyHistory(currentWeekStart, MAX_HISTORY_WEEKS, plans, runningRuns), [currentWeekStart, plans, runningRuns]);

  if (!athleteEmail) {
    return <GlassEmptyState title={t('Missing athlete context')} description={t('Sign in again before loading weekly analysis.')} />;
  }
  if (error) {
    return <GlassErrorState title={t('Could not load your weeks')} description={error} onRetry={() => setReloadKey((key) => key + 1)} />;
  }
  if (runs === null) return <Skeleton />;
  if (runningRuns.length === 0 && plans.length === 0) {
    return <GlassEmptyState title={t('No weeks to show yet')} description={t('Your weekly progress appears here after your first run.')} />;
  }

  const isCurrentWeek = weekStart === currentWeekStart;
  const weekEnd = addDaysToKey(weekStart, 6);
  const offset = pointOffset(weekStart);
  const now = totalsThrough(runningRuns, weekStart, offset);
  const baseline = baselineThrough(runningRuns, weekStart, baselineMode, offset);
  const deltaKm = baseline ? Math.round((now.km - baseline.km) * 10) / 10 : null;
  const plannedKm = summary.targetKm ?? (summary.plannedKm > 0 ? summary.plannedKm : null);
  const sentence = buildProgressSentence({ actualKm: summary.actualKm, plannedKm, deltaKm, baselineMode, isCurrentWeek });
  // Adherence (done of due) and execution (how well the done runs hit their targets), never blended.
  const weekScores = buildPlanScores({ doneCount: summary.doneCount, dueCount: summary.dueCount, executionScore: summary.avgComplianceScore });
  // The baseline is named by the sentence and the switch right under the tiles, so a tile shows only the difference.
  const subline = (text: string | null) => text ?? undefined;

  const chartHistory = lastWeeksNewestFirst(history, range);
  const chartWeeks: PlannedDoneWeek[] = chartHistory.map((point) => {
    const isCurrent = point.weekStart === currentWeekStart;
    const planned = point.plannedKm > 0 ? point.plannedKm : null;
    return {
      key: point.weekStart,
      weekEnd: addDaysToKey(point.weekStart, 6),
      label: formatWeekTick(point.weekStart, currentWeekStart),
      planned,
      actual: point.actualKm,
      runs: point.runCount,
      isCurrent,
      tone: weekBarTone(point.actualKm, planned, isCurrent),
    };
  });
  const tableRows = buildWeekTableRows(history.slice(-range));
  const chartRuns = chartWeek ? runningRuns.filter((run) => getRunDay(run) >= chartWeek && getRunDay(run) <= addDaysToKey(chartWeek, 6)) : [];

  const back = { to: '/progress', label: t('Progress') };
  const openDay = (link: WeekDayLink) => {
    if (link.kind === 'day') {
      navigate(`/calendar?date=${link.dayKey}`, { state: withBackNavigation({ source: 'progress' }, back) });
    } else if (link.kind === 'run') {
      navigate(`/workout/${link.activityId}`, { state: withBackNavigation({ workoutTitle: link.title, source: 'progress', focusPlannedVsActual: true }, back) });
    } else {
      navigate(`/workouts/scheduled/${link.assignedWorkoutId}`, { state: withBackNavigation({ source: 'progress' }, back) });
    }
  };
  const openRun = (run: WorkoutSummaryListItemDto) => navigate(`/workout/${run.activityId}`, {
    state: withBackNavigation({ workoutTitle: run.workoutName, source: 'progress' }, back),
  });

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:gap-5" data-screen="progress-weekly">
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:items-stretch">
        <GlassCard as="section" aria-labelledby="progress-week-title" className="flex min-w-0 flex-col gap-3">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h2 id="progress-week-title" className="g-label m-0">{t('The week')}</h2>
            <DateNavigator
              label={formatWeekRangeCompact(summary.weekStart, weekEnd)}
              onPrev={() => setWeekStart((current) => addDaysToKey(current, -7))}
              onNext={() => setWeekStart((current) => addDaysToKey(current, 7))}
              onToday={() => setWeekStart(currentWeekStart)}
              isCurrent={isCurrentWeek}
              prevLabel={t('Previous week')}
              nextLabel={t('Next week')}
              nextDisabled={isCurrentWeek}
            />
          </div>
          <p className="g-body m-0" data-testid="progress-sentence">
            <strong className="font-semibold text-g-text">{sentence.lead}</strong>{sentence.compare ? ` ${sentence.compare}` : ''}
          </p>
          <div className="grid min-w-0 grid-cols-3 gap-2 [&_.g-num]:whitespace-nowrap [&_.g-mid]:text-[clamp(20px,5.6vw,26px)]">
            <StatTile label={t('Distance')} value={(Math.round(summary.actualKm * 10) / 10).toFixed(1)} unit={` ${t('km')}`} sub={subline(formatKmDelta(deltaKm))} />
            <StatTile label={t('Time')} value={formatDuration(summary.actualSeconds)} sub={subline(baseline ? formatMinutesDelta(now.seconds - baseline.seconds) : null)} />
            <StatTile label={t('Runs')} value={String(summary.runCount)} sub={subline(baseline ? formatRunsDelta(Math.round((now.runs - baseline.runs) * 10) / 10) : null)} />
          </div>
          <SegmentedControl
            ariaLabel={t('Compare with')}
            options={BASELINE_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
            value={baselineMode}
            onChange={setBaselineMode}
            className="self-start"
          />
        </GlassCard>

        <GlassCard as="section" aria-labelledby="progress-chart-title" className="flex min-w-0 flex-col gap-3">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h2 id="progress-chart-title" className="g-label m-0">{t('Planned vs done')}</h2>
            <SegmentedControl
              ariaLabel={t('Weeks shown')}
              options={PROGRESS_RANGES.map((value) => ({ value: String(value), label: String(value) }))}
              value={String(range)}
              onChange={(value) => { setRange(Number(value) as ProgressRange); setChartWeek(null); }}
            />
          </div>
          <PlannedDoneChart
            weeks={chartWeeks}
            selectedKey={chartWeek}
            onSelect={(key) => setChartWeek((current) => (current === key ? null : key))}
            ariaLabel={t('Planned and done kilometres per week, last {count} weeks', { count: range })}
          />
          <p className="t-small g-muted m-0">{t('Time flows from right to left: this week is at the left edge. Tap a week to see its runs.')}</p>
          {chartWeek ? (
            <WeekRunsPanel weekStart={chartWeek} weekEnd={addDaysToKey(chartWeek, 6)} runs={chartRuns} onOpen={openRun} onClose={() => setChartWeek(null)} />
          ) : null}
        </GlassCard>
      </div>

      <CollapsibleCard cardId="progress-week-table" storageId={desktop ? 'progress-week-table-desktop' : 'progress-week-table'} defaultOpen={desktop} title={t('Week by week')} description={t('Last 6 weeks')}>
        <WeekTable rows={tableRows} />
      </CollapsibleCard>

      <CollapsibleCard cardId="progress-day-list" storageId={desktop ? 'progress-day-list-desktop' : 'progress-day-list'} defaultOpen={desktop} title={t('Day by day')} description={formatWeekRangeCompact(summary.weekStart, weekEnd)}>
        <DayList days={summary.days} onOpen={openDay} />
        {summary.plannedCount > 0 ? <div className="pt-1"><PlanScoresInline scores={weekScores} /></div> : null}
      </CollapsibleCard>
    </div>
  );
}
