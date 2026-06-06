import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Activity, Heart, Timer, TrendingUp, CalendarDays } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { BottomNav } from '../components/BottomNav';
import { Card } from '../components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { WorkoutSelector } from '../components/WorkoutSelector';
import { ComparisonMetricCard } from '../components/ComparisonMetricCard';
import { InfoTip } from '../components/InfoTip';
import { ViewToggle } from '../components/ViewToggle';
import { InsightCard } from '../components/InsightCard';
import { ChartPaginationControls } from '../components/ChartPaginationControls';
import { ChartLegendList } from '../components/ChartLegendList';
import { DEFAULT_AXIS_LABEL_STYLE, DEFAULT_CHART_MARGIN } from '../components/chartDefaults';
import { LineChart, Line, XAxis, YAxis, ResponsiveContainer, Tooltip, BarChart, Bar } from 'recharts';
import type {
  WorkoutComparisonResponseDto,
  WorkoutComparisonStepValueDto,
  WorkoutSummaryListItemDto,
} from '../api/contracts';
import { compareWorkouts, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
import { formatDurationHms } from '../utils/formatters';
import type { Workout } from '../data/workouts';

type SelectionMode = 'workouts' | 'periods';
type ChartView = 'chart' | 'table';
type ProgressionSource = 'stepSeries' | 'lapSeries' | 'splitSeries' | 'none';

const WORKOUT_COLORS = [
  { border: 'border-blue-500', text: 'text-blue-400', bg: 'bg-blue-500/10', stroke: '#3b82f6' },
  { border: 'border-purple-500', text: 'text-purple-400', bg: 'bg-purple-500/10', stroke: '#8b5cf6' },
  { border: 'border-orange-500', text: 'text-orange-400', bg: 'bg-orange-500/10', stroke: '#f97316' },
  { border: 'border-emerald-500', text: 'text-emerald-400', bg: 'bg-emerald-500/10', stroke: '#10b981' },
  { border: 'border-red-500', text: 'text-red-400', bg: 'bg-red-500/10', stroke: '#ef4444' },
  { border: 'border-yellow-500', text: 'text-yellow-400', bg: 'bg-yellow-500/10', stroke: '#eab308' },
  { border: 'border-pink-500', text: 'text-pink-400', bg: 'bg-pink-500/10', stroke: '#ec4899' },
  { border: 'border-cyan-500', text: 'text-cyan-400', bg: 'bg-cyan-500/10', stroke: '#06b6d4' },
];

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
    avgPace: minutes + (seconds / 60),
    avgHeartRate: workout.avgHr,
    calories: 0,
    elevation: 0,
    segments: [],
    splits: [],
    splitType: 'distance',
    detailedSplits: [],
  };
}

function formatPaceFromSeconds(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '-';
  }

  const rounded = Math.round(value);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function parsePaceDisplay(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    return null;
  }

  const minutes = Number.parseInt(match[1], 10);
  const seconds = Number.parseInt(match[2], 10);
  return (minutes * 60) + seconds;
}

function formatModeReason(reason: string) {
  switch (reason) {
    case 'missingPlannedTarget':
      return 'Missing planned target';
    case 'missingActualData':
      return 'Missing actual data';
    case 'unreliableMapping':
      return 'Mapping unavailable';
    case 'unsupportedTargetType':
      return 'Unsupported target';
    default:
      return 'Unavailable';
  }
}

function formatPaceSource(source: string) {
  switch (source) {
    case 'targetValue':
      return 'Target';
    case 'secondaryTargetValue':
      return 'Secondary';
    case 'notes':
      return 'Notes';
    default:
      return '';
  }
}

function getModeCopy(mode: string, source: ProgressionSource) {
  switch (mode) {
    case 'planned_vs_actual':
      return {
        title: 'Structured step comparison is available for these workouts.',
        body: 'Compare planned step targets against the recorded execution, one logical step at a time.',
        progression: 'Compare planned step targets against actual execution, one logical step at a time.',
      };
    case 'actual_only':
      return {
        title: 'These workouts do not include planned steps.',
        body: 'The comparison below uses recorded laps only, so you can safely compare what was actually performed.',
        progression: 'Compare recorded lap pace across the selected workouts.',
      };
    case 'mixed':
      return {
        title: 'Only some of the selected workouts include planned steps.',
        body: 'To keep the comparison fair, the charts below use recorded laps instead of mixing structured and unstructured step data.',
        progression: 'Compare recorded lap pace across the selected workouts.',
      };
    case 'legacy_fallback':
      return {
        title: 'Structured step mapping is unavailable for part of this data.',
        body: 'The comparison below uses recorded laps so the results stay honest even when older workouts cannot be mapped reliably.',
        progression: 'Compare recorded lap pace across the selected workouts.',
      };
    default:
      return {
        title: source === 'stepSeries'
          ? 'Structured step comparison is available for these workouts.'
          : 'Using recorded laps for comparison.',
        body: source === 'stepSeries'
          ? 'Compare planned step targets against the recorded execution, one logical step at a time.'
          : 'Compare recorded lap pace across the selected workouts.',
        progression: source === 'stepSeries'
          ? 'Compare planned step targets against actual execution, one logical step at a time.'
          : 'Compare recorded lap pace across the selected workouts.',
      };
  }
}

function renderStepDelta(value: WorkoutComparisonStepValueDto) {
  if (value.primaryDeltaIsReliable && value.primaryDeltaDisplay) {
    return value.primaryDeltaDisplay;
  }

  return formatModeReason(value.primaryDeltaUnavailableReason);
}

function renderPaceDelta(value: WorkoutComparisonStepValueDto) {
  if (value.paceDeltaIsReliable && value.paceDeltaDisplay) {
    return value.paceDeltaDisplay;
  }

  return value.paceDeltaUnavailableReason ? formatModeReason(value.paceDeltaUnavailableReason) : '';
}

function getSeriesValueByWorkout<T extends { activityId: string }>(
  values: T[],
  activityId: string,
  index: number,
) {
  if (activityId) {
    const directMatch = values.find((entry) => entry.activityId === activityId);
    if (directMatch) {
      return directMatch;
    }
  }

  return values[index] ?? null;
}

export function WorkoutComparison() {
  const { athleteEmail } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('workouts');
  const [selectedWorkoutIds, setSelectedWorkoutIds] = useState<string[]>([]);
  const [availableWorkouts, setAvailableWorkouts] = useState<WorkoutSummaryListItemDto[]>([]);
  const [comparison, setComparison] = useState<WorkoutComparisonResponseDto | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [libraryError, setLibraryError] = useState('');
  const [comparisonError, setComparisonError] = useState('');
  const [paceProgressionView, setPaceProgressionView] = useState<ChartView>('chart');
  const [lapView, setLapView] = useState<ChartView>('chart');
  const [progressionPage, setProgressionPage] = useState(0);
  const [progressionPageSize, setProgressionPageSize] = useState(10);
  const [lapPage, setLapPage] = useState(0);
  const [lapPageSize, setLapPageSize] = useState(10);

  useEffect(() => {
    const ids = (location.state as { selectedWorkoutIds?: string[] } | null)?.selectedWorkoutIds ?? [];
    if (ids.length > 0) {
      setSelectedWorkoutIds(ids);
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

    load();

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

    load();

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
    }));
  }, [comparison?.items, selectedWorkoutIds]);
  const comparisonLegendItems = useMemo(() => {
    return comparedItems.map((item, index) => ({
      id: item.activityId,
      label: item.workoutName,
      color: WORKOUT_COLORS[index % WORKOUT_COLORS.length].stroke,
    }));
  }, [comparedItems]);
  const progressionSource = useMemo<ProgressionSource>(() => {
    if ((comparison?.comparisonMode === 'planned_vs_actual') && (comparison?.stepSeries.length ?? 0) > 0) {
      return 'stepSeries';
    }

    if ((comparison?.lapSeries.length ?? 0) > 0) {
      return 'lapSeries';
    }

    if ((comparison?.splitSeries.length ?? 0) > 0) {
      return 'splitSeries';
    }

    return 'none';
  }, [comparison?.comparisonMode, comparison?.lapSeries.length, comparison?.splitSeries.length, comparison?.stepSeries.length]);
  const modeCopy = useMemo(
    () => getModeCopy(comparison?.comparisonMode ?? '', progressionSource),
    [comparison?.comparisonMode, progressionSource],
  );
  const isLegacySplitFallback = progressionSource === 'splitSeries';

  const progressionChartData = useMemo(() => {
    if (progressionSource === 'stepSeries') {
      return (comparison?.stepSeries ?? []).map((point) => {
        const row: Record<string, string | number | boolean | null> = {
          id: `step-${point.stepPosition}`,
          itemIndex: point.stepPosition,
          itemLabel: point.label || `${point.stepPosition}`,
          itemKind: 'Planned step',
          comparisonType: point.primaryComparisonType,
        };

        comparedItems.forEach((item, index) => {
          const value = getSeriesValueByWorkout(point.values, item.activityId, index);
          row[`workout${index}_pace`] = parsePaceDisplay(value?.actualPaceDisplay) ?? null;
          row[`workout${index}_plannedPrimary`] = value?.plannedPrimaryDisplay ?? '';
          row[`workout${index}_actualPrimary`] = value?.actualPrimaryDisplay ?? '';
          row[`workout${index}_primaryDelta`] = value?.primaryDeltaIsReliable
            ? (value?.primaryDeltaDisplay ?? '')
            : formatModeReason(value?.primaryDeltaUnavailableReason ?? '');
          row[`workout${index}_plannedPace`] = value?.plannedPaceDisplay ?? '';
          row[`workout${index}_actualPaceLabel`] = value?.actualPaceDisplay ?? '';
          row[`workout${index}_paceDelta`] = renderPaceDelta(value ?? {
            activityId: item.activityId,
            label: item.workoutName,
            hasStep: false,
            hasActualData: false,
            hasReliableMapping: false,
            intensity: '',
            durationType: '',
            primaryComparisonType: '',
            plannedPrimaryDisplay: '',
            actualPrimaryDisplay: '',
            primaryDeltaDisplay: '',
            primaryDeltaIsReliable: false,
            primaryDeltaUnavailableReason: '',
            plannedPaceDisplay: '',
            actualPaceDisplay: '',
            paceDeltaDisplay: '',
            paceDeltaIsReliable: false,
            paceDeltaUnavailableReason: '',
            selectedPlannedPaceSource: '',
            lapCount: 0,
          });
          row[`workout${index}_lapCount`] = value?.lapCount ?? 0;
          row[`workout${index}_hasStep`] = value?.hasStep ?? false;
          row[`workout${index}_hasReliableMapping`] = value?.hasReliableMapping ?? false;
          row[`workout${index}_paceSource`] = formatPaceSource(value?.selectedPlannedPaceSource ?? '');
        });

        return row;
      });
    }

    if (progressionSource === 'splitSeries') {
      return (comparison?.splitSeries ?? []).map((point) => {
        const row: Record<string, string | number | null> = {
          id: `progression-${point.splitIndex}`,
          itemIndex: point.splitIndex + 1,
          itemLabel: point.label || `${point.splitIndex + 1}`,
          itemKind: point.durationType ? `Saved ${point.durationType.toLowerCase()} step` : 'Saved step',
        };

        comparedItems.forEach((item, index) => {
          const value = getSeriesValueByWorkout(point.values, item.activityId, index);
          row[`workout${index}_pace`] = value?.paceSeconds ?? null;
          row[`workout${index}_hr`] = value?.avgHr ?? null;
          row[`workout${index}_distance`] = value?.actualDistanceKm ?? null;
          row[`workout${index}_time`] = value?.actualTimeSeconds ?? null;
          row[`workout${index}_timeLabel`] = value?.actualTimeSeconds ? formatDurationHms(value.actualTimeSeconds) : '-';
          row[`workout${index}_paceLabel`] = value?.displayPace ?? '-';
        });

        return row;
      });
    }

    return (comparison?.lapSeries ?? []).map((point) => {
      const row: Record<string, string | number | null> = {
        id: `progression-lap-${point.lapIndex}`,
        itemIndex: point.lapIndex + 1,
        itemLabel: `${point.lapIndex + 1}`,
        itemKind: 'Recorded lap',
        };

        comparedItems.forEach((item, index) => {
          const value = getSeriesValueByWorkout(point.values, item.activityId, index);
          const paceSeconds = value && value.distanceKm > 0 ? value.timeSeconds / value.distanceKm : 0;
          row[`workout${index}_pace`] = paceSeconds || null;
          row[`workout${index}_hr`] = value?.avgHr ?? null;
        row[`workout${index}_distance`] = value?.distanceKm ?? null;
        row[`workout${index}_time`] = value?.timeSeconds ?? null;
        row[`workout${index}_timeLabel`] = value?.timeSeconds ? formatDurationHms(value.timeSeconds) : '-';
        row[`workout${index}_paceLabel`] = paceSeconds > 0 ? formatPaceFromSeconds(paceSeconds) : '-';
      });

        return row;
      });
  }, [comparedItems, comparison?.lapSeries, comparison?.splitSeries, comparison?.stepSeries, progressionSource]);

  const lapChartData = useMemo(() => {
    return (comparison?.lapSeries ?? []).map((point) => {
      const row: Record<string, string | number | null> = {
        id: `lap-${point.lapIndex}`,
        lapIndex: point.lapIndex + 1,
      };

      comparedItems.forEach((item, index) => {
        const value = point.values.find((entry) => entry.activityId === item.activityId);
        const paceSeconds = value && value.distanceKm > 0 ? value.timeSeconds / value.distanceKm : 0;
        row[`workout${index}_pace`] = paceSeconds || null;
        row[`workout${index}_hr`] = value?.avgHr ?? null;
        row[`workout${index}_distance`] = value?.distanceKm ?? null;
        row[`workout${index}_time`] = value?.timeSeconds ?? null;
        row[`workout${index}_timeLabel`] = value?.timeSeconds ? formatDurationHms(value.timeSeconds) : (value?.displayTime ?? '-');
      });

      return row;
    });
  }, [comparedItems, comparison?.lapSeries]);

  useEffect(() => {
    setProgressionPage(0);
  }, [progressionPageSize, progressionChartData.length, progressionSource]);

  useEffect(() => {
    setLapPage(0);
  }, [lapPageSize, lapChartData.length]);

  const pagedProgressionChartData = useMemo(() => {
    const start = progressionPage * progressionPageSize;
    return progressionChartData.slice(start, start + progressionPageSize);
  }, [progressionChartData, progressionPage, progressionPageSize]);

  const pagedLapChartData = useMemo(() => {
    const start = lapPage * lapPageSize;
    return lapChartData.slice(start, start + lapPageSize);
  }, [lapChartData, lapPage, lapPageSize]);

  const pagedProgressionRows = useMemo(() => {
    const start = progressionPage * progressionPageSize;
    return progressionChartData.slice(start, start + progressionPageSize);
  }, [progressionChartData, progressionPage, progressionPageSize]);

  const pagedLapRows = useMemo(() => {
    const start = lapPage * lapPageSize;
    return lapChartData.slice(start, start + lapPageSize);
  }, [lapChartData, lapPage, lapPageSize]);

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

  const comparisonMetrics = comparison?.metrics;

  return (
    <div className="app-screen bg-zinc-950 text-white">
      <div className="app-content px-4 pt-safe pt-8 pb-4">
        <div className="flex items-center gap-3 mb-2">
          <ArrowLeftRight className="w-6 h-6 text-blue-400" />
          <h1 className="text-2xl font-bold">Compare</h1>
        </div>
        <p className="text-zinc-400 text-sm">
          {selectionMode === 'workouts'
            ? 'Analyze performance across individual workouts'
            : 'Compare weekly periods with backend-driven summaries'}
        </p>
      </div>

      <div className="app-content px-4 mb-6">
        <Tabs value={selectionMode} onValueChange={(value) => setSelectionMode(value as SelectionMode)} className="w-full">
          <TabsList className="grid w-full grid-cols-2 bg-zinc-900 border-2 border-zinc-800 p-1 mb-4">
            <TabsTrigger value="workouts" className="data-[state=active]:bg-blue-500 data-[state=active]:text-white transition-all duration-200">
              By Workout
            </TabsTrigger>
            <TabsTrigger value="periods" className="data-[state=active]:bg-purple-500 data-[state=active]:text-white transition-all duration-200">
              By Period
            </TabsTrigger>
          </TabsList>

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

            {libraryLoading && <InfoTip message="Loading your local workout library..." />}
            {libraryError && (
              <Card className="mt-3 p-4 bg-zinc-900/50 border-zinc-800">
                <p className="text-sm text-zinc-300">{libraryError}</p>
              </Card>
            )}
            {!libraryLoading && !libraryError && selectorWorkouts.length === 0 && (
              <InfoTip message="No local running workouts are available yet for comparison." />
            )}
            {!libraryLoading && !libraryError && selectedWorkouts.length === 0 && selectorWorkouts.length > 0 && (
              <InfoTip message="Select up to 8 workouts to compare their performance side-by-side." />
            )}
          </TabsContent>

          <TabsContent value="periods">
            <Card className="p-5 bg-zinc-900/50 border-zinc-800">
              <div className="flex items-start gap-3 mb-3">
                <CalendarDays className="w-5 h-5 text-purple-400 mt-0.5" />
                <div>
                  <h3 className="font-semibold text-white mb-1">Weekly comparison moved to its dedicated screen</h3>
                  <p className="text-sm text-zinc-400">
                    Use the weekly analysis flow for backend-driven period totals, deltas, and historical trend.
                  </p>
                </div>
              </div>
              <button
                onClick={() => navigate('/weekly')}
                className="px-4 py-2 rounded-lg bg-purple-500 hover:bg-purple-600 text-white text-sm font-medium transition-colors"
              >
                Open Weekly Comparison
              </button>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {selectionMode === 'workouts' && selectedWorkoutIds.length < 2 && (
        <div className="px-4">
          <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
            <p className="text-zinc-400">Select at least 2 workouts to compare.</p>
          </Card>
        </div>
      )}

      {selectionMode === 'workouts' && selectedWorkoutIds.length >= 2 && (
        <div className="px-4 space-y-6">
          {comparisonLoading && !comparison && (
            <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
              <p className="text-zinc-400">Building comparison from local workout data...</p>
            </Card>
          )}

          {comparisonError && !comparisonLoading && (
            <Card className="p-6 bg-zinc-900/50 border-zinc-800">
              <h3 className="font-semibold mb-2">Could not load workout comparison</h3>
              <p className="text-sm text-zinc-400">{comparisonError}</p>
            </Card>
          )}

          {comparison && (
            <>
              {comparison.insights.length > 0 && <InsightCard insights={comparison.insights} />}

              <div>
                <div className="mb-3">
                  <h2 className="font-semibold text-lg">Overview</h2>
                  <p className="text-xs text-zinc-400">Core performance metrics</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <ComparisonMetricCard
                    icon={Activity}
                    label="Distance"
                    iconSemantic="distance"
                    workoutValues={(comparisonMetrics?.distance ?? []).map((metric, index) => ({
                      label: metric.label,
                      value: metric.displayValue,
                      color: WORKOUT_COLORS[index % WORKOUT_COLORS.length].text,
                    }))}
                  />
                  <ComparisonMetricCard
                    icon={TrendingUp}
                    label="Avg Pace"
                    iconSemantic="pace"
                    workoutValues={(comparisonMetrics?.avgPace ?? []).map((metric, index) => ({
                      label: metric.label,
                      value: metric.displayValue || '-',
                      color: WORKOUT_COLORS[index % WORKOUT_COLORS.length].text,
                    }))}
                  />
                  <ComparisonMetricCard
                    icon={Timer}
                    label="Duration"
                    iconSemantic="duration"
                    workoutValues={(comparisonMetrics?.duration ?? []).map((metric, index) => ({
                      label: metric.label,
                      value: metric.displayValue || formatDurationHms(metric.numericValue),
                      color: WORKOUT_COLORS[index % WORKOUT_COLORS.length].text,
                    }))}
                  />
                  <ComparisonMetricCard
                    icon={Heart}
                    label="Heart Rate"
                    iconSemantic="heartRate"
                    workoutValues={(comparisonMetrics?.avgHr ?? []).map((metric, index) => ({
                      label: metric.label,
                      value: metric.displayValue,
                      color: WORKOUT_COLORS[index % WORKOUT_COLORS.length].text,
                    }))}
                  />
                </div>
              </div>

              <div>
                <div className="mb-3">
                  <h2 className="font-semibold text-lg">Pace Progression</h2>
                  <p className="text-xs text-zinc-400">{modeCopy.progression}</p>
                </div>

                <Card className="p-4 bg-zinc-900/50 border-zinc-800 mb-3">
                  <h3 className="font-semibold text-white mb-1">{modeCopy.title}</h3>
                  <p className="text-sm text-zinc-400">{modeCopy.body}</p>
                  {isLegacySplitFallback && (
                    <p className="text-xs text-zinc-500 mt-2">
                      Saved step pace is shown only as a compatibility fallback when newer grouped step mapping is unavailable.
                    </p>
                  )}
                </Card>

                <Card className="p-4 bg-zinc-900/50 border-zinc-800 mb-3">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="font-semibold mb-1">Pace progression</h3>
                      <p className="text-xs text-zinc-400">{modeCopy.progression}</p>
                    </div>
                    <ViewToggle view={paceProgressionView} onViewChange={setPaceProgressionView} />
                  </div>

                  {progressionChartData.length > 0 && (
                    <ChartPaginationControls
                      page={progressionPage}
                      pageSize={progressionPageSize}
                      totalCount={progressionChartData.length}
                      onPageChange={setProgressionPage}
                      onPageSizeChange={setProgressionPageSize}
                      label={progressionSource === 'stepSeries' || progressionSource === 'splitSeries' ? 'steps' : 'laps'}
                    />
                  )}

                  {progressionChartData.length === 0 && (
                    <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-4 py-5 text-sm text-zinc-400">
                      No comparison points are available for this selection yet.
                    </div>
                  )}

                  <div className={`${paceProgressionView === 'chart' && progressionChartData.length > 0 ? 'block' : 'hidden'}`}>
                    <ResponsiveContainer width="100%" height={240}>
                      <LineChart data={pagedProgressionChartData} margin={DEFAULT_CHART_MARGIN}>
                        <XAxis
                          dataKey="itemIndex"
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          label={{ value: progressionSource === 'stepSeries' || progressionSource === 'splitSeries' ? 'Step' : 'Lap', position: 'insideBottom', offset: -2, style: DEFAULT_AXIS_LABEL_STYLE }}
                        />
                        <YAxis
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          tickFormatter={(value) => formatPaceFromSeconds(Number(value))}
                          label={{ value: 'Pace', angle: -90, position: 'insideLeft', style: DEFAULT_AXIS_LABEL_STYLE }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#18181b',
                            border: '1px solid #27272a',
                            borderRadius: '8px',
                            fontSize: '12px',
                            padding: '8px 12px',
                          }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) {
                              return null;
                            }

                            const point = payload[0]?.payload as (typeof pagedProgressionChartData)[number];
                            return (
                              <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200">
                                <div className="mb-2 font-semibold text-white">
                                  {progressionSource === 'stepSeries' || progressionSource === 'splitSeries' ? `Step ${point.itemIndex}` : `Lap ${point.itemIndex}`}
                                  {point.itemLabel ? <span className="ml-2 text-zinc-500">({point.itemLabel})</span> : null}
                                </div>
                                <div className="mb-2 text-zinc-400">{point.itemKind}</div>
                                {comparedItems.map((item, index) => {
                                  const paceValue = point[`workout${index}_pace`] as number | null;
                                  const hrValue = point[`workout${index}_hr`] as number | null;
                                  const distanceValue = point[`workout${index}_distance`] as number | null;
                                  const timeValue = point[`workout${index}_time`] as number | null;
                                  const hasStep = point[`workout${index}_hasStep`] as boolean | undefined;
                                  const plannedPrimary = point[`workout${index}_plannedPrimary`] as string | undefined;
                                  const actualPrimary = point[`workout${index}_actualPrimary`] as string | undefined;
                                  const primaryDelta = point[`workout${index}_primaryDelta`] as string | undefined;
                                  const plannedPace = point[`workout${index}_plannedPace`] as string | undefined;
                                  const actualPaceLabel = point[`workout${index}_actualPaceLabel`] as string | undefined;
                                  const paceDelta = point[`workout${index}_paceDelta`] as string | undefined;
                                  const lapCount = point[`workout${index}_lapCount`] as number | undefined;
                                  const hasReliableMapping = point[`workout${index}_hasReliableMapping`] as boolean | undefined;
                                  const paceSource = point[`workout${index}_paceSource`] as string | undefined;

                                  if (progressionSource === 'stepSeries' && !hasStep) {
                                    return (
                                      <div key={item.activityId} className="mb-2 last:mb-0">
                                        <div className={`font-medium ${WORKOUT_COLORS[index % WORKOUT_COLORS.length].text}`}>{item.workoutName}</div>
                                        <div className="text-zinc-500">No planned step at this position.</div>
                                      </div>
                                    );
                                  }

                                  if (!paceValue && progressionSource !== 'stepSeries') {
                                    return null;
                                  }

                                  return (
                                    <div key={item.activityId} className="mb-2 last:mb-0">
                                      <div className={`font-medium ${WORKOUT_COLORS[index % WORKOUT_COLORS.length].text}`}>{item.workoutName}</div>
                                      {progressionSource === 'stepSeries' ? (
                                        <>
                                          {plannedPrimary ? <div>Planned: {plannedPrimary}</div> : null}
                                          {actualPrimary ? <div>Actual: {actualPrimary}</div> : null}
                                          {primaryDelta ? <div>Difference: {primaryDelta}</div> : null}
                                          {(plannedPace || actualPaceLabel) ? (
                                            <div>
                                              Pace: {plannedPace && actualPaceLabel ? `${plannedPace} / ${actualPaceLabel}` : (actualPaceLabel || plannedPace)}
                                            </div>
                                          ) : null}
                                          {paceDelta ? <div>Pace difference: {paceDelta}</div> : null}
                                          {lapCount ? <div>Laps: {lapCount}</div> : null}
                                          {paceSource ? <div>Source: {paceSource}</div> : null}
                                          {!hasReliableMapping ? <div>Step mapping is not reliable for this workout.</div> : null}
                                        </>
                                      ) : (
                                        <>
                                          <div>Pace: {formatPaceFromSeconds(paceValue)}</div>
                                          {distanceValue ? <div>Distance: {distanceValue.toFixed(2)} km</div> : null}
                                          {timeValue ? <div>Time: {formatDurationHms(timeValue)}</div> : null}
                                          {hrValue ? <div>Avg HR: {hrValue} bpm</div> : null}
                                        </>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          }}
                        />
                        {comparedItems.map((item, index) => (
                          <Line
                            key={item.activityId}
                            type="monotone"
                            dataKey={`workout${index}_pace`}
                            name={item.workoutName}
                            stroke={WORKOUT_COLORS[index % WORKOUT_COLORS.length].stroke}
                            strokeWidth={2}
                            dot={{ r: 3 }}
                            connectNulls
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                    <ChartLegendList items={comparisonLegendItems} />
                  </div>

                  <div className={`${paceProgressionView === 'table' && progressionChartData.length > 0 ? 'block' : 'hidden'}`}>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-zinc-800">
                            <th className="text-left py-2 px-3 text-xs font-medium text-zinc-400">
                              {progressionSource === 'stepSeries' || progressionSource === 'splitSeries' ? 'Step' : 'Lap'}
                            </th>
                            {comparedItems.map((item, index) => (
                              <th key={item.activityId} className={`text-right py-2 px-3 text-xs font-medium ${WORKOUT_COLORS[index % WORKOUT_COLORS.length].text}`}>
                                {item.workoutName}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {pagedProgressionRows.map((point) => (
                            <tr key={point.id as string} className="border-b border-zinc-800/50 hover:bg-zinc-800/30">
                              <td className="py-2 px-3 text-zinc-300">
                                <div className="font-medium">{point.itemIndex as number}</div>
                                <div className="text-xs text-zinc-500">{point.itemLabel as string}</div>
                              </td>
                              {comparedItems.map((item, index) => {
                                const paceValue = point[`workout${index}_pace`] as number | null;
                                const hrValue = point[`workout${index}_hr`] as number | null;
                                const hasStep = point[`workout${index}_hasStep`] as boolean | undefined;
                                const plannedPrimary = point[`workout${index}_plannedPrimary`] as string | undefined;
                                const actualPrimary = point[`workout${index}_actualPrimary`] as string | undefined;
                                const primaryDelta = point[`workout${index}_primaryDelta`] as string | undefined;
                                const plannedPace = point[`workout${index}_plannedPace`] as string | undefined;
                                const actualPaceLabel = point[`workout${index}_actualPaceLabel`] as string | undefined;
                                const paceDelta = point[`workout${index}_paceDelta`] as string | undefined;
                                const lapCount = point[`workout${index}_lapCount`] as number | undefined;
                                const hasReliableMapping = point[`workout${index}_hasReliableMapping`] as boolean | undefined;
                                const paceSource = point[`workout${index}_paceSource`] as string | undefined;
                                return (
                                  <td key={item.activityId} className={`py-2 px-3 text-right ${WORKOUT_COLORS[index % WORKOUT_COLORS.length].text}`}>
                                    {progressionSource === 'stepSeries' ? (
                                      !hasStep ? (
                                        <div className="text-zinc-500">No step</div>
                                      ) : (
                                        <div className="space-y-1">
                                          {plannedPrimary ? <div><span className="text-zinc-500">Planned:</span> {plannedPrimary}</div> : null}
                                          {actualPrimary ? <div><span className="text-zinc-500">Actual:</span> {actualPrimary}</div> : null}
                                          {primaryDelta ? <div><span className="text-zinc-500">Difference:</span> {primaryDelta}</div> : null}
                                          {(plannedPace || actualPaceLabel) ? (
                                            <div>
                                              <span className="text-zinc-500">Pace:</span> {plannedPace && actualPaceLabel ? `${plannedPace} / ${actualPaceLabel}` : (actualPaceLabel || plannedPace)}
                                            </div>
                                          ) : null}
                                          {paceDelta ? <div><span className="text-zinc-500">Pace diff:</span> {paceDelta}</div> : null}
                                          <div className="text-xs text-zinc-500">
                                            {lapCount ? `${lapCount} laps` : 'No recorded laps'}
                                            {paceSource ? ` • Source: ${paceSource}` : ''}
                                            {!hasReliableMapping ? ' • Mapping unavailable' : ''}
                                          </div>
                                        </div>
                                      )
                                    ) : (
                                      <>
                                        <div>{paceValue ? formatPaceFromSeconds(paceValue) : '-'}</div>
                                        <div className="text-xs text-zinc-500">{hrValue ? `${hrValue} bpm` : ''}</div>
                                      </>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </Card>

                <Card className="p-4 bg-zinc-900/50 border-zinc-800">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="font-semibold mb-1">Lap Breakdown</h3>
                      <p className="text-xs text-zinc-400">Compare key lap metrics across the selected workouts.</p>
                    </div>
                    <ViewToggle view={lapView} onViewChange={setLapView} />
                  </div>

                  {lapChartData.length > 0 && (
                    <ChartPaginationControls
                      page={lapPage}
                      pageSize={lapPageSize}
                      totalCount={lapChartData.length}
                      onPageChange={setLapPage}
                      onPageSizeChange={setLapPageSize}
                      label="laps"
                    />
                  )}

                  {lapChartData.length === 0 && (
                    <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-4 py-5 text-sm text-zinc-400">
                      No recorded lap data is available for this comparison.
                    </div>
                  )}

                  <div className={`${lapView === 'chart' && lapChartData.length > 0 ? 'block' : 'hidden'}`}>
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={pagedLapChartData} margin={DEFAULT_CHART_MARGIN}>
                        <XAxis
                          dataKey="lapIndex"
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          label={{ value: 'Lap', position: 'insideBottom', offset: -2, style: DEFAULT_AXIS_LABEL_STYLE }}
                        />
                        <YAxis
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          tickFormatter={(value) => formatPaceFromSeconds(Number(value))}
                          label={{ value: 'Pace', angle: -90, position: 'insideLeft', style: DEFAULT_AXIS_LABEL_STYLE }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#18181b',
                            border: '1px solid #27272a',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) {
                              return null;
                            }

                            const point = payload[0]?.payload as (typeof pagedLapChartData)[number];
                            return (
                              <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200">
                                <div className="mb-2 font-semibold text-white">Lap {point.lapIndex}</div>
                                {comparedItems.map((item, index) => {
                                  const paceValue = point[`workout${index}_pace`] as number | null;
                                  const hrValue = point[`workout${index}_hr`] as number | null;
                                  const distanceValue = point[`workout${index}_distance`] as number | null;
                                  const timeLabel = point[`workout${index}_timeLabel`] as string | null;

                                  if (!paceValue) {
                                    return null;
                                  }

                                  return (
                                    <div key={item.activityId} className="mb-2 last:mb-0">
                                      <div className={`font-medium ${WORKOUT_COLORS[index % WORKOUT_COLORS.length].text}`}>{item.workoutName}</div>
                                      <div>Pace: {formatPaceFromSeconds(paceValue)}</div>
                                      {timeLabel ? <div>Time: {timeLabel}</div> : null}
                                      {distanceValue ? <div>Distance: {distanceValue.toFixed(2)} km</div> : null}
                                      {hrValue ? <div>Avg HR: {hrValue} bpm</div> : null}
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          }}
                        />
                        {comparedItems.map((item, index) => (
                          <Bar
                            key={item.activityId}
                            dataKey={`workout${index}_pace`}
                            name={item.workoutName}
                            fill={WORKOUT_COLORS[index % WORKOUT_COLORS.length].stroke}
                            radius={[4, 4, 0, 0]}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                    <ChartLegendList items={comparisonLegendItems} />
                  </div>

                  <div className={`${lapView === 'table' && lapChartData.length > 0 ? 'block' : 'hidden'}`}>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-zinc-800">
                            <th className="text-left py-2 px-3 text-xs font-medium text-zinc-400">Lap</th>
                            {comparedItems.map((item, index) => (
                              <th key={item.activityId} className={`text-right py-2 px-3 text-xs font-medium ${WORKOUT_COLORS[index % WORKOUT_COLORS.length].text}`}>
                                {item.workoutName}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {pagedLapRows.map((point) => (
                            <tr key={point.id as string} className="border-b border-zinc-800/50 hover:bg-zinc-800/30">
                              <td className="py-2 px-3 text-zinc-300">{point.lapIndex as number}</td>
                              {comparedItems.map((item, index) => {
                                const paceValue = point[`workout${index}_pace`] as number | null;
                                const hrValue = point[`workout${index}_hr`] as number | null;
                                const distanceValue = point[`workout${index}_distance`] as number | null;
                                const timeLabel = point[`workout${index}_timeLabel`] as string | null;

                                return (
                                  <td key={item.activityId} className={`py-2 px-3 text-right ${WORKOUT_COLORS[index % WORKOUT_COLORS.length].text}`}>
                                    <div>{paceValue ? formatPaceFromSeconds(paceValue) : '-'}</div>
                                    <div className="text-xs text-zinc-500">
                                      {distanceValue ? `${distanceValue.toFixed(2)} km` : ''}
                                      {timeLabel ? ` | ${timeLabel}` : ''}
                                      {hrValue ? ` | ${hrValue} bpm` : ''}
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </Card>
              </div>
            </>
          )}
        </div>
      )}

      <BottomNav />
    </div>
  );
}
