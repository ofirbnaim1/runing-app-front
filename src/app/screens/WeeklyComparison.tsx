import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Calendar } from 'lucide-react';
import { Card } from '../components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { SortableColumnHeader, parseDateSortValue, useSortableRows, type SortValue } from '../components/table/sorting';
import type {
  WeeklyComparisonPeriodRequestDto,
  WeeklyComparisonResponseDto,
  WeeklyComparisonPeriodSummaryDto,
  WorkoutSummaryListItemDto,
} from '../api/contracts';
import { compareWeekly, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import { LoadingState } from '../components/LoadingState';
import { useSession } from '../session-provider';
import { formatDistance, formatDuration, formatWeekRangeCompact } from '../utils/formatters';
import { isRunningWorkoutSummary } from '../utils/runningActivities';
import { WeeklyOverview } from '../components/weekly/WeeklyOverview';

type WeekOption = WeeklyComparisonPeriodRequestDto & {
  id: string;
};

type WeeklyComparisonPanelProps = {
  embedded?: boolean;
  /**
   * Activities already loaded by the parent screen (skips the panel's own /api/workouts call).
   * Omit it to let the panel fetch; pass null while the parent is still loading.
   */
  runs?: WorkoutSummaryListItemDto[] | null;
};

type VisibleRange = '4' | '8' | '12' | 'all';
type ChangeState = 'up' | 'down' | 'flat' | 'new' | 'none';
type WeeklySortKey = 'week' | 'distance' | 'time' | 'runs';

type TableRow = WeeklyComparisonPeriodSummaryDto & {
  weekLabel: string;
  distanceChangeLabel: string;
  distanceChangeState: ChangeState;
  totalTimeChangeLabel: string;
  totalTimeChangeState: ChangeState;
};

function parseWorkoutDate(dateValue: string) {
  if (!dateValue) {
    return null;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    const [year, month, day] = dateValue.split('-').map((part) => Number.parseInt(part, 10));
    return new Date(year, (month ?? 1) - 1, day ?? 1);
  }

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateValue)) {
    const [day, month, year] = dateValue.split('/').map((part) => Number.parseInt(part, 10));
    return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  }

  const fallback = new Date(dateValue);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function normalizeDate(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfWeek(dateValue: string | Date) {
  const baseDate = typeof dateValue === 'string' ? parseWorkoutDate(dateValue) : normalizeDate(dateValue);
  if (!baseDate) {
    return null;
  }

  const date = normalizeDate(baseDate);
  date.setDate(date.getDate() - date.getDay());
  return date;
}

function endOfWeek(dateValue: string | Date) {
  const start = startOfWeek(dateValue);
  if (!start) {
    return null;
  }

  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return end;
}

function toIsoDate(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildWeekLabel(dateFrom: string, dateTo: string) {
  return formatWeekRangeCompact(dateFrom, dateTo) || `${dateFrom}-${dateTo}`;
}

function buildWeekOptions(workouts: WorkoutSummaryListItemDto[]) {
  const workoutWeekStarts = workouts
    .map((workout) => startOfWeek(workout.activityDate || workout.date))
    .filter((value): value is Date => value !== null)
    .sort((left, right) => left.getTime() - right.getTime());

  const currentWeekStart = startOfWeek(new Date());
  if (!currentWeekStart) {
    return [];
  }

  const firstWeekStart = workoutWeekStarts[0] ?? currentWeekStart;
  const weeks: WeekOption[] = [];

  for (let cursor = normalizeDate(firstWeekStart); cursor.getTime() <= currentWeekStart.getTime(); cursor.setDate(cursor.getDate() + 7)) {
    const start = normalizeDate(cursor);
    const end = endOfWeek(start);
    if (!end) {
      continue;
    }

    const dateFrom = toIsoDate(start);
    const dateTo = toIsoDate(end);
    weeks.push({
      id: dateFrom,
      label: buildWeekLabel(dateFrom, dateTo),
      dateFrom,
      dateTo,
    });
  }

  return weeks.sort((left, right) => right.dateFrom.localeCompare(left.dateFrom));
}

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

    return { label: 'New', state: 'new' as ChangeState };
  }

  const raw = ((current - previous) / previous) * 100;
  if (Math.abs(raw) < 0.05) {
    return { label: '0.0%', state: 'flat' as ChangeState };
  }

  // Signed so the direction never depends on the arrow color alone.
  return {
    label: `${raw > 0 ? '+' : '−'}${Math.abs(raw).toFixed(1)}%`,
    state: raw > 0 ? 'up' as ChangeState : 'down' as ChangeState,
  };
}

function getChangeTone(state: ChangeState) {
  switch (state) {
    case 'up':
    case 'new':
      return 'text-emerald-400';
    // A lower-volume week (recovery, taper) is not a bad outcome, so it is not shown in red.
    case 'down':
    case 'flat':
      return 'text-zinc-300';
    default:
      return 'text-zinc-500';
  }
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
  return (
    <div className="min-w-0 leading-tight">
      <div className="truncate text-zinc-200">{value}</div>
      <div className="mt-0.5 text-[10px] leading-tight sm:text-[11px]">
        <ChangeCell label={changeLabel} state={changeState} />
      </div>
    </div>
  );
}

export function WeeklyComparisonPanel({ embedded = false, runs }: WeeklyComparisonPanelProps) {
  const { athleteEmail } = useSession();
  const [workouts, setWorkouts] = useState<WorkoutSummaryListItemDto[]>([]);
  const [comparisonResponse, setComparisonResponse] = useState<WeeklyComparisonResponseDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [visibleRange, setVisibleRange] = useState<VisibleRange>('8');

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
  }, [athleteEmail, runs]);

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

  const visibleRows = useMemo(() => {
    if (visibleRange === 'all') {
      return tableRows;
    }

    const limit = Number.parseInt(visibleRange, 10);
    return tableRows.slice(0, limit);
  }, [tableRows, visibleRange]);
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
      <div className={`${embedded ? 'px-0' : 'min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6'}`}>
        <Card className="max-w-md w-full border-zinc-800 bg-zinc-900/50 p-6">
          <h1 className="mb-2 text-xl font-semibold">Missing athlete context</h1>
          <p className="text-sm text-zinc-400">Log in again before loading weekly analysis.</p>
        </Card>
      </div>
    );
  }

  const content = (
    <>
      {!embedded ? (
        <div className="px-4 pt-safe pt-8 pb-4">
          <div className="mb-2 flex items-center gap-3">
            <Calendar className="h-6 w-6 text-blue-400" />
            <h1 className="text-2xl font-bold">Weekly Comparison</h1>
          </div>
          <p className="text-sm text-zinc-400">Compare your weekly distance, time, and run count over time.</p>
        </div>
      ) : null}

      {loading ? (
        <div className={embedded ? '' : 'px-4'}>
          <LoadingState cardClassName="border-zinc-800 bg-zinc-900/50 p-8" />
        </div>
      ) : error ? (
        <div className={embedded ? '' : 'px-4'}>
          <Card className="g-glass g-card p-8 text-center">
            <p className="text-zinc-300">{error}</p>
          </Card>
        </div>
      ) : weekOptions.length < 2 ? (
        <div className={embedded ? '' : 'px-4'}>
          <Card className="g-glass g-card p-8 text-center">
            <p className="text-zinc-400">At least two calendar weeks are needed for weekly comparison.</p>
          </Card>
        </div>
      ) : (
        <div className={embedded ? '' : 'px-4'}>
          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="w-full min-w-0 sm:w-52">
              <label className="mb-2 block text-xs font-medium text-zinc-400">Show</label>
              <Select value={visibleRange} onValueChange={(value) => setVisibleRange(value as VisibleRange)}>
                <SelectTrigger className="w-full min-w-0 bg-zinc-900 text-base text-white sm:text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-zinc-800 bg-zinc-900">
                  <SelectItem value="4" className="text-white">Last 4 weeks</SelectItem>
                  <SelectItem value="8" className="text-white">Last 8 weeks</SelectItem>
                  <SelectItem value="12" className="text-white">Last 12 weeks</SelectItem>
                  <SelectItem value="all" className="text-white">All weeks</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <Card className="g-glass g-card overflow-hidden p-0">
            <div className="g-table-scroll w-full overflow-x-auto" data-weekly-table-wrapper>
              <table className="w-full table-fixed text-left text-[10px] min-[380px]:text-[11px] sm:text-sm" data-weekly-table>
                <colgroup>
                  <col className="w-[40%]" />
                  <col className="w-[25%]" />
                  <col className="w-[25%]" />
                  <col className="w-[10%]" />
                </colgroup>
                <thead className="bg-white/[0.03] text-[9px] tracking-[0.02em] text-zinc-400 min-[380px]:text-[10px] sm:text-xs sm:tracking-[0.04em]">
                  <tr>
                    <SortableColumnHeader
                      sortKey="week"
                      sortState={weeklySortState}
                      onSort={setWeeklySort}
                      className="px-1 py-2 font-medium sm:px-2 sm:py-2.5"
                      buttonClassName="inline-flex max-w-full items-center gap-1 text-left transition-colors hover:text-zinc-100"
                    >
                      Week
                    </SortableColumnHeader>
                    <SortableColumnHeader
                      sortKey="distance"
                      sortState={weeklySortState}
                      onSort={setWeeklySort}
                      className="px-1 py-2 text-[9px] font-medium min-[380px]:text-[10px] sm:px-2 sm:py-2.5 sm:text-xs"
                      buttonClassName="inline-flex max-w-full items-center gap-1 text-left transition-colors hover:text-zinc-100"
                    >
                      Distance
                    </SortableColumnHeader>
                    <SortableColumnHeader
                      sortKey="time"
                      sortState={weeklySortState}
                      onSort={setWeeklySort}
                      className="px-1 py-2 font-medium sm:px-2 sm:py-2.5"
                      buttonClassName="inline-flex max-w-full items-center gap-1 text-left transition-colors hover:text-zinc-100"
                    >
                      Time
                    </SortableColumnHeader>
                    <SortableColumnHeader
                      sortKey="runs"
                      sortState={weeklySortState}
                      onSort={setWeeklySort}
                      className="px-0.5 py-2 text-center font-medium sm:px-1 sm:py-2.5"
                      buttonClassName="inline-flex max-w-full items-center justify-center gap-1 text-center transition-colors hover:text-zinc-100"
                    >
                      Runs
                    </SortableColumnHeader>
                  </tr>
                </thead>
                <tbody>
                  {sortedVisibleRows.map((row) => (
                    <tr key={`${row.dateFrom}:${row.dateTo}`} className="border-t border-g-hair-soft align-top">
                      <td className="px-1 py-2 font-medium text-white sm:px-2 sm:py-2.5" dir="ltr">
                        <div className="truncate">{row.weekLabel}</div>
                      </td>
                      <td className="px-1 py-2 sm:px-2 sm:py-2.5">
                        <MetricWithChange
                          value={formatDistanceValue(row.totalDistanceKm)}
                          changeLabel={row.distanceChangeLabel}
                          changeState={row.distanceChangeState}
                        />
                      </td>
                      <td className="px-1 py-2 sm:px-2 sm:py-2.5">
                        <MetricWithChange
                          value={formatDuration(row.totalTimeSeconds > 0 ? row.totalTimeSeconds : 0)}
                          changeLabel={row.totalTimeChangeLabel}
                          changeState={row.totalTimeChangeState}
                        />
                      </td>
                      <td className="px-0.5 py-2 text-center text-zinc-200 sm:px-1 sm:py-2.5">
                        <div>{row.workoutCount}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-g-hair px-3 py-2 text-xs text-g-muted">
              Showing {visibleRows.length} of {tableRows.length} weeks
            </div>
          </Card>
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div className="space-y-6">{content}</div>;
  }

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      {content}
    </div>
  );
}

export function WeeklyComparison() {
  // The week-by-week table stays below the Glass overview and reuses the runs the overview loaded.
  return <WeeklyOverview renderHistory={(runs) => <WeeklyComparisonPanel embedded runs={runs} />} />;
}
