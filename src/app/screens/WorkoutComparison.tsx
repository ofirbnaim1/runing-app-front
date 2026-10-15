import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Info, Plus, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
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
import { WorkoutSelector } from '../components/WorkoutSelector';
import { CompareLineChart, type CompareSeries } from '../components/compare/CompareLineChart';
import { GlassCard, GlassErrorState, GlassLoadingState, GlassSkeleton, PageHeader, SegmentedControl, StatTile, ToneBadge } from '../components/glass';
import { cn } from '../components/ui/utils';
import type { Workout } from '../data/workouts';
import { useSession } from '../session-provider';
import { compareSearchFor, resolveCompareIds, sameIds, suggestComparison, withoutLegacySelection } from '../navigation/compareSelection.ts';
import { ProgressTabs } from '../navigation/ProgressTabs';
import { formatAppDateShortYear } from '../utils/formatters';
import { toPlainText } from '../utils/plainText';
import {
  formatWorkoutComparisonMetric,
  WORKOUT_COMPARISON_METRICS,
  type WorkoutComparisonMetricCell,
} from '../utils/workoutStepMetrics';
import { getRunOrigin, getRunOriginLabel, isRunningWorkoutSummary } from '../utils/runningActivities';
import {
  buildCompareMetricRows,
  buildCompareVerdict,
  buildLapSeries,
  buildSeriesLabels,
  describeComparisonStructure,
} from '../utils/workoutComparisonSummary';
import { getLang, t, tk, tn } from '../i18n/i18n.ts';
import { assignCompareColorSlots, getCompareColor, type CompareColorSlots } from '../utils/compareColors';

type CompareCell = WorkoutComparisonMetricCell;

type CompareRow = {
  key: string;
  label: string;
  cells: Record<string, CompareCell | null>;
};

type ChartMetric = 'pace' | 'hr';

const CHART_METRIC_OPTIONS = [
  { value: 'pace', label: tk('Pace') },
  { value: 'hr', label: tk('Heart rate') },
] as const;

function toSelectorWorkout(workout: WorkoutSummaryListItemDto): Workout {
  const paceParts = workout.avgPace.split(':');
  const minutes = Number.parseInt(paceParts[0] ?? '0', 10);
  const seconds = Number.parseInt(paceParts[1] ?? '0', 10);

  return {
    id: workout.activityId,
    title: workout.workoutName,
    date: workout.activityDate || workout.date,
    localDate: workout.localDate ?? null,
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
    origin: getRunOrigin(workout),
  };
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
      return tk('Warmup');
    case 'cooldown':
      return tk('Cooldown');
    case 'recovery':
      return tk('Recovery');
    case 'rest':
      return tk('Rest');
    case 'extra km':
    case 'extrakm':
      return tk('Extra KM');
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
    label: t('Total'),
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

  const distanceKm = value.actualDistanceKm > 0 ? value.actualDistanceKm : null;
  const timeSeconds = value.actualTimeSeconds > 0
    ? value.actualTimeSeconds
    : parseDurationSeconds(value.actualTime);
  const paceSeconds = parsePaceSeconds(value.actualPaceDisplay)
    ?? calculatePaceSeconds(distanceKm, timeSeconds);

  return {
    distanceKm,
    timeSeconds,
    paceSeconds,
    avgHr: value.actualAvgHr > 0 ? value.actualAvgHr : null,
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

    const label = stepType === 'Run' ? t('Step {number}', { number: count }) : t(stepType);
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
      label: t('Lap {number}', { number: point.lapIndex + 1 }),
      cells,
    } satisfies CompareRow;
  });
}

function getComparisonMinWidth(count: number) {
  return `${248 + count * 164}px`;
}

function ComparisonMatrix({
  items,
  rows,
  sectionTitle,
  isSummary = false,
  partKind = 'step',
}: {
  items: WorkoutComparisonItemDto[];
  rows: CompareRow[];
  sectionTitle: string;
  isSummary?: boolean;
  /** What the rows are: planned steps or device laps. */
  partKind?: 'step' | 'lap';
}) {
  const minWidth = getComparisonMinWidth(items.length);

  return (
    <section>
      <h3 className="g-label m-0">{sectionTitle}</h3>
      <div className="mt-3 overflow-hidden rounded-g-md border border-g-hair bg-white/[0.02]">
        <div
          className="w-full overflow-x-auto overscroll-x-contain pb-1 [touch-action:pan-x]"
          role="region"
          aria-label={t('{section} workout comparison table', { section: sectionTitle })}
          tabIndex={0}
        >
          <table className="w-full text-start text-xs sm:text-sm" style={{ minWidth }}>
            <thead className="bg-white/[0.04] text-g-muted shadow-[0_1px_0_rgba(255,255,255,0.08)]">
              <tr>
                <th className="w-28 px-3 py-2.5 font-medium sm:w-32 sm:px-4 sm:py-3">
                  {isSummary ? t('Overall') : partKind === 'step' ? t('Step') : t('Lap')}
                </th>
                <th className="w-24 px-3 py-2.5 font-medium sm:w-28 sm:px-4 sm:py-3">{t('Metric')}</th>
                {items.map((item) => (
                  <th
                    key={`${sectionTitle}-${item.activityId}-header`}
                    className="min-w-36 px-3 py-2.5 font-medium sm:min-w-40 sm:px-4 sm:py-3"
                  >
                    <div className="line-clamp-2 text-xs font-semibold leading-4 text-g-text sm:text-sm">
                      {item.workoutName || t('Workout')}
                    </div>
                    <div className="mt-1 text-xs font-normal text-g-muted" dir="ltr">
                      {buildHeaderDate(item)}
                    </div>
                    <div className="mt-1 text-xs font-normal text-g-muted">{getRunOriginLabel(getRunOrigin(item))}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <Fragment key={row.key}>
                  {WORKOUT_COMPARISON_METRICS.map((metric, metricIndex) => (
                    <tr
                      key={`${row.key}-${metric.key}`}
                      className={`border-t border-g-hair-soft ${
                        metricIndex === 0 ? 'bg-black/20' : 'bg-transparent'
                      }`}
                    >
                      {metricIndex === 0 ? (
                        <th
                          rowSpan={WORKOUT_COMPARISON_METRICS.length}
                          scope="rowgroup"
                          className="align-top px-3 py-3 text-start font-semibold text-g-text sm:px-4"
                        >
                          {row.label}
                        </th>
                      ) : null}
                      <th
                        scope="row"
                        className="px-3 py-2 text-start font-medium text-g-text-2 sm:px-4 sm:py-2.5"
                      >
                        <div>{t(metric.label)}</div>
                        <div className="mt-0.5 text-xs font-normal text-g-muted">{t(metric.unit)}</div>
                      </th>
                      {items.map((item) => (
                        <td
                          key={`${row.key}-${item.activityId}-${metric.key}`}
                          className="whitespace-nowrap px-3 py-2 text-g-text sm:px-4 sm:py-2.5"
                          dir="ltr"
                        >
                          {formatWorkoutComparisonMetric(metric.key, row.cells[item.activityId] ?? null, isSummary)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {rowIndex === rows.length - 1 ? null : (
                    <tr aria-hidden="true">
                      <td colSpan={items.length + 2} className="h-2 bg-black/30 p-0" />
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export function WorkoutComparison() {
  const { athleteEmail } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [chartMetric, setChartMetric] = useState<ChartMetric>('pace');
  // The selection lives in ?ids=a,b,c; the legacy { selectedWorkoutIds } state is a fallback.
  const [selectedWorkoutIds, setSelectedWorkoutIds] = useState<string[]>(() => resolveCompareIds(location.search, location.state));
  const [availableWorkouts, setAvailableWorkouts] = useState<WorkoutSummaryListItemDto[]>([]);
  const [comparison, setComparison] = useState<WorkoutComparisonResponseDto | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(() => Boolean(athleteEmail));
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [libraryError, setLibraryError] = useState('');
  const [comparisonError, setComparisonError] = useState('');
  // Bumped by "Try again" to refetch the run list / the comparison.
  const [libraryReload, setLibraryReload] = useState(0);
  const [comparisonReload, setComparisonReload] = useState(0);

  // Another athlete (coach switching who they view) starts from an empty comparison.
  const athleteRef = useRef(athleteEmail);
  useEffect(() => {
    const previous = athleteRef.current;
    athleteRef.current = athleteEmail;
    // The first email to arrive is not a switch: keep the selection from the URL.
    if (previous === athleteEmail || !previous) {
      return;
    }
    setSelectedWorkoutIds([]);
    setAvailableWorkouts([]);
    setComparison(null);
    setLibraryError('');
    setComparisonError('');
  }, [athleteEmail]);

  // A new URL or handoff (nav link, Back, a link with ?ids=) replaces the selection.
  useEffect(() => {
    const ids = resolveCompareIds(location.search, location.state);
    setSelectedWorkoutIds((current) => (sameIds(current, ids) ? current : ids));
  }, [location.search, location.state]);

  // Write the selection back to the URL without adding history entries.
  useEffect(() => {
    const nextSearch = compareSearchFor(selectedWorkoutIds, location.search);
    if (nextSearch !== location.search) {
      navigate({ pathname: location.pathname, search: nextSearch, hash: location.hash }, { replace: true, state: withoutLegacySelection(location.state) });
    }
    // Only a selection change writes; URL changes are read by the effect above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkoutIds]);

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
          setAvailableWorkouts(response.items.filter(isRunningWorkoutSummary));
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
  }, [athleteEmail, libraryReload]);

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
  }, [athleteEmail, selectedWorkoutIds, comparisonReload]);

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

  // One colour per run, keyed by activityId, for the chips, picker, chart and metric table. A run keeps
  // its colour when other runs are added, removed or reordered.
  const colorSlotsRef = useRef<CompareColorSlots>({});
  const colorSlots = useMemo(() => {
    const next = assignCompareColorSlots(
      [...selectedWorkoutIds, ...comparedItems.map((item) => item.activityId)],
      colorSlotsRef.current,
    );
    colorSlotsRef.current = next;
    return next;
  }, [comparedItems, selectedWorkoutIds]);

  const comparisonRows = useMemo(() => {
    if (!comparison || comparedItems.length === 0) {
      return [] as CompareRow[];
    }

    const lapSeries = comparison.lapSeries ?? [];
    const stepSeries = comparison.stepSeries ?? [];
    const splitSeries = comparison.splitSeries ?? [];
    const weightedHrMap = buildWeightedHrMap(lapSeries);
    const rows: CompareRow[] = [buildTotalRow(comparedItems, weightedHrMap)];

    if (stepSeries.length > 0) {
      rows.push(...buildStepRows(comparedItems, stepSeries, splitSeries));
      return rows;
    }

    rows.push(...buildLapRows(comparedItems, lapSeries));
    return rows;
  }, [comparedItems, comparison]);

  const totalRow = comparisonRows.find((row) => row.key === 'total') ?? null;
  const partRows = comparisonRows.filter((row) => row.key !== 'total');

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

  const seriesLabels = useMemo(() => buildSeriesLabels(comparedItems), [comparedItems]);
  const series: CompareSeries[] = comparedItems.map((item, index) => ({
    activityId: item.activityId,
    label: seriesLabels[index] || item.workoutName || t('Run'),
    ...getCompareColor(colorSlots, item.activityId),
  }));
  const metricRows = useMemo(() => buildCompareMetricRows(comparedItems), [comparedItems]);
  const verdict = useMemo(() => buildCompareVerdict(comparedItems), [comparedItems]);
  const lapSeries = useMemo(() => (comparison ? buildLapSeries(comparison) : []), [comparison]);
  const chartUnit = (comparison?.splitSeries ?? []).length > 0 ? 'step' : 'lap';
  // Runs with different structures are compared on totals only: no per-step or per-lap chart or table.
  const structure = useMemo(
    () => (comparison ? describeComparisonStructure(comparison) : { comparable: true, message: null }),
    [comparison],
  );
  const showPicker = pickerOpen || selectedWorkoutIds.length < 2;
  // Opening Compare empty suggests a pair instead of a bare picker.
  const suggestion = useMemo(
    () => (selectedWorkoutIds.length === 0 ? suggestComparison(availableWorkouts) : null),
    [availableWorkouts, selectedWorkoutIds.length],
  );
  const suggestedRuns = suggestion
    ? suggestion.ids.map((id) => selectorWorkouts.find((workout) => workout.id === id)).filter(Boolean) as Workout[]
    : [];
  // Insights arrive with inline HTML from the server; they are shown as plain text only.
  const insights = useMemo(
    () => (comparison?.insights ?? []).map((insight) => toPlainText(insight.text)).filter(Boolean),
    [comparison?.insights],
  );

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pt-safe pt-6 pb-8 lg:gap-5 lg:p-0" data-screen="workout-comparison">
      <PageHeader
        title={t('Workout Comparison')}
        subtitle={selectedWorkoutIds.length > 0
          ? tn(selectedWorkoutIds.length, '{count} workout selected', '{count} workouts selected')
          : t('Pick two or more runs to compare them side by side')}
      />

      <ProgressTabs active="runs" />

      {suggestion && suggestedRuns.length === 2 ? (
        <GlassCard as="section" aria-labelledby="compare-suggestion-title" className="flex min-w-0 flex-col gap-3" data-testid="compare-suggestion">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="compare-suggestion-title" className="g-h3 m-0">
              {suggestion.sameSession ? t('See how a repeated workout went') : t('Start with your last two runs')}
            </h2>
            <p className="g-small g-muted m-0">
              {suggestedRuns.map((workout) => `${workout.title} · ${formatAppDateShortYear(workout.date)}`).join('  vs  ')}
            </p>
          </div>
          <button type="button" className="g-btn g-btn-accent self-start" onClick={() => setSelectedWorkoutIds(suggestion.ids)}>
            {t('Compare these two')}
          </button>
        </GlassCard>
      ) : null}

      <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label={t('Selected workouts')}>
        {selectedWorkouts.map((workout) => {
          const style = getCompareColor(colorSlots, workout.id);
          return (
            <span key={workout.id} className="g-glass inline-flex h-11 min-w-0 max-w-full items-center gap-2 rounded-full ps-3.5 pe-0 text-[13px] font-semibold text-g-text">
              <span aria-hidden="true" className={cn('h-2.5 w-2.5 shrink-0 rounded-full', style.dashed && 'ring-1 ring-white/60')} style={{ background: style.color }} />
              <span className="min-w-0 truncate">{workout.title} · {formatAppDateShortYear(workout.date)}</span>
              <button
                type="button"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-g-muted hover:bg-white/10 hover:text-g-text"
                onClick={() => handleRemoveWorkout(workout.id)}
                aria-label={t('Remove {title} from the comparison', { title: workout.title })}
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </span>
          );
        })}
        {selectedWorkoutIds.length >= 2 ? (
          <button
            type="button"
            className="g-icon-btn"
            onClick={() => setPickerOpen((open) => !open)}
            aria-expanded={pickerOpen}
            aria-label={pickerOpen ? t('Close the workout picker') : t('Add or reorder workouts')}
          >
            <Plus aria-hidden="true" className={cn('transition-transform', pickerOpen && 'rotate-45')} />
          </button>
        ) : null}
      </div>

      {showPicker ? (
        <GlassCard as="section" aria-label={t('Choose workouts')} className="flex min-w-0 flex-col gap-3">
          <WorkoutSelector
            workouts={selectorWorkouts}
            selectedIds={selectedWorkoutIds}
            onSelect={handleSelectWorkout}
            onRemove={handleRemoveWorkout}
            onReorder={handleReorderWorkouts}
            maxSelections={8}
            colorFor={(id) => getCompareColor(colorSlots, id)}
          />
          {libraryLoading ? <GlassLoadingState variant="inline" label={t('Loading your runs...')} /> : null}
          {libraryError && !libraryLoading ? (
            <GlassErrorState variant="inline" title={t('Could not load your runs')} description={libraryError} onRetry={() => setLibraryReload((key) => key + 1)} />
          ) : null}
          {!libraryLoading && !libraryError && selectorWorkouts.length === 0 ? (
            <p className="g-small g-muted m-0">{t('No running workouts are available yet for comparison.')}</p>
          ) : null}
          {!libraryLoading && !libraryError && selectedWorkouts.length < 2 && selectorWorkouts.length > 0 ? (
            <p className="g-small g-muted m-0">{t('Select up to 8 workouts to compare their performance side-by-side.')}</p>
          ) : null}
        </GlassCard>
      ) : null}

      {selectedWorkoutIds.length >= 2 ? (
        <>
          {comparisonLoading && !comparison ? (
            <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" aria-busy="true" data-testid="compare-skeleton">
              <span className="sr-only" role="status">{t('Comparing workouts...')}</span>
              <div className="g-glass g-card flex flex-col gap-3"><GlassSkeleton height={14} width="40%" /><GlassSkeleton height={220} /></div>
              <div className="g-glass g-card flex flex-col gap-3"><GlassSkeleton height={14} width="50%" /><GlassSkeleton height={28} /><GlassSkeleton height={92} /></div>
            </div>
          ) : null}

          {comparisonError && !comparisonLoading ? (
            <GlassErrorState title={t('Could not load workout comparison')} description={comparisonError} onRetry={() => setComparisonReload((key) => key + 1)} />
          ) : null}

          {comparison ? (
            <>
              {!structure.comparable && structure.message ? (
                <p className="g-tile m-0 flex items-start gap-2.5 px-4 py-3 text-sm text-g-text-2" role="note" data-testid="comparison-structure-note">
                  <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-g-accent" />
                  <span>{structure.message}</span>
                </p>
              ) : null}

              <div className={cn('grid min-w-0 grid-cols-1 gap-4', structure.comparable && 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]')}>
                {structure.comparable ? (
                  <GlassCard as="section" aria-labelledby="compare-chart-title" className="flex min-w-0 flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="g-label m-0" id="compare-chart-title">
                        {chartMetric === 'pace'
                          ? (chartUnit === 'step' ? t('Pace per step') : t('Pace per lap'))
                          : (chartUnit === 'step' ? t('Heart rate per step') : t('Heart rate per lap'))}
                      </h2>
                      <SegmentedControl ariaLabel={t('Chart metric')} options={CHART_METRIC_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))} value={chartMetric} onChange={setChartMetric} />
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5" aria-hidden="true">
                      {series.map((entry) => (
                        <span key={entry.activityId} className="inline-flex min-w-0 items-center gap-2 text-[12.5px] text-g-text-2">
                          <span
                            className="h-0.5 w-4 shrink-0"
                            style={{ background: entry.dashed ? `repeating-linear-gradient(90deg, ${entry.color} 0 4px, transparent 4px 7px)` : entry.color }}
                          />
                          <span className="truncate">{entry.label}</span>
                        </span>
                      ))}
                    </div>
                    <CompareLineChart points={lapSeries} series={series} metric={chartMetric} />
                  </GlassCard>
                ) : null}

                <GlassCard as="section" aria-labelledby="compare-verdict-title" className="flex min-w-0 flex-col gap-4">
                  <h2 className="g-label m-0" id="compare-verdict-title">{t('Quick verdict')}</h2>
                  {verdict ? (
                    <>
                      <p className="g-h2 m-0">{verdict.headline}</p>
                      <div className="mt-auto grid grid-cols-2 gap-3">
                        <StatTile
                          label={t('Pace')}
                          value={`${getLang() === 'he' ? '\u200E' : ''}${verdict.paceDeltaSeconds < 0 ? '−' : '+'}${Math.abs(verdict.paceDeltaSeconds)} ${t('s')}`}
                          sub={t('per km, fastest vs slowest')}
                        />
                        {verdict.hrDelta !== null ? (
                          <StatTile
                            label={t('Avg HR')}
                            value={`${getLang() === 'he' ? '\u200E' : ''}${verdict.hrDelta < 0 ? '−' : verdict.hrDelta > 0 ? '+' : ''}${Math.abs(verdict.hrDelta)}`}
                            unit={` ${t('bpm')}`}
                            sub={t('same two runs')}
                          />
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <p className="g-small g-muted m-0">{t('These runs share the same average pace, or there is not enough pace data to compare.')}</p>
                  )}
                  {insights.length > 0 ? (
                    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                      {insights.map((insight, index) => (
                        <li key={index} className="g-small g-sub">{insight}</li>
                      ))}
                    </ul>
                  ) : null}
                </GlassCard>
              </div>

              <GlassCard as="section" aria-labelledby="compare-metrics-title" className="flex min-w-0 flex-col gap-3">
                <h2 className="g-label m-0" id="compare-metrics-title">{t('Metrics')}</h2>
                <div className="g-table-scroll hidden lg:block">
                  <table className="g-table">
                    <thead>
                      <tr>
                        <th scope="col">{t('Metric')}</th>
                        {series.map((entry) => (
                          <th scope="col" key={entry.activityId}>
                            <span className="inline-flex items-center gap-2">
                              <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: entry.color }} />
                              {entry.label}
                            </span>
                          </th>
                        ))}
                        <th scope="col">{t('Best')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metricRows.map((row) => (
                        <tr key={row.key}>
                          <td className="text-g-text">{row.label}</td>
                          {row.cells.map((cell) => (
                            <td key={cell.activityId} className={cn('g-num whitespace-nowrap', row.best?.activityId === cell.activityId ? 'g-tone-good font-semibold' : 'text-g-text')}>
                              {cell.display}
                            </td>
                          ))}
                          <td>{row.best ? <ToneBadge tone="good">{row.best.label}</ToneBadge> : <span className="g-muted">—</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-col gap-3 lg:hidden">
                  {metricRows.map((row) => (
                    <div key={row.key} className="g-tile flex min-w-0 flex-col gap-2.5 p-3.5">
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <h3 className="g-h3 m-0">{row.label}</h3>
                        {row.best ? <ToneBadge tone="good">{t('Best {label}', { label: row.best.label })}</ToneBadge> : null}
                      </div>
                      <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3">
                        {row.cells.map((cell, index) => (
                          <div key={cell.activityId} className="flex min-w-0 flex-col gap-1 rounded-g-sm border border-g-hair bg-white/[0.02] px-2.5 py-2">
                            <span className="flex min-w-0 items-center gap-1.5 text-xs text-g-muted">
                              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: series[index]?.color }} />
                              <span className="truncate">{series[index]?.label}</span>
                            </span>
                            <span className="g-num truncate text-[15px] text-g-text">{cell.display}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </GlassCard>

              <GlassCard as="section" aria-label={structure.comparable ? (chartUnit === 'step' ? t('Summary and steps') : t('Summary and laps')) : t('Summary')} className="flex min-w-0 flex-col gap-6">
                {comparisonRows.length === 0 ? (
                  <p className="g-small g-muted m-0">{t('No comparison data is available for this selection yet.')}</p>
                ) : (
                  <>
                    {totalRow && (
                      <ComparisonMatrix
                        items={comparedItems}
                        rows={[{ ...totalRow, label: t('Summary') }]}
                        sectionTitle={t('Summary')}
                        isSummary
                      />
                    )}

                    {structure.comparable && partRows.length > 0 && (
                      <ComparisonMatrix
                        items={comparedItems}
                        rows={partRows}
                        sectionTitle={chartUnit === 'step' ? t('Steps') : t('Laps')}
                        partKind={chartUnit}
                      />
                    )}
                  </>
                )}
              </GlassCard>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
