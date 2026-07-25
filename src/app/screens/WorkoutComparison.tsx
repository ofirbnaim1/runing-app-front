import { Fragment, useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { useLocation } from 'react-router';
import type {
  WorkoutComparisonItemDto,
  WorkoutComparisonLapPointDto,
  WorkoutComparisonLapValueDto,
  WorkoutComparisonResponseDto,
  WorkoutComparisonSplitValueDto,
  WorkoutComparisonStepPointDto,
  WorkoutComparisonStepValueDto,
  WorkoutSummaryListItemDto,
} from '../api/contracts';
import { toApiError } from '../api/client';
import { compareWorkouts, fetchWorkouts } from '../api/runcompare';
import { InfoTip } from '../components/InfoTip';
import { LoadingState } from '../components/LoadingState';
import { MobileSortControl, compareSortValues, parseDateSortValue, useSortableRows, type SortDirection, type SortOption, type SortValue } from '../components/table/sorting';
import { WorkoutSelector } from '../components/WorkoutSelector';
import { Card } from '../components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import type { Workout } from '../data/workouts';
import { useSession } from '../session-provider';
import { formatAppDateShortYear, formatDistanceKm, formatDurationHms } from '../utils/formatters';
import { WeeklyComparisonPanel } from './WeeklyComparison';

type SelectionMode = 'workouts' | 'periods';
type ComparisonSortKey = 'order' | 'workout' | 'date' | 'distance' | 'time' | 'pace' | 'hr';

type CompareCell = {
  distanceKm: number | null;
  timeSeconds: number | null;
  paceSeconds: number | null;
  avgHr: number | null;
};

type CompareRow = {
  key: string;
  label: string;
  cells: Record<string, CompareCell | null>;
};

const WORKOUT_COLORS = [
  { border: 'border-blue-500', text: 'text-blue-300' },
  { border: 'border-purple-500', text: 'text-purple-300' },
  { border: 'border-orange-500', text: 'text-orange-300' },
  { border: 'border-emerald-500', text: 'text-emerald-300' },
  { border: 'border-red-500', text: 'text-red-300' },
  { border: 'border-yellow-500', text: 'text-yellow-300' },
  { border: 'border-pink-500', text: 'text-pink-300' },
  { border: 'border-cyan-500', text: 'text-cyan-300' },
];

const COMPARISON_METRICS = [
  { key: 'distance', label: 'Distance' },
  { key: 'time', label: 'Time' },
  { key: 'pace', label: 'Pace' },
  { key: 'hr', label: 'HR' },
] as const;

const COMPARISON_SORT_OPTIONS: SortOption<ComparisonSortKey>[] = [
  { key: 'order', label: 'Default' },
  { key: 'workout', label: 'Workout' },
  { key: 'date', label: 'Date' },
  { key: 'distance', label: 'Distance' },
  { key: 'time', label: 'Time' },
  { key: 'pace', label: 'Pace' },
  { key: 'hr', label: 'HR' },
];

type ComparisonMetricKey = (typeof COMPARISON_METRICS)[number]['key'];

function toSelectorWorkout(workout: WorkoutSummaryListItemDto): Workout {
  const paceParts = workout.avgPace.split(':');
  const minutes = Number.parseInt(paceParts[0] ?? '0', 10);
  const seconds = Number.parseInt(paceParts[1] ?? '0', 10);

  return {
    id: workout.activityId,
    title: workout.workoutName,
    date: workout.activityDate || workout.date,
    type: 'easy',
    distance: workout.totalDistanceKm,
    duration: Math.round(workout.totalTimeSeconds / 60),
    avgPace: minutes + seconds / 60,
    avgHeartRate: workout.avgHr,
    calories: 0,
    elevation: 0,
    segments: [],
    splits: [],
    splitType: 'distance',
    detailedSplits: [],
  };
}

function formatFullDuration(totalSeconds: number | null | undefined) {
  if (!Number.isFinite(totalSeconds) || (totalSeconds ?? 0) <= 0) {
    return '—';
  }

  const safeSeconds = Math.max(0, Math.round(totalSeconds ?? 0));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  return [hours, minutes, seconds].map((value) => value.toString().padStart(2, '0')).join(':');
}

function formatSegmentDuration(totalSeconds: number | null | undefined) {
  if (!Number.isFinite(totalSeconds) || (totalSeconds ?? 0) <= 0) {
    return '—';
  }

  return formatDurationHms(totalSeconds ?? 0);
}

function formatPaceFromSeconds(value: number | null | undefined) {
  if (!Number.isFinite(value) || (value ?? 0) <= 0) {
    return '—';
  }

  const rounded = Math.round(value ?? 0);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}/km`;
}

function formatHeartRate(value: number | null | undefined) {
  if (!Number.isFinite(value) || (value ?? 0) <= 0) {
    return '—';
  }

  return `${Math.round(value ?? 0)} bpm`;
}

function calculatePaceSeconds(distanceKm: number | null | undefined, timeSeconds: number | null | undefined) {
  if (!Number.isFinite(distanceKm) || !Number.isFinite(timeSeconds) || (distanceKm ?? 0) <= 0 || (timeSeconds ?? 0) <= 0) {
    return null;
  }

  return (timeSeconds ?? 0) / (distanceKm ?? 0);
}

function parsePaceSeconds(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    return null;
  }

  const minutes = Number.parseInt(match[1], 10);
  const seconds = Number.parseInt(match[2], 10);
  return minutes * 60 + seconds;
}

function parseDistanceKm(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  const kmMatch = normalized.match(/^(\d+(?:\.\d+)?)\s*km$/);
  if (kmMatch) {
    return Number.parseFloat(kmMatch[1]);
  }

  const meterMatch = normalized.match(/^(\d+(?:\.\d+)?)\s*m$/);
  if (meterMatch) {
    return Number.parseFloat(meterMatch[1]) / 1000;
  }

  return null;
}

function parseDurationSeconds(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const normalized = value.trim();
  const hhmmssMatch = normalized.match(/^(\d{2}):(\d{2}):(\d{2})$/);
  if (hhmmssMatch) {
    const [, hours, minutes, seconds] = hhmmssMatch;
    return Number.parseInt(hours, 10) * 3600 + Number.parseInt(minutes, 10) * 60 + Number.parseInt(seconds, 10);
  }

  const mmssMatch = normalized.match(/^(\d{1,2}):(\d{2})$/);
  if (mmssMatch) {
    const [, minutes, seconds] = mmssMatch;
    return Number.parseInt(minutes, 10) * 60 + Number.parseInt(seconds, 10);
  }

  return null;
}

function normalizeStepType(value: string | null | undefined) {
  switch ((value ?? '').trim().toLowerCase()) {
    case 'warmup':
      return 'Warmup';
    case 'cooldown':
      return 'Cooldown';
    case 'recovery':
      return 'Recovery';
    case 'rest':
      return 'Rest';
    case 'extra km':
    case 'extrakm':
      return 'Extra KM';
    case 'active':
    case 'main':
    case 'run':
      return 'Run';
    default:
      return '';
  }
}

function resolveStepType(point: WorkoutComparisonStepPointDto) {
  const fromValue = point.values.map((value) => normalizeStepType(value.intensity)).find(Boolean);
  if (fromValue) {
    return fromValue;
  }

  const fromLabel = normalizeStepType(point.label);
  if (fromLabel) {
    return fromLabel;
  }

  return 'Run';
}

function buildHeaderDate(item: WorkoutComparisonItemDto) {
  return formatAppDateShortYear(item.activityDate || item.date);
}

function getComparisonSortValue(
  item: WorkoutComparisonItemDto & { originalIndex?: number },
  totalRow: CompareRow | null,
  key: ComparisonSortKey,
): SortValue {
  if (key === 'order') {
    return item.originalIndex ?? 0;
  }

  if (key === 'workout') {
    return item.workoutName || 'Workout';
  }

  if (key === 'date') {
    return parseDateSortValue(item.activityDate || item.date);
  }

  const cell = totalRow?.cells[item.activityId] ?? null;
  if (key === 'distance') {
    return cell?.distanceKm ?? null;
  }

  if (key === 'time') {
    return cell?.timeSeconds ?? null;
  }

  if (key === 'pace') {
    return cell?.paceSeconds ?? null;
  }

  return cell?.avgHr ?? null;
}

function compareComparisonSortValues(left: SortValue, right: SortValue, key: ComparisonSortKey, direction: SortDirection) {
  if (key === 'order') {
    return compareSortValues(left, right, 'asc');
  }

  return compareSortValues(left, right, direction);
}

function buildWeightedHrMap(lapSeries: WorkoutComparisonLapPointDto[]) {
  const totals = new Map<string, { weightedHr: number; timeSeconds: number }>();

  lapSeries.forEach((point) => {
    point.values.forEach((value) => {
      if (value.avgHr <= 0 || value.timeSeconds <= 0) {
        return;
      }

      const current = totals.get(value.activityId) ?? { weightedHr: 0, timeSeconds: 0 };
      current.weightedHr += value.avgHr * value.timeSeconds;
      current.timeSeconds += value.timeSeconds;
      totals.set(value.activityId, current);
    });
  });

  const weighted = new Map<string, number>();
  totals.forEach((value, activityId) => {
    if (value.timeSeconds > 0) {
      weighted.set(activityId, Math.round(value.weightedHr / value.timeSeconds));
    }
  });

  return weighted;
}

function buildTotalRow(items: WorkoutComparisonItemDto[], weightedHrMap: Map<string, number>) {
  const cells: Record<string, CompareCell | null> = {};

  items.forEach((item) => {
    const avgHr = item.avgHr > 0 ? item.avgHr : (weightedHrMap.get(item.activityId) ?? null);
    cells[item.activityId] = {
      distanceKm: item.totalDistanceKm > 0 ? item.totalDistanceKm : null,
      timeSeconds: item.totalTimeSeconds > 0 ? item.totalTimeSeconds : null,
      paceSeconds: calculatePaceSeconds(item.totalDistanceKm, item.totalTimeSeconds) ?? parsePaceSeconds(item.avgPace),
      avgHr,
    };
  });

  return {
    key: 'total',
    label: 'Total',
    cells,
  } satisfies CompareRow;
}

function buildCellFromSplitValue(value: WorkoutComparisonSplitValueDto | undefined) {
  if (!value) {
    return null;
  }

  return {
    distanceKm: value.actualDistanceKm > 0 ? value.actualDistanceKm : null,
    timeSeconds: value.actualTimeSeconds > 0 ? value.actualTimeSeconds : null,
    paceSeconds: value.paceSeconds > 0 ? value.paceSeconds : calculatePaceSeconds(value.actualDistanceKm, value.actualTimeSeconds),
    avgHr: value.avgHr > 0 ? value.avgHr : null,
  } satisfies CompareCell;
}

function buildCellFromLapValue(value: WorkoutComparisonLapValueDto | undefined) {
  if (!value) {
    return null;
  }

  return {
    distanceKm: value.distanceKm > 0 ? value.distanceKm : null,
    timeSeconds: value.timeSeconds > 0 ? value.timeSeconds : null,
    paceSeconds: calculatePaceSeconds(value.distanceKm, value.timeSeconds),
    avgHr: value.avgHr > 0 ? value.avgHr : null,
  } satisfies CompareCell;
}

function buildCellFromStepValue(value: WorkoutComparisonStepValueDto | undefined) {
  if (!value || !value.hasActualData) {
    return null;
  }

  const durationType = (value.durationType || value.primaryComparisonType || '').trim().toLowerCase();
  const distanceKm = durationType === 'distance' ? parseDistanceKm(value.actualPrimaryDisplay) : null;
  const timeSeconds = durationType === 'time' ? parseDurationSeconds(value.actualPrimaryDisplay) : null;
  const paceSeconds = parsePaceSeconds(value.actualPaceDisplay);

  return {
    distanceKm,
    timeSeconds,
    paceSeconds,
    avgHr: null,
  } satisfies CompareCell;
}

function buildStepRows(
  items: WorkoutComparisonItemDto[],
  stepSeries: WorkoutComparisonStepPointDto[],
  splitSeries: WorkoutComparisonResponseDto['splitSeries'],
) {
  const runCounters = new Map<string, number>();

  return stepSeries.map((point, index) => {
    const stepType = resolveStepType(point);
    const count = (runCounters.get(stepType) ?? 0) + 1;
    runCounters.set(stepType, count);

    const label = stepType === 'Run' ? `Lap ${count}` : stepType;
    const splitPoint = splitSeries[index];
    const cells: Record<string, CompareCell | null> = {};

    items.forEach((item) => {
      const splitValue = splitPoint?.values.find((value) => value.activityId === item.activityId);
      const stepValue = point.values.find((value) => value.activityId === item.activityId);
      cells[item.activityId] = buildCellFromSplitValue(splitValue) ?? buildCellFromStepValue(stepValue);
    });

    return {
      key: `step-${index}`,
      label,
      cells,
    } satisfies CompareRow;
  });
}

function buildLapRows(items: WorkoutComparisonItemDto[], lapSeries: WorkoutComparisonLapPointDto[]) {
  return lapSeries.map((point) => {
    const cells: Record<string, CompareCell | null> = {};

    items.forEach((item) => {
      const lapValue = point.values.find((value) => value.activityId === item.activityId);
      cells[item.activityId] = buildCellFromLapValue(lapValue);
    });

    return {
      key: `lap-${point.lapIndex}`,
      label: `Lap ${point.lapIndex + 1}`,
      cells,
    } satisfies CompareRow;
  });
}

function formatComparisonMetricValue(metric: ComparisonMetricKey, cell: CompareCell | null, isSummary: boolean) {
  if (!cell) {
    return '—';
  }

  switch (metric) {
    case 'distance':
      return cell.distanceKm ? formatDistanceKm(cell.distanceKm) : '—';
    case 'time':
      return isSummary ? formatFullDuration(cell.timeSeconds) : formatSegmentDuration(cell.timeSeconds);
    case 'pace':
      return formatPaceFromSeconds(cell.paceSeconds);
    case 'hr':
      return formatHeartRate(cell.avgHr);
    default:
      return '—';
  }
}

function getComparisonColumnTemplate(count: number) {
  return `4.5rem repeat(${count}, minmax(6.25rem, 1fr))`;
}

function getComparisonMinWidth(count: number) {
  if (count <= 2) {
    return undefined;
  }

  return `${232 + count * 108}px`;
}

function ComparisonMatrix({
  items,
  rows,
  sectionTitle,
  isSummary = false,
}: {
  items: WorkoutComparisonItemDto[];
  rows: CompareRow[];
  sectionTitle: string;
  isSummary?: boolean;
}) {
  const columnTemplate = getComparisonColumnTemplate(items.length);
  const minWidth = getComparisonMinWidth(items.length);

  return (
    <section>
      <h3 className="text-sm font-semibold text-zinc-200">{sectionTitle}</h3>
      <div className="mt-3 overflow-x-auto pb-1">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950/40" style={{ minWidth }}>
          {rows.map((row, rowIndex) => (
            <Fragment key={row.key}>
              <div className="px-3 py-3 sm:px-4">
                <div className="mb-3">
                  <h4 className="text-sm font-semibold text-white">{row.label}</h4>
                </div>

                <div
                  className="grid items-start gap-x-2 gap-y-2 sm:gap-x-3"
                  style={{ gridTemplateColumns: columnTemplate }}
                >
                  <div className="text-[11px] font-medium text-zinc-500">Metric</div>
                  {items.map((item) => (
                    <div key={`${row.key}-${item.activityId}-header`} className="min-w-0">
                      <div className="line-clamp-2 text-xs font-semibold leading-4 text-zinc-100">
                        {item.workoutName || 'Workout'}
                      </div>
                      <div className="mt-1 text-[11px] text-zinc-500" dir="ltr">
                        {buildHeaderDate(item)}
                      </div>
                    </div>
                  ))}

                  {COMPARISON_METRICS.map((metric) => (
                    <Fragment key={`${row.key}-${metric.key}`}>
                      <div className="text-[11px] font-medium text-zinc-500">{metric.label}</div>
                      {items.map((item) => (
                        <div
                          key={`${row.key}-${item.activityId}-${metric.key}`}
                          className="min-w-0 rounded-xl border border-zinc-800/70 bg-zinc-900/70 px-2.5 py-2 text-xs text-zinc-100 sm:px-3"
                        >
                          <div className="truncate" dir="ltr">
                            {formatComparisonMetricValue(metric.key, row.cells[item.activityId] ?? null, isSummary)}
                          </div>
                        </div>
                      ))}
                    </Fragment>
                  ))}
                </div>
              </div>
              {rowIndex === rows.length - 1 ? null : <div className="h-px bg-zinc-800/60" />}
            </Fragment>
          ))}
        </div>
      </div>
    </section>
  );
}

export function WorkoutComparison() {
  const { athleteEmail } = useSession();
  const location = useLocation();
  const initialSelectedIds = (location.state as { selectedWorkoutIds?: string[] } | null)?.selectedWorkoutIds ?? [];
  const [selectionMode, setSelectionMode] = useState<SelectionMode>(initialSelectedIds.length > 0 ? 'workouts' : 'periods');
  const [selectedWorkoutIds, setSelectedWorkoutIds] = useState<string[]>([]);
  const [availableWorkouts, setAvailableWorkouts] = useState<WorkoutSummaryListItemDto[]>([]);
  const [comparison, setComparison] = useState<WorkoutComparisonResponseDto | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [libraryError, setLibraryError] = useState('');
  const [comparisonError, setComparisonError] = useState('');

  useEffect(() => {
    setSelectedWorkoutIds([]);
    setAvailableWorkouts([]);
    setComparison(null);
    setLibraryError('');
    setComparisonError('');
  }, [athleteEmail]);

  useEffect(() => {
    const ids = (location.state as { selectedWorkoutIds?: string[] } | null)?.selectedWorkoutIds ?? [];
    if (ids.length > 0) {
      setSelectedWorkoutIds(ids);
      setSelectionMode('workouts');
    }
  }, [location.state]);

  useEffect(() => {
    if (!athleteEmail) {
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLibraryLoading(true);
        setLibraryError('');
        const response = await fetchWorkouts({ athleteEmail });
        if (!cancelled) {
          setAvailableWorkouts(response.items);
        }
      } catch (error) {
        if (!cancelled) {
          setLibraryError(toApiError(error).message);
        }
      } finally {
        if (!cancelled) {
          setLibraryLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [athleteEmail]);

  useEffect(() => {
    if (!athleteEmail || selectedWorkoutIds.length < 2) {
      setComparison(null);
      setComparisonError('');
      setComparisonLoading(false);
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setComparisonLoading(true);
        setComparisonError('');
        const response = await compareWorkouts(athleteEmail, selectedWorkoutIds);
        if (!cancelled) {
          setComparison(response);
        }
      } catch (error) {
        if (!cancelled) {
          setComparison(null);
          setComparisonError(toApiError(error).message);
        }
      } finally {
        if (!cancelled) {
          setComparisonLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [athleteEmail, selectedWorkoutIds]);

  const selectorWorkouts = useMemo(() => availableWorkouts.map(toSelectorWorkout), [availableWorkouts]);

  const selectedWorkouts = useMemo(() => {
    return selectedWorkoutIds
      .map((id) => selectorWorkouts.find((workout) => workout.id === id))
      .filter(Boolean) as Workout[];
  }, [selectedWorkoutIds, selectorWorkouts]);

  const comparedItems = useMemo(() => {
    return (comparison?.items ?? []).map((item, index) => ({
      ...item,
      activityId: item.activityId || selectedWorkoutIds[index] || `comparison-${index}`,
      originalIndex: index,
    }));
  }, [comparison?.items, selectedWorkoutIds]);

  const comparisonRows = useMemo(() => {
    if (!comparison || comparedItems.length === 0) {
      return [] as CompareRow[];
    }

    const weightedHrMap = buildWeightedHrMap(comparison.lapSeries);
    const rows: CompareRow[] = [buildTotalRow(comparedItems, weightedHrMap)];

    if (comparison.stepSeries.length > 0) {
      rows.push(...buildStepRows(comparedItems, comparison.stepSeries, comparison.splitSeries));
      return rows;
    }

    rows.push(...buildLapRows(comparedItems, comparison.lapSeries));
    return rows;
  }, [comparedItems, comparison]);

  const totalRow = comparisonRows.find((row) => row.key === 'total') ?? null;
  const segmentRows = comparisonRows.filter((row) => row.key !== 'total');
  const {
    sortedRows: sortedComparedItems,
    sortState: comparisonSortState,
    setSortKey: setComparisonSortKey,
    toggleDirection: toggleComparisonSortDirection,
  } = useSortableRows({
    rows: comparedItems,
    initialSort: { key: 'order', direction: 'asc' },
    getValue: (item, key) => getComparisonSortValue(item, totalRow, key),
    compareValues: compareComparisonSortValues,
  });

  const handleSelectWorkout = (id: string) => {
    if (selectedWorkoutIds.length < 8 && !selectedWorkoutIds.includes(id)) {
      setSelectedWorkoutIds((current) => [...current, id]);
    }
  };

  const handleRemoveWorkout = (id: string) => {
    setSelectedWorkoutIds((current) => current.filter((workoutId) => workoutId !== id));
  };

  const handleReorderWorkouts = (newIds: string[]) => {
    setSelectedWorkoutIds(newIds);
  };

  return (
    <div className="app-screen bg-zinc-950 text-white">
      <div className="app-content px-4 pt-safe pt-8 pb-4">
        <div className="mb-2 flex items-center gap-3">
          <ArrowLeftRight className="h-6 w-6 text-blue-400" />
          <h1 className="text-2xl font-bold">
            {selectionMode === 'periods' ? 'Weekly Comparison' : 'Workout Comparison'}
          </h1>
        </div>
        <p className="text-sm text-zinc-400">
          {selectionMode === 'periods'
            ? 'Compare your weekly distance, time, and run count over time.'
            : 'Analyze performance across individual workouts'}
        </p>
      </div>

      <div className="app-content mb-6 px-4">
        <Tabs value={selectionMode} onValueChange={(value) => setSelectionMode(value as SelectionMode)} className="w-full">
          <TabsList className="mb-4 grid h-11 w-full grid-cols-2 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-1">
            <TabsTrigger value="periods" className="h-full rounded-xl text-sm transition-all duration-200 data-[state=active]:bg-purple-500 data-[state=active]:text-white">
              By Period
            </TabsTrigger>
            <TabsTrigger value="workouts" className="h-full rounded-xl text-sm transition-all duration-200 data-[state=active]:bg-blue-500 data-[state=active]:text-white">
              By Workout
            </TabsTrigger>
          </TabsList>

          <TabsContent value="periods">
            <WeeklyComparisonPanel embedded />
          </TabsContent>

          <TabsContent value="workouts">
            <WorkoutSelector
              workouts={selectorWorkouts}
              selectedIds={selectedWorkoutIds}
              onSelect={handleSelectWorkout}
              onRemove={handleRemoveWorkout}
              onReorder={handleReorderWorkouts}
              maxSelections={8}
              colors={WORKOUT_COLORS.map((color) => color.border)}
            />

            {libraryLoading && (
              <div className="mt-4">
                <LoadingState cardClassName="border-zinc-800 bg-zinc-900/50 p-4" />
              </div>
            )}
            {libraryError && (
              <Card className="mt-3 border-zinc-800 bg-zinc-900/50 p-4">
                <p className="text-sm text-zinc-300">{libraryError}</p>
              </Card>
            )}
            {!libraryLoading && !libraryError && selectorWorkouts.length === 0 && (
              <InfoTip message="No local running workouts are available yet for comparison." />
            )}
            {!libraryLoading && !libraryError && selectedWorkouts.length === 0 && selectorWorkouts.length > 0 && (
              <div className="mt-4">
                <InfoTip message="Select up to 8 workouts to compare their performance side-by-side." />
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {selectionMode === 'workouts' && selectedWorkoutIds.length >= 2 && (
        <div className="px-4 pb-6">
          {comparisonLoading && !comparison && (
            <LoadingState cardClassName="border-zinc-800 bg-zinc-900/50 p-8" />
          )}

          {comparisonError && !comparisonLoading && (
            <Card className="border-zinc-800 bg-zinc-900/50 p-6">
              <h3 className="mb-2 font-semibold">Could not load workout comparison</h3>
              <p className="text-sm text-zinc-400">{comparisonError}</p>
            </Card>
          )}

          {comparison && (
            <Card className="border-zinc-800 bg-zinc-900/50 p-4 sm:p-5">
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-semibold">Workout Comparison</h2>
                </div>

                {comparisonRows.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 px-4 py-5 text-sm text-zinc-400">
                    No comparison data is available for this selection yet.
                  </div>
                ) : (
                  <>
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-3">
                      <MobileSortControl
                        id="workout-comparison-sort-key"
                        options={COMPARISON_SORT_OPTIONS}
                        sortState={comparisonSortState}
                        onSortKeyChange={setComparisonSortKey}
                        onToggleDirection={toggleComparisonSortDirection}
                        className=""
                      />
                    </div>
                    {totalRow && (
                      <ComparisonMatrix
                        items={sortedComparedItems}
                        rows={[{ ...totalRow, label: 'Summary' }]}
                        sectionTitle="Summary"
                        isSummary
                      />
                    )}

                    {segmentRows.length > 0 && (
                      <ComparisonMatrix
                        items={sortedComparedItems}
                        rows={segmentRows}
                        sectionTitle="Segments"
                      />
                    )}
                  </>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

    </div>
  );
}
