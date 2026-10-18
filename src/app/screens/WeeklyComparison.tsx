import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { GlassEmptyState, GlassErrorState, GlassSkeleton, PageHeader } from '../components/glass';
import { SortableColumnHeader, parseDateSortValue, useSortableRows, type SortValue } from '../components/table/sorting';
import type {
  WeeklyComparisonResponseDto,
  WeeklyComparisonPeriodSummaryDto,
  WorkoutSummaryListItemDto,
} from '../api/contracts';
import { compareWeekly, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
import { ltr, t } from '../i18n/i18n.ts';
import { formatDistance, formatDuration } from '../utils/formatters';
import { getChangeMeaning, getStatusTone } from '../utils/statusTone';
import { isRunningWorkoutSummary } from '../utils/runningActivities';
import {
  WEEKLY_RANGE_OPTIONS,
  buildWeekLabel,
  buildWeekOptions,
  type WeekOption,
  type WeeklyVisibleRange,
} from '../utils/weeklyComparisonWeeks';
import { WeeklyOverview } from '../components/weekly/WeeklyOverview';
import { AthleteFitnessSection } from '../components/fitness/AthleteFitnessSection';
import { AppSelect } from '../components/glass';

type WeeklyComparisonPanelProps = {
  embedded?: boolean;
  /**
   * Activities already loaded by the parent screen (skips the panel's own /api/workouts call).
   * Omit it to let the panel fetch; pass null while the parent is still loading.
   */
  runs?: WorkoutSummaryListItemDto[] | null;
};

type ChangeState = 'up' | 'down' | 'flat' | 'new' | 'none';
type WeeklySortKey = 'week' | 'distance' | 'time' | 'runs';

type TableRow = WeeklyComparisonPeriodSummaryDto & {
  weekLabel: string;
  distanceChangeLabel: string;
  distanceChangeState: ChangeState;
  totalTimeChangeLabel: string;
  totalTimeChangeState: ChangeState;
};

function formatDistanceValue(distanceKm: number) {
  return formatDistance(Number.isFinite(distanceKm) && distanceKm > 0 ? distanceKm : 0);
}

function getWeeklySortValue(row: TableRow, key: WeeklySortKey): SortValue {
  if (key === 'week') {
    return parseDateSortValue(row.dateFrom);
  }

  if (key === 'distance') {
    return row.totalDistanceKm;
  }

  if (key === 'time') {
    return row.totalTimeSeconds;
  }

  return row.workoutCount;
}

function mergeWeekSummaries(
  weekOptions: WeekOption[],
  comparisonResponse: WeeklyComparisonResponseDto | null,
): WeeklyComparisonPeriodSummaryDto[] {
  const summariesById = new Map(
    (comparisonResponse?.periods ?? []).map((period) => [`${period.dateFrom}:${period.dateTo}`, period]),
  );

  return weekOptions.map((week) => {
    const existing = summariesById.get(`${week.dateFrom}:${week.dateTo}`);
    if (existing) {
      return existing;
    }

    return {
      label: week.label,
      dateFrom: week.dateFrom,
      dateTo: week.dateTo,
      totalDistanceKm: 0,
      totalTimeSeconds: 0,
      totalTimeMinutes: 0,
      workoutCount: 0,
      avgHr: 0,
      avgPace: '',
      distanceDeltaPct: 0,
      durationDeltaPct: 0,
      paceImprovementPct: 0,
    };
  });
}

function buildPercentChange(current: number, previous: number) {
  if (!Number.isFinite(previous) || previous < 0) {
    return { label: '-', state: 'none' as ChangeState };
  }

  if (previous === 0) {
    if (current === 0) {
      return { label: '0.0%', state: 'flat' as ChangeState };
    }

    return { label: t('New'), state: 'new' as ChangeState };
  }

  const raw = ((current - previous) / previous) * 100;
  if (Math.abs(raw) < 0.05) {
    return { label: '0.0%', state: 'flat' as ChangeState };
  }

  // Signed so the direction never depends on the arrow color alone.
  return {
    label: ltr(`${raw > 0 ? '+' : '−'}${Math.abs(raw).toFixed(1)}%`),
    state: raw > 0 ? 'up' as ChangeState : 'down' as ChangeState,
  };
}

function getChangeTone(state: ChangeState) {
  // By meaning (utils/statusTone): more volume is good (green). A lower-volume week (recovery, taper)
  // is not a bad outcome, so a decrease stays neutral, never red; the arrow and sign carry the direction.
  return getStatusTone(getChangeMeaning(state)).textClass;
}

function ChangeCell({ label, state }: { label: string; state: ChangeState }) {
  if (state === 'up') {
    return (
      <span className={`inline-flex min-w-0 items-center gap-0.5 ${getChangeTone(state)}`}>
        <ArrowUp aria-hidden="true" className="h-3 w-3 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  if (state === 'down') {
    return (
      <span className={`inline-flex min-w-0 items-center gap-0.5 ${getChangeTone(state)}`}>
        <ArrowDown aria-hidden="true" className="h-3 w-3 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  return <span className={getChangeTone(state)}>{label}</span>;
}

function MetricWithChange({
  value,
  changeLabel,
  changeState,
}: {
  value: string;
  changeLabel: string;
  changeState: ChangeState;
}) {
  // Value and change share one end-aligned column so the digits line up down the table.
  return (
    <div className="flex min-w-0 flex-col items-end leading-tight">
      <div className="g-num truncate text-g-text">{value}</div>
      <div className="mt-0.5 text-[12px] leading-tight sm:text-[12px]">
        <ChangeCell label={changeLabel} state={changeState} />
      </div>
    </div>
  );
}

export function WeeklyComparisonPanel({ embedded = false, runs }: WeeklyComparisonPanelProps) {
  const { athleteEmail } = useSession();
  const [workouts, setWorkouts] = useState<WorkoutSummaryListItemDto[]>([]);
  const [comparisonResponse, setComparisonResponse] = useState<WeeklyComparisonResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [visibleRange, setVisibleRange] = useState<WeeklyVisibleRange>('8');
  // Bumped by "Try again" to refetch.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setWorkouts([]);
    setComparisonResponse(null);
    setError('');
  }, [athleteEmail]);

  useEffect(() => {
    if (!athleteEmail) {
      return;
    }

    if (runs === null) {
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const sourceWorkouts = runs ?? (await fetchWorkouts({ athleteEmail })).items;
        if (cancelled) {
          return;
        }

        const runningWorkouts = sourceWorkouts.filter(isRunningWorkoutSummary);
        setWorkouts(runningWorkouts);
        // At most the last 12 weeks: the most the table can show.
        const weekOptions = buildWeekOptions(runningWorkouts);
        if (weekOptions.length >= 2) {
          const response = await compareWeekly(
            athleteEmail,
            weekOptions.slice().sort((left, right) => left.dateFrom.localeCompare(right.dateFrom)),
          );
          if (!cancelled) {
            setComparisonResponse(response);
          }
        } else if (!cancelled) {
          setComparisonResponse(null);
        }
      } catch (nextError) {
        if (!cancelled) {
          setError(toApiError(nextError).message);
          setComparisonResponse(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [athleteEmail, runs, reloadKey]);

  const weekOptions = useMemo(() => buildWeekOptions(workouts), [workouts]);
  const periods = useMemo(
    () => mergeWeekSummaries(weekOptions, comparisonResponse),
    [comparisonResponse, weekOptions],
  );

  const tableRows = useMemo<TableRow[]>(() => {
    return periods.map((period, index) => {
      const previousWeek = periods[index + 1];
      const distanceChange = previousWeek
        ? buildPercentChange(period.totalDistanceKm, previousWeek.totalDistanceKm)
        : { label: '-', state: 'none' as ChangeState };
      const totalTimeChange = previousWeek
        ? buildPercentChange(period.totalTimeSeconds, previousWeek.totalTimeSeconds)
        : { label: '-', state: 'none' as ChangeState };

      return {
        ...period,
        weekLabel: buildWeekLabel(period.dateFrom, period.dateTo),
        distanceChangeLabel: distanceChange.label,
        distanceChangeState: distanceChange.state,
        totalTimeChangeLabel: totalTimeChange.label,
        totalTimeChangeState: totalTimeChange.state,
      };
    });
  }, [periods]);

  const visibleRows = useMemo(
    () => tableRows.slice(0, Number.parseInt(visibleRange, 10)),
    [tableRows, visibleRange],
  );
  const {
    sortedRows: sortedVisibleRows,
    sortState: weeklySortState,
    setSort: setWeeklySort,
  } = useSortableRows({
    rows: visibleRows,
    initialSort: { key: 'week', direction: 'desc' },
    getValue: getWeeklySortValue,
  });

  if (!athleteEmail) {
    return (
      <div className={embedded ? '' : 'flex min-w-0 flex-col px-4 pt-safe pt-8 pb-8 lg:p-0'}>
        <GlassEmptyState title={t('Missing athlete context')} description={t('Sign in again before loading weekly analysis.')} />
      </div>
    );
  }

  const content = (
    <>
      {!embedded ? (
        <PageHeader title={t('Weekly Comparison')} subtitle={t('Compare your weekly distance, time, and run count over time.')} />
      ) : null}

      {loading || runs === null ? (
        <div className="g-glass g-card flex min-w-0 flex-col gap-3" aria-busy="true" data-testid="weekly-table-skeleton">
          <span className="sr-only" role="status">{t('Loading weekly comparison...')}</span>
          {[0, 1, 2, 3, 4].map((index) => <GlassSkeleton key={index} height={28} />)}
        </div>
      ) : error ? (
        <GlassErrorState
          title={t('Could not load the week-by-week table')}
          description={error}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      ) : weekOptions.length < 2 ? (
        <GlassEmptyState title={t('Not enough weeks yet')} description={t('At least two calendar weeks are needed for weekly comparison.')} />
      ) : (
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="g-field w-full min-w-0 sm:w-52">
              <label htmlFor="weekly-range">{t('Show')}</label>
              <AppSelect id="weekly-range" value={visibleRange} onChange={(selectedValue) => setVisibleRange(selectedValue as WeeklyVisibleRange)}>
                {WEEKLY_RANGE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{t(option.label)}</option>
                ))}
              </AppSelect>
            </div>
          </div>

          <div className="g-glass g-card overflow-hidden p-0">
            <div className="g-table-scroll w-full overflow-x-auto" data-weekly-table-wrapper>
              <table className="w-full table-fixed text-start text-[12px] min-[380px]:text-[12px] sm:text-sm" data-weekly-table>
                <colgroup>
                  <col className="w-[36%]" />
                  <col className="w-[25%]" />
                  <col className="w-[25%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <thead className="bg-white/[0.03] text-[12px] tracking-[0.02em] text-g-muted min-[380px]:text-[12px] sm:text-xs sm:tracking-[0.04em]">
                  <tr>
                    <SortableColumnHeader
                      sortKey="week"
                      sortState={weeklySortState}
                      onSort={setWeeklySort}
                      className="px-2 py-2 text-start font-medium sm:px-4 sm:py-2.5"
                      buttonClassName="inline-flex max-w-full items-center gap-1 text-start transition-colors hover:text-g-text"
                    >
                      {t('Week')}
                    </SortableColumnHeader>
                    <SortableColumnHeader
                      sortKey="distance"
                      sortState={weeklySortState}
                      onSort={setWeeklySort}
                      className="px-2 py-2 text-end text-[12px] font-medium min-[380px]:text-[12px] sm:px-4 sm:py-2.5 sm:text-xs"
                      buttonClassName="inline-flex max-w-full items-center justify-end gap-1 text-end transition-colors hover:text-g-text"
                    >
                      {t('Distance')}
                    </SortableColumnHeader>
                    <SortableColumnHeader
                      sortKey="time"
                      sortState={weeklySortState}
                      onSort={setWeeklySort}
                      className="px-2 py-2 text-end font-medium sm:px-4 sm:py-2.5"
                      buttonClassName="inline-flex max-w-full items-center justify-end gap-1 text-end transition-colors hover:text-g-text"
                    >
                      {t('Duration')}
                    </SortableColumnHeader>
                    <SortableColumnHeader
                      sortKey="runs"
                      sortState={weeklySortState}
                      onSort={setWeeklySort}
                      className="px-2 py-2 text-end font-medium sm:px-4 sm:py-2.5"
                      buttonClassName="inline-flex max-w-full items-center justify-end gap-1 text-end transition-colors hover:text-g-text"
                    >
                      {t('Runs')}
                    </SortableColumnHeader>
                  </tr>
                </thead>
                <tbody>
                  {sortedVisibleRows.map((row) => (
                    <tr key={`${row.dateFrom}:${row.dateTo}`} className="border-t border-g-hair-soft align-top">
                      <td className="px-2 py-2 text-start font-medium text-g-text sm:px-4 sm:py-2.5">
                        <bdi dir="ltr" className="g-num block truncate">{row.weekLabel}</bdi>
                      </td>
                      <td className="px-2 py-2 text-end sm:px-4 sm:py-2.5">
                        <MetricWithChange
                          value={formatDistanceValue(row.totalDistanceKm)}
                          changeLabel={row.distanceChangeLabel}
                          changeState={row.distanceChangeState}
                        />
                      </td>
                      <td className="px-2 py-2 text-end sm:px-4 sm:py-2.5">
                        <MetricWithChange
                          value={formatDuration(row.totalTimeSeconds > 0 ? row.totalTimeSeconds : 0)}
                          changeLabel={row.totalTimeChangeLabel}
                          changeState={row.totalTimeChangeState}
                        />
                      </td>
                      <td className="g-num px-2 py-2 text-end text-g-text sm:px-4 sm:py-2.5">{row.workoutCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-g-hair px-3 py-2 text-xs text-g-muted sm:px-4">
              {t('Showing {shown} of {total} weeks', { shown: visibleRows.length, total: tableRows.length })}
            </div>
          </div>
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div className="flex min-w-0 flex-col gap-4">{content}</div>;
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pt-safe pt-6 pb-8 lg:p-0">
      {content}
    </div>
  );
}

export function WeeklyComparison() {
  const { authContext } = useSession();
  // Fitness & form is the athlete's own data (B16), so only athletes get the card.
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  // The week-by-week table stays below the Glass overview and reuses the runs the overview loaded.
  return (
    <WeeklyOverview
      renderHistory={(runs) => <WeeklyComparisonPanel embedded runs={runs} />}
      footer={isAthlete ? <AthleteFitnessSection /> : null}
    />
  );
}
