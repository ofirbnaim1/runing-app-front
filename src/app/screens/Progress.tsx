import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { AthleteWorkoutListItemDto, WeeklyRunningTargetDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { toApiError } from '../api/client';
import { fetchAthleteWorkouts, fetchMyWeeklyRunningTarget, fetchWorkouts } from '../api/runcompare';
import { GlassEmptyState, GlassErrorState, PageHeader, SegmentedControl } from '../components/glass';
import { CompareCard } from '../components/progress/CompareCard';
import { CumulativeCard } from '../components/progress/CumulativeCard';
import { FormCard } from '../components/progress/FormCard';
import { IntensityCard } from '../components/progress/IntensityCard';
import { PaceTrendCard } from '../components/progress/PaceTrendCard';
import { PeriodHeroCard } from '../components/progress/PeriodHeroCard';
import { VolumeCard } from '../components/progress/VolumeCard';
import { useAthleteGender } from '../components/progress/useAthleteGender';
import { t } from '../i18n/i18n.ts';
import { useSession } from '../session-provider';
import { useIsDesktopShell } from '../components/shell/ShellSlots';
import {
  DEFAULT_PROGRESS_PERIOD,
  buildCumulative,
  buildPeriodHero,
  buildVolume,
  parseProgressPeriod,
  periodWindow,
  type ProgressPeriod,
} from '../utils/progressPeriods';
import { PERIOD_OPTIONS } from '../utils/progressText';
import { isRunningWorkoutSummary } from '../utils/runningActivities';

const EMPTY_PLANS: AthleteWorkoutListItemDto[] = [];

function Skeleton() {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2" aria-hidden="true" data-testid="progress-skeleton">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="g-glass g-card h-[300px] animate-pulse" />
        <div className="g-glass g-card h-[280px] animate-pulse" />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="g-glass g-card h-[300px] animate-pulse" />
        <div className="g-glass g-card h-[220px] animate-pulse" />
      </div>
    </div>
  );
}

/**
 * Progress (/progress): one scrolling screen for a chosen period (week, month, 3 months, half year, year).
 * Each card answers one question: how much so far against the period before, is the plan kept, is the pace
 * improving, is the intensity right, what is the form today, and how the last workout compares with the one
 * before. Time runs from old (left) to new (right) in every chart.
 */
export function Progress() {
  const [params, setParams] = useSearchParams();
  const period = parseProgressPeriod(params.get('period'));
  const { athleteEmail, authContext } = useSession();
  const isDesktop = useIsDesktopShell();
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const gender = useAthleteGender(isAthlete);
  const [today] = useState(() => new Date());
  const [runs, setRuns] = useState<WorkoutSummaryListItemDto[] | null>(null);
  const [plans, setPlans] = useState<AthleteWorkoutListItemDto[]>(EMPTY_PLANS);
  const [target, setTarget] = useState<WeeklyRunningTargetDto | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!athleteEmail) return;
    let cancelled = false;
    setError('');
    setRuns(null);
    Promise.all([
      fetchWorkouts({ athleteEmail }),
      isAthlete ? fetchAthleteWorkouts().catch(() => ({ items: EMPTY_PLANS })) : Promise.resolve({ items: EMPTY_PLANS }),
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
  const window = useMemo(() => periodWindow(period, today), [period, today]);
  const hero = useMemo(() => buildPeriodHero(window, runningRuns, plans, targetKm), [window, runningRuns, plans, targetKm]);
  const cumulative = useMemo(() => buildCumulative(window, runningRuns), [window, runningRuns]);
  const volume = useMemo(() => buildVolume(period, runningRuns, plans, today), [period, runningRuns, plans, today]);

  const choosePeriod = (next: ProgressPeriod) => {
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        updated.delete('tab');
        if (next === DEFAULT_PROGRESS_PERIOD) updated.delete('period');
        else updated.set('period', next);
        return updated;
      },
      { replace: true },
    );
  };

  let content;
  if (!athleteEmail) {
    content = <GlassEmptyState title={t('Missing athlete context')} description={t('Sign in again before loading weekly analysis.')} />;
  } else if (error) {
    content = <GlassErrorState title={t('Could not load your weeks')} description={error} onRetry={() => setReloadKey((key) => key + 1)} />;
  } else if (runs === null) {
    content = <Skeleton />;
  } else if (runningRuns.length === 0 && plans.length === 0) {
    content = <GlassEmptyState title={t('The chart fills in after your first run')} />;
  } else {
    content = (
      <div className="g-prog-grid grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-5">
        <div className="g-prog-col flex min-w-0 flex-col gap-4 lg:gap-5">
          <PeriodHeroCard window={window} hero={hero} />
          <CumulativeCard window={window} series={cumulative} />
          <VolumeCard model={volume} gender={gender} />
        </div>
        <div className="g-prog-col flex min-w-0 flex-col gap-4 lg:gap-5">
          <PaceTrendCard runs={runningRuns} period={period} gender={gender} today={today} />
          <IntensityCard runs={runningRuns} window={window} gender={gender} />
          {isAthlete ? <FormCard /> : null}
          <CompareCard runs={runningRuns} athleteEmail={athleteEmail} gender={gender} today={window.today} />
        </div>
      </div>
    );
  }

  return (
    <div className="g-page-stack flex min-w-0 flex-col px-4 pt-safe pb-8 lg:p-0" data-screen="progress">
      {/* Computer (2026-11-23 redesign): the period is a row of chips in the title row. */}
      <PageHeader
        title={t('Progress')}
        actions={isDesktop ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label={t('Period')} data-testid="progress-period-chips">
            {PERIOD_OPTIONS.map((option) => (
              <button key={option.value} type="button" className="g-chip g-chip-sm" aria-pressed={period === option.value} onClick={() => choosePeriod(option.value)}>
                {t(option.label)}
              </button>
            ))}
          </div>
        ) : undefined}
      />
      {isDesktop ? null : (
        <SegmentedControl
          options={PERIOD_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
          value={period}
          onChange={choosePeriod}
          ariaLabel={t('Period')}
          className="g-seg-fill w-full [&_.g-seg-option]:px-1.5"
        />
      )}
      {content}
    </div>
  );
}
