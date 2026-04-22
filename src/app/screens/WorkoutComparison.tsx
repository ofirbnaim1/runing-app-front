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
import type { WorkoutComparisonResponseDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { compareWorkouts, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
import { formatDurationHms } from '../utils/formatters';
import type { Workout } from '../data/workouts';

type SelectionMode = 'workouts' | 'periods';
type ChartView = 'chart' | 'table';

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

  const comparedItems = comparison?.items ?? [];
  const comparisonLegendItems = useMemo(() => {
    return comparedItems.map((item, index) => ({
      id: item.activityId,
      label: item.workoutName,
      color: WORKOUT_COLORS[index % WORKOUT_COLORS.length].stroke,
    }));
  }, [comparedItems]);
  const hasStructuredProgression = (comparison?.splitSeries.length ?? 0) > 0;

  const progressionChartData = useMemo(() => {
    if (hasStructuredProgression) {
      return (comparison?.splitSeries ?? []).map((point) => {
        const row: Record<string, string | number | null> = {
          id: `progression-${point.splitIndex}`,
          itemIndex: point.splitIndex + 1,
          itemLabel: point.label || `${point.splitIndex + 1}`,
          itemKind: point.durationType ? `Planned ${point.durationType.toLowerCase()} step` : 'Structured step',
        };

        comparedItems.forEach((item, index) => {
          const value = point.values.find((entry) => entry.activityId === item.activityId);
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
        const value = point.values.find((entry) => entry.activityId === item.activityId);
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
  }, [comparedItems, comparison?.lapSeries, comparison?.splitSeries, hasStructuredProgression]);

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
  }, [progressionPageSize, progressionChartData.length, hasStructuredProgression]);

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
    <div className="min-h-screen bg-zinc-950 text-white pb-24">
      <div className="px-4 pt-safe pt-8 pb-4">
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

      <div className="px-4 mb-6">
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
                  <p className="text-xs text-zinc-400">
                    {hasStructuredProgression
                      ? 'See how pace changes through each planned step across the selected workouts.'
                      : 'See how recorded lap pace changes across the selected workouts.'}
                  </p>
                </div>

                <Card className="p-4 bg-zinc-900/50 border-zinc-800 mb-3">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="font-semibold mb-1">Pace progression</h3>
                      <p className="text-xs text-zinc-400">
                        {hasStructuredProgression
                          ? 'Compare how each workout moved through the planned structure, one step at a time.'
                          : 'Compare actual lap pace across workouts when no structured plan was saved.'}
                      </p>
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
                      label={hasStructuredProgression ? 'steps' : 'laps'}
                    />
                  )}

                  <div className={`${paceProgressionView === 'chart' ? 'block' : 'hidden'}`}>
                    <ResponsiveContainer width="100%" height={240}>
                      <LineChart data={pagedProgressionChartData} margin={DEFAULT_CHART_MARGIN}>
                        <XAxis
                          dataKey="itemIndex"
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          label={{ value: hasStructuredProgression ? 'Step' : 'Lap', position: 'insideBottom', offset: -2, style: DEFAULT_AXIS_LABEL_STYLE }}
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
                                  {hasStructuredProgression ? `Step ${point.itemIndex}` : `Lap ${point.itemIndex}`}
                                  {point.itemLabel ? <span className="ml-2 text-zinc-500">({point.itemLabel})</span> : null}
                                </div>
                                <div className="mb-2 text-zinc-400">{point.itemKind}</div>
                                {comparedItems.map((item, index) => {
                                  const paceValue = point[`workout${index}_pace`] as number | null;
                                  const hrValue = point[`workout${index}_hr`] as number | null;
                                  const distanceValue = point[`workout${index}_distance`] as number | null;
                                  const timeValue = point[`workout${index}_time`] as number | null;

                                  if (!paceValue) {
                                    return null;
                                  }

                                  return (
                                    <div key={item.activityId} className="mb-2 last:mb-0">
                                      <div className={`font-medium ${WORKOUT_COLORS[index % WORKOUT_COLORS.length].text}`}>{item.workoutName}</div>
                                      <div>Pace: {formatPaceFromSeconds(paceValue)}</div>
                                      {distanceValue ? <div>Distance: {distanceValue.toFixed(2)} km</div> : null}
                                      {timeValue ? <div>Time: {formatDurationHms(timeValue)}</div> : null}
                                      {hrValue ? <div>Avg HR: {hrValue} bpm</div> : null}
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

                  <div className={`${paceProgressionView === 'table' ? 'block' : 'hidden'}`}>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-zinc-800">
                            <th className="text-left py-2 px-3 text-xs font-medium text-zinc-400">{hasStructuredProgression ? 'Step' : 'Lap'}</th>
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
                                return (
                                  <td key={item.activityId} className={`py-2 px-3 text-right ${WORKOUT_COLORS[index % WORKOUT_COLORS.length].text}`}>
                                    <div>{paceValue ? formatPaceFromSeconds(paceValue) : '-'}</div>
                                    <div className="text-xs text-zinc-500">{hrValue ? `${hrValue} bpm` : ''}</div>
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
                      <p className="text-xs text-zinc-400">Comparison of key metrics for each lap across the selected workouts.</p>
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

                  <div className={`${lapView === 'chart' ? 'block' : 'hidden'}`}>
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

                  <div className={`${lapView === 'table' ? 'block' : 'hidden'}`}>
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
