import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import { ArrowLeft, Activity, Heart, Clock, TrendingUp, RefreshCw, CalendarDays, ChevronDown } from 'lucide-react';
import { Card } from '../components/ui/card';
import { MetricCard } from '../components/MetricCard';
import { ViewToggle } from '../components/ViewToggle';
import { ChartPaginationControls } from '../components/ChartPaginationControls';
import { ChartLegendList } from '../components/ChartLegendList';
import { DEFAULT_AXIS_LABEL_STYLE, DEFAULT_CHART_MARGIN } from '../components/chartDefaults';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip } from 'recharts';
import type { WorkoutDetailsDto, WorkoutLapDto, WorkoutStepGroupDto } from '../api/contracts';
import { fetchWorkoutDetails } from '../api/runcompare';
import { toApiError } from '../api/client';
import { getAthleteEmail } from '../session';
import { formatDurationHms } from '../utils/formatters';
import { getIconSemanticClass } from '../design/iconSemantics';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../components/ui/collapsible';

type ChartView = 'chart' | 'table';

type GroupChartRow = {
  index: number;
  metricType: 'distance' | 'time' | 'heartRate';
  plannedLabel: string;
  actualLabel: string;
  deltaLabel: string;
  plannedValue: number;
  actualValue: number;
  actualHr: number;
  lapCount: number;
};

type UnassignedLapRow = {
  lapIndex: number;
  distanceKm: number;
  timeLabel: string;
  paceLabel: string;
  avgHr: number;
  trigger: string;
};

function formatPaceFromSeconds(paceSeconds: number) {
  if (!Number.isFinite(paceSeconds) || paceSeconds <= 0) {
    return '-';
  }

  const rounded = Math.round(paceSeconds);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function formatComparisonType(metricType: string) {
  switch (metricType.toLowerCase()) {
    case 'time':
      return 'Time';
    case 'heartrate':
      return 'HR';
    case 'distance':
      return 'Distance';
    default:
      return 'Step';
  }
}

function buildGroupedChartRows(groups: WorkoutStepGroupDto[]): GroupChartRow[] {
  return groups
    .filter((group) => group.primaryDeltaIsReliable)
    .map((group) => ({
    index: group.stepIndex + 1,
    metricType: group.primaryComparisonType === 'time'
      ? 'time'
      : group.primaryComparisonType === 'heartRate'
      ? 'heartRate'
      : 'distance',
    plannedLabel: group.plannedPrimaryDisplay || formatGroupPlannedTarget(group),
    actualLabel: group.actualPrimaryDisplay || '-',
    deltaLabel: group.primaryDeltaDisplay || 'Unavailable',
    plannedValue: group.plannedPrimaryValue,
    actualValue: group.actualPrimaryValue,
    actualHr: group.actualSummary.avgHr,
    lapCount: group.actualSummary.lapCount,
  }));
}

function buildLapsChartData(laps: WorkoutLapDto[]) {
  return laps.map((lap) => ({
    id: `lap-${lap.lapIndex}`,
    lapIndex: lap.lapIndex + 1,
    paceSeconds: lap.distanceKm > 0 ? lap.timeSeconds / lap.distanceKm : 0,
    avgHr: lap.avgHr,
    distanceKm: lap.distanceKm,
    timeLabel: lap.timeSeconds > 0 ? formatDurationHms(lap.timeSeconds) : lap.time,
    timeSeconds: lap.timeSeconds,
  }));
}

function formatGroupPlannedTarget(group: WorkoutStepGroupDto) {
  if (group.primaryComparisonType === 'heartRate' && group.plannedPrimaryDisplay) {
    return group.plannedPrimaryDisplay;
  }

  if (group.durationType.toLowerCase() === 'time') {
    return group.plannedTimeSeconds > 0 ? formatDurationHms(group.plannedTimeSeconds) : '-';
  }

  return group.plannedDistanceKm > 0 ? `${group.plannedDistanceKm.toFixed(2)} km` : '-';
}

function buildUnassignedLapRows(laps: WorkoutLapDto[]): UnassignedLapRow[] {
  return laps.map((lap) => ({
    lapIndex: lap.lapIndex + 1,
    distanceKm: lap.distanceKm,
    timeLabel: lap.timeSeconds > 0 ? formatDurationHms(lap.timeSeconds) : lap.time || '-',
    paceLabel: lap.avgPace || (lap.distanceKm > 0 ? formatPaceFromSeconds(lap.timeSeconds / lap.distanceKm) : '-'),
    avgHr: lap.avgHr,
    trigger: lap.lapTrigger || '-',
  }));
}

function getPlannedVsActualMessage(workout: WorkoutDetailsDto) {
  const model = workout.plannedVsActual;

  switch (model.mode) {
    case 'planned_vs_actual':
      return model.hasReliableMapping
        ? 'Planned workout steps matched to the recorded laps from this run.'
        : 'Planned steps were found, but some recorded laps could not be matched confidently. Planned and actual data are shown separately where needed.';
    case 'legacy_fallback':
      return 'This workout includes planned steps, but the saved lap data does not contain reliable step linkage. Planned and actual data are shown separately.';
    case 'planned_only':
      return 'Planned workout structure is available, but no recorded laps were saved for this session.';
    default:
      return 'Recorded lap data from the completed workout. No structured plan was saved for this session.';
  }
}

function formatDistanceValue(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '-';
  }

  return `${value.toFixed(value >= 10 ? 1 : 2)} km`;
}

function formatMetricValue(metricType: 'distance' | 'time', value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '-';
  }

  return metricType === 'time' ? formatDurationHms(Math.round(value)) : formatDistanceValue(value);
}

function formatHeartRateValue(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '-';
  }

  return `${Math.round(value)}`;
}

function getStepSummaryActualValue(group: WorkoutStepGroupDto) {
  if (!group.hasActualData || !group.actualPrimaryDisplay) {
    return '-';
  }

  return group.actualPrimaryDisplay;
}

function getStepSummaryPace(group: WorkoutStepGroupDto) {
  const plannedPace = group.plannedPaceDisplay || '';
  const actualPace = group.actualPaceDisplay || group.actualSummary.avgPace || '';

  if (plannedPace && actualPace) {
    return `${plannedPace} / ${actualPace}`;
  }

  return actualPace || plannedPace || '';
}

function getStepDifferenceSummary(group: WorkoutStepGroupDto) {
  if (!group.primaryDeltaIsReliable) {
    return {
      label: 'Unavailable',
      className: 'text-zinc-300',
    };
  }

  if (group.primaryDeltaDisplay === 'On target') {
    return {
      label: 'On target',
      className: 'text-emerald-400',
    };
  }

  const rawDisplay = group.primaryDeltaDisplay?.trim() || '';
  const signedDisplay = group.primaryDelta > 0
    ? (rawDisplay.startsWith('+') ? rawDisplay : `+${rawDisplay.replace(/^\+/, '')}`)
    : (rawDisplay.startsWith('-') ? rawDisplay : `-${rawDisplay.replace(/^-/, '')}`);

  if (group.primaryComparisonType === 'time' || group.primaryComparisonType === 'heartRate') {
    return {
      label: signedDisplay,
      className: group.primaryDelta > 0 ? 'text-rose-400' : 'text-emerald-400',
    };
  }

  return {
    label: signedDisplay,
    className: group.primaryDelta > 0 ? 'text-emerald-400' : 'text-rose-400',
  };
}

function formatChartMetricValue(metricType: GroupChartRow['metricType'], value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '-';
  }

  if (metricType === 'time') {
    return formatDurationHms(Math.round(value));
  }

  if (metricType === 'heartRate') {
    return formatHeartRateValue(value);
  }

  return formatDistanceValue(value);
}

function getPaceSourceLabel(source: string) {
  switch (source) {
    case 'targetValue':
      return 'Target';
    case 'notes':
      return 'Notes';
    default:
      return '';
  }
}

const NO_PLANNED_STEPS_MESSAGE = 'This workout does not contain planned steps. Use the Laps card below to review the actual execution.';

export function WorkoutDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const athleteEmail = getAthleteEmail();
  const [workout, setWorkout] = useState<WorkoutDetailsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stepsView, setStepsView] = useState<ChartView>('chart');
  const [lapsView, setLapsView] = useState<ChartView>('chart');
  const [stepsPage, setStepsPage] = useState(0);
  const [stepsPageSize, setStepsPageSize] = useState(10);
  const [lapsPage, setLapsPage] = useState(0);
  const [lapsPageSize, setLapsPageSize] = useState(10);

  useEffect(() => {
    if (!athleteEmail || !id) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const next = await fetchWorkoutDetails(athleteEmail, id);
        if (!cancelled) {
          setWorkout(next);
        }
      } catch (err) {
        if (!cancelled) {
          setError(toApiError(err).message);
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
  }, [athleteEmail, id]);

  useEffect(() => {
    if (!import.meta.env.DEV || !workout?.plannedVsActual?.groups) {
      return;
    }

    workout.plannedVsActual.groups.forEach((group) => {
      console.log('plannedVsActual group', group);
    });
  }, [workout]);

  const comparisonMode = workout?.plannedVsActual.mode ?? 'actual_only';
  const isLegacyFallback = comparisonMode === 'legacy_fallback';
  const isPlannedOnly = comparisonMode === 'planned_only';
  const hasGroupedComparison = comparisonMode === 'planned_vs_actual';

  const groupedRows = useMemo(() => {
    return workout ? buildGroupedChartRows(workout.plannedVsActual.groups) : [];
  }, [workout]);

  const stepsChartData = groupedRows;

  const lapsChartData = useMemo(() => {
    return workout ? buildLapsChartData(workout.laps) : [];
  }, [workout]);

  const unassignedLapRows = useMemo(() => {
    return workout ? buildUnassignedLapRows(workout.plannedVsActual.unassignedActualLaps) : [];
  }, [workout]);

  const distanceStepChartData = useMemo(() => {
    return stepsChartData.filter((row) => row.metricType === 'distance');
  }, [stepsChartData]);

  const timeStepChartData = useMemo(() => {
    return stepsChartData.filter((row) => row.metricType === 'time');
  }, [stepsChartData]);

  const heartRateStepChartData = useMemo(() => {
    return stepsChartData.filter((row) => row.metricType === 'heartRate');
  }, [stepsChartData]);

  const structureLegendItems = useMemo(() => {
    if (!hasGroupedComparison) {
      return [];
    }

    return [
      { id: 'planned-target', label: 'Planned target', color: '#3b82f6' },
      { id: 'actual-result', label: 'Actual result', color: '#10b981' },
    ];
  }, [hasGroupedComparison]);

  useEffect(() => {
    setStepsPage(0);
  }, [stepsPageSize, workout?.plannedVsActual.groups.length]);

  useEffect(() => {
    setLapsPage(0);
  }, [lapsPageSize, lapsChartData.length]);

  const pagedStructureRows = useMemo(() => {
    const start = stepsPage * stepsPageSize;
    return workout?.plannedVsActual.groups.slice(start, start + stepsPageSize) ?? [];
  }, [workout, stepsPage, stepsPageSize]);

  const pagedGroupedChartRows = useMemo(() => {
    const start = stepsPage * stepsPageSize;
    return groupedRows.slice(start, start + stepsPageSize);
  }, [groupedRows, stepsPage, stepsPageSize]);

  const pagedDistanceStepChartData = useMemo(() => {
    const visible = new Set(pagedGroupedChartRows.map((row) => row.index));
    return distanceStepChartData.filter((row) => visible.has(row.index));
  }, [distanceStepChartData, pagedGroupedChartRows]);

  const pagedTimeStepChartData = useMemo(() => {
    const visible = new Set(pagedGroupedChartRows.map((row) => row.index));
    return timeStepChartData.filter((row) => visible.has(row.index));
  }, [pagedGroupedChartRows, timeStepChartData]);

  const pagedHeartRateStepChartData = useMemo(() => {
    const visible = new Set(pagedGroupedChartRows.map((row) => row.index));
    return heartRateStepChartData.filter((row) => visible.has(row.index));
  }, [heartRateStepChartData, pagedGroupedChartRows]);

  const pagedLapsChartData = useMemo(() => {
    const start = lapsPage * lapsPageSize;
    return lapsChartData.slice(start, start + lapsPageSize);
  }, [lapsChartData, lapsPage, lapsPageSize]);

  const pagedWorkoutLaps = useMemo(() => {
    if (!workout) {
      return [];
    }

    const start = lapsPage * lapsPageSize;
    return workout.laps.slice(start, start + lapsPageSize);
  }, [workout, lapsPage, lapsPageSize]);

  const stepsRenderableCount =
    hasGroupedComparison || isPlannedOnly || isLegacyFallback
      ? (workout?.plannedVsActual.groups.length ?? 0)
      : 0;

  if (!athleteEmail) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">
        <p>No athlete email found</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full text-center">
          <RefreshCw className={`w-6 h-6 animate-spin mx-auto mb-3 ${getIconSemanticClass('action')}`} />
          <p className="text-sm text-zinc-300">Loading workout details...</p>
        </Card>
      </div>
    );
  }

  if (error || !workout) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full">
          <p className="text-zinc-300 mb-4">{error || 'Workout not found'}</p>
          <button onClick={() => navigate('/workouts')} className="text-sm font-medium text-blue-400 hover:text-white">
            Back to workouts
          </button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white pb-8">
      <div className="px-4 pt-safe pt-5 pb-6">
        <button
          onClick={() => navigate('/workouts')}
          className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-2 text-sm text-zinc-200 transition-colors hover:bg-zinc-800 hover:text-white"
        >
          <ArrowLeft className={`w-5 h-5 ${getIconSemanticClass('action')}`} />
          <span>Back to workouts</span>
        </button>
        <div className="flex justify-center sm:justify-start">
          <div className="max-w-2xl text-center sm:text-left">
            <p className="mb-3 text-sm font-semibold tracking-[0.18em] text-zinc-500 uppercase">Workout Details</p>
            <h1 className="text-3xl font-semibold tracking-tight text-white leading-tight sm:text-4xl">{workout.workoutName}</h1>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-sm text-zinc-400 sm:justify-start">
              <div className="flex items-center gap-2">
                <CalendarDays className={`w-4 h-4 ${getIconSemanticClass('date')}`} />
                <span>{workout.activityDate}</span>
              </div>
              <span className="h-1 w-1 rounded-full bg-zinc-700" />
              <span className="font-medium text-zinc-300">{workout.sport}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="px-4 mb-6">
        <h2 className="font-semibold mb-3">Overview</h2>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <MetricCard icon={Activity} iconSemantic="distance" label="Distance" value={workout.totalDistanceKm.toFixed(1)} unit="km" compact />
          <MetricCard icon={TrendingUp} iconSemantic="pace" label="Avg Pace" value={workout.avgPace} unit="/km" compact />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <MetricCard icon={Clock} iconSemantic="duration" label="Duration" value={formatDurationHms(workout.totalTimeSeconds)} compact />
          <MetricCard icon={Heart} iconSemantic="heartRate" label="Avg Heart Rate" value={workout.avgHr.toString()} unit="bpm" compact />
        </div>
      </div>

      <div className="px-4 mb-6">
        <Card className="p-4 bg-zinc-900/50 border-zinc-800">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h3 className="font-semibold mb-1">Workout Steps</h3>
              <p className="text-sm leading-6 text-zinc-400">{getPlannedVsActualMessage(workout)}</p>
            </div>
            <ViewToggle view={stepsView} onViewChange={setStepsView} />
          </div>

          {isLegacyFallback && (
            <div className="mb-4 rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
              Reliable step-to-lap linkage is missing for this saved workout. Planned steps are shown below, and raw laps remain available in the laps card.
            </div>
          )}

          {stepsRenderableCount > 0 && (
            <ChartPaginationControls
              page={stepsPage}
              pageSize={stepsPageSize}
              totalCount={stepsRenderableCount}
              onPageChange={setStepsPage}
              onPageSizeChange={setStepsPageSize}
              label={hasGroupedComparison || isPlannedOnly || isLegacyFallback ? 'steps' : 'laps'}
            />
          )}

          <div className={`${stepsView === 'chart' ? 'block' : 'hidden'}`}>
            {hasGroupedComparison ? (
              <>
                <p className="mb-4 text-sm leading-6 text-zinc-400">
                  Compare each planned step target with the combined laps completed for that step. Distance, time, and heart-rate steps are shown separately when needed.
                </p>
                {pagedDistanceStepChartData.length > 0 ? (
                  <div className="mb-6">
                    <div className="mb-3 text-sm font-medium text-zinc-300">Distance steps</div>
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={pagedDistanceStepChartData} margin={DEFAULT_CHART_MARGIN}>
                        <XAxis
                          dataKey="index"
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          label={{ value: 'Step', position: 'bottom', offset: 10, style: DEFAULT_AXIS_LABEL_STYLE }}
                        />
                        <YAxis
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          tickFormatter={(value) => formatChartMetricValue('distance', Number(value))}
                          label={{ value: 'Distance', angle: -90, position: 'insideLeft', style: DEFAULT_AXIS_LABEL_STYLE }}
                        />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', fontSize: '12px' }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) {
                              return null;
                            }

                            const point = payload[0]?.payload as GroupChartRow;
                            return (
                              <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200">
                                <div className="mb-2 font-semibold text-white">Step {point.index}</div>
                                <div className="mb-1 text-zinc-300">Planned: <span className="text-blue-400">{point.plannedLabel}</span></div>
                                <div className="mb-1 text-zinc-300">Actual: <span className="text-emerald-400">{point.actualLabel}</span></div>
                                <div className="mb-1 text-zinc-300">Difference: <span className="text-white">{point.deltaLabel}</span></div>
                                <div className="mb-1 text-zinc-300">Recorded laps: <span className="text-white">{point.lapCount}</span></div>
                                {point.actualHr ? <div className="text-zinc-300">Avg HR: <span className="text-white">{point.actualHr} bpm</span></div> : null}
                              </div>
                            );
                          }}
                        />
                        <Bar dataKey="plannedValue" name="Planned target" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="actualValue" name="Actual result" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : null}
                {pagedTimeStepChartData.length > 0 ? (
                  <div className="mb-6">
                    <div className="mb-3 text-sm font-medium text-zinc-300">Time steps</div>
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={pagedTimeStepChartData} margin={DEFAULT_CHART_MARGIN}>
                        <XAxis
                          dataKey="index"
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          label={{ value: 'Step', position: 'bottom', offset: 10, style: DEFAULT_AXIS_LABEL_STYLE }}
                        />
                        <YAxis
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          tickFormatter={(value) => formatChartMetricValue('time', Number(value))}
                          label={{ value: 'Time', angle: -90, position: 'insideLeft', style: DEFAULT_AXIS_LABEL_STYLE }}
                        />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', fontSize: '12px' }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) {
                              return null;
                            }

                            const point = payload[0]?.payload as GroupChartRow;
                            return (
                              <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200">
                                <div className="mb-2 font-semibold text-white">Step {point.index}</div>
                                <div className="mb-1 text-zinc-300">Planned: <span className="text-blue-400">{point.plannedLabel}</span></div>
                                <div className="mb-1 text-zinc-300">Actual: <span className="text-emerald-400">{point.actualLabel}</span></div>
                                <div className="mb-1 text-zinc-300">Difference: <span className="text-white">{point.deltaLabel}</span></div>
                                <div className="mb-1 text-zinc-300">Recorded laps: <span className="text-white">{point.lapCount}</span></div>
                                {point.actualHr ? <div className="text-zinc-300">Avg HR: <span className="text-white">{point.actualHr} bpm</span></div> : null}
                              </div>
                            );
                          }}
                        />
                        <Bar dataKey="plannedValue" name="Planned target" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="actualValue" name="Actual result" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : null}
                {pagedHeartRateStepChartData.length > 0 ? (
                  <div className="mb-6">
                    <div className="mb-3 text-sm font-medium text-zinc-300">Heart-rate steps</div>
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={pagedHeartRateStepChartData} margin={DEFAULT_CHART_MARGIN}>
                        <XAxis
                          dataKey="index"
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          label={{ value: 'Step', position: 'bottom', offset: 10, style: DEFAULT_AXIS_LABEL_STYLE }}
                        />
                        <YAxis
                          stroke="#71717a"
                          fontSize={11}
                          tickLine={false}
                          tickFormatter={(value) => formatChartMetricValue('heartRate', Number(value))}
                          label={{ value: 'HR', angle: -90, position: 'insideLeft', style: DEFAULT_AXIS_LABEL_STYLE }}
                        />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', fontSize: '12px' }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) {
                              return null;
                            }

                            const point = payload[0]?.payload as GroupChartRow;
                            return (
                              <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200">
                                <div className="mb-2 font-semibold text-white">Step {point.index}</div>
                                <div className="mb-1 text-zinc-300">Planned: <span className="text-blue-400">{point.plannedLabel}</span></div>
                                <div className="mb-1 text-zinc-300">Actual: <span className="text-emerald-400">{point.actualLabel}</span></div>
                                <div className="mb-1 text-zinc-300">Difference: <span className="text-white">{point.deltaLabel}</span></div>
                                <div className="mb-1 text-zinc-300">Recorded laps: <span className="text-white">{point.lapCount}</span></div>
                                {point.actualHr ? <div className="text-zinc-300">Avg HR: <span className="text-white">{point.actualHr} bpm</span></div> : null}
                              </div>
                            );
                          }}
                        />
                        <Bar dataKey="plannedValue" name="Planned target" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="actualValue" name="Actual result" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : null}
                <ChartLegendList items={structureLegendItems} />
              </>
            ) : (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-5 text-sm text-zinc-300">
                {isPlannedOnly
                  ? 'No recorded laps were saved for this workout yet.'
                  : isLegacyFallback
                  ? 'Use the table view below to review planned steps. Raw lap data is still available in the Laps card.'
                  : NO_PLANNED_STEPS_MESSAGE}
              </div>
            )}
          </div>

          <div className={`${stepsView === 'table' ? 'block' : 'hidden'}`}>
            {hasGroupedComparison || isPlannedOnly || isLegacyFallback ? (
              <div className="space-y-4">
                {pagedStructureRows.map((group) => {
                  const differenceSummary = getStepDifferenceSummary(group);
                  const paceSummary = getStepSummaryPace(group);
                  const showDifference = differenceSummary.label !== 'Unavailable';
                  const showPaceSource = !isPlannedOnly && !!group.selectedPlannedPaceSource && group.selectedPlannedPaceSource !== 'none';

                  return (
                  <Collapsible key={`group-${group.stepIndex}`} className="rounded-xl border border-zinc-800 bg-zinc-950/50">
                    <CollapsibleTrigger className="group w-full px-4 py-4 text-left">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="text-[15px] font-semibold tracking-tight text-white">Step {group.stepIndex + 1}</span>
                            <span className="rounded-full border border-zinc-700 bg-zinc-900/70 px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.08em] text-zinc-300">
                              {formatComparisonType(group.primaryComparisonType)}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-3">
                            {!isPlannedOnly ? (
                              <span className="rounded-full border border-zinc-700 bg-zinc-900/90 px-3 py-1 text-xs font-medium text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
                                {group.actualLaps.length} lap{group.actualLaps.length === 1 ? '' : 's'}
                              </span>
                            ) : null}
                            <ChevronDown className="h-4 w-4 text-zinc-500 transition-transform group-data-[state=open]:rotate-180" />
                          </div>
                        </div>
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1.5">
                          <span className="text-sm text-zinc-400">
                            Planned: <span className="font-medium text-zinc-200">{group.plannedPrimaryDisplay || formatGroupPlannedTarget(group)}</span>
                          </span>
                          {!isPlannedOnly ? (
                            <>
                              <span className="text-sm text-zinc-400">
                                Actual: <span className="font-medium text-zinc-200">{getStepSummaryActualValue(group)}</span>
                              </span>
                              {showDifference ? (
                                <span className="text-sm text-zinc-400">
                                  Diff: <span className={`font-medium ${differenceSummary.className}`}>{differenceSummary.label}</span>
                                </span>
                              ) : null}
                              {paceSummary ? (
                                <span className="text-sm text-zinc-400">
                                  Pace: <span className="font-medium text-zinc-200">{paceSummary}</span>
                                </span>
                              ) : null}
                              {showPaceSource ? (
                                <span className="text-sm text-zinc-400">
                                  Source: <span className="font-medium text-zinc-200">{getPaceSourceLabel(group.selectedPlannedPaceSource)}</span>
                                </span>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      </div>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="border-t border-zinc-800 px-4 pb-4 pt-4">
                      {group.availablePlannedPaceSources.length > 1 ? (
                        <div className="mb-4 text-xs uppercase tracking-[0.08em] text-zinc-500">
                          Pace source: <span className="text-zinc-300">{getPaceSourceLabel(group.selectedPlannedPaceSource)}</span>
                        </div>
                      ) : null}
                      {group.plannedNotes ? (
                        <div className="mb-4 rounded-lg border border-zinc-800 bg-zinc-900/30 px-3 py-2 text-sm text-zinc-300">
                          {group.plannedNotes}
                        </div>
                      ) : null}

                      {!isPlannedOnly && group.actualLaps.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b border-zinc-800">
                                <th className="py-3 px-3 text-left font-medium text-zinc-400">Lap</th>
                                <th className="py-3 px-3 text-left font-medium text-zinc-400">Trigger</th>
                                <th className="py-3 px-3 text-right font-medium text-zinc-400">Distance</th>
                                <th className="py-3 px-3 text-right font-medium text-zinc-400">Time</th>
                                <th className="py-3 px-3 text-right font-medium text-zinc-400">Pace</th>
                                <th className="py-3 px-3 text-right font-medium text-zinc-400">HR</th>
                              </tr>
                            </thead>
                            <tbody>
                              {group.actualLaps.map((lap) => (
                                <tr key={`lap-${group.stepIndex}-${lap.lapIndex}`} className="border-b border-zinc-800/50">
                                  <td className="py-3 px-3 text-zinc-200">{lap.lapIndex + 1}</td>
                                  <td className="py-3 px-3 text-zinc-300">{lap.lapTrigger || '-'}</td>
                                  <td className="py-3 px-3 text-right text-zinc-300">{formatDistanceValue(lap.distanceKm)}</td>
                                  <td className="py-3 px-3 text-right text-zinc-300">{lap.timeSeconds > 0 ? formatDurationHms(lap.timeSeconds) : lap.time || '-'}</td>
                                  <td className="py-3 px-3 text-right text-emerald-400">
                                    {lap.avgPace || (lap.distanceKm > 0 ? formatPaceFromSeconds(lap.timeSeconds / lap.distanceKm) : '-')}
                                  </td>
                                  <td className="py-3 px-3 text-right text-zinc-200">{lap.avgHr || '-'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : !isPlannedOnly ? (
                        <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 px-3 py-3 text-sm text-zinc-400">
                          No laps were matched to this step.
                        </div>
                      ) : null}
                    </CollapsibleContent>
                  </Collapsible>
                )})}

                {unassignedLapRows.length > 0 && (hasGroupedComparison || isLegacyFallback) ? (
                  <Collapsible className="rounded-xl border border-zinc-800 bg-zinc-950/50">
                    <CollapsibleTrigger className="group flex w-full items-center justify-between px-4 py-4 text-left">
                      <div>
                        <div className="text-base font-semibold text-white">Unassigned actual laps</div>
                        <div className="mt-2 text-sm text-zinc-400">
                          Laps that could not be matched safely to a planned step are kept here instead of forcing a guess.
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="rounded-full bg-zinc-900 px-3 py-1 text-xs text-zinc-300">
                          {unassignedLapRows.length} lap{unassignedLapRows.length === 1 ? '' : 's'}
                        </span>
                        <ChevronDown className="h-4 w-4 text-zinc-500 transition-transform group-data-[state=open]:rotate-180" />
                      </div>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="border-t border-zinc-800 px-4 pb-4 pt-4">
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-zinc-800">
                              <th className="py-3 px-3 text-left font-medium text-zinc-400">Lap</th>
                              <th className="py-3 px-3 text-left font-medium text-zinc-400">Trigger</th>
                              <th className="py-3 px-3 text-right font-medium text-zinc-400">Distance</th>
                              <th className="py-3 px-3 text-right font-medium text-zinc-400">Time</th>
                              <th className="py-3 px-3 text-right font-medium text-zinc-400">Pace</th>
                              <th className="py-3 px-3 text-right font-medium text-zinc-400">HR</th>
                            </tr>
                          </thead>
                          <tbody>
                            {unassignedLapRows.map((lap) => (
                              <tr key={`unassigned-${lap.lapIndex}`} className="border-b border-zinc-800/50">
                                <td className="py-3 px-3 text-zinc-200">{lap.lapIndex}</td>
                                <td className="py-3 px-3 text-zinc-300">{lap.trigger}</td>
                                <td className="py-3 px-3 text-right text-zinc-300">{formatDistanceValue(lap.distanceKm)}</td>
                                <td className="py-3 px-3 text-right text-zinc-300">{lap.timeLabel}</td>
                                <td className="py-3 px-3 text-right text-emerald-400">{lap.paceLabel}</td>
                                <td className="py-3 px-3 text-right text-zinc-200">{lap.avgHr || '-'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                ) : null}
              </div>
            ) : (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-5 text-sm text-zinc-300">
                {NO_PLANNED_STEPS_MESSAGE}
              </div>
            )}
          </div>
        </Card>
      </div>

      <div className="px-4 mb-6">
        <Card className="p-4 bg-zinc-900/50 border-zinc-800">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h3 className="font-semibold mb-1">Laps</h3>
              <p className="text-sm leading-6 text-zinc-400">Actual lap-by-lap pace, time, and heart rate from the completed run.</p>
            </div>
            <ViewToggle view={lapsView} onViewChange={setLapsView} />
          </div>

          {lapsChartData.length > 0 && (
            <ChartPaginationControls
              page={lapsPage}
              pageSize={lapsPageSize}
              totalCount={lapsChartData.length}
              onPageChange={setLapsPage}
              onPageSizeChange={setLapsPageSize}
              label="laps"
            />
          )}

          <div className={`${lapsView === 'chart' ? 'block' : 'hidden'}`}>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={pagedLapsChartData} margin={DEFAULT_CHART_MARGIN}>
                <XAxis
                  dataKey="lapIndex"
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                  label={{ value: 'Lap', position: 'bottom', offset: 10, style: DEFAULT_AXIS_LABEL_STYLE }}
                />
                <YAxis
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={(value) => formatPaceFromSeconds(Number(value))}
                  label={{ value: 'Pace', angle: -90, position: 'insideLeft', style: DEFAULT_AXIS_LABEL_STYLE }}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', fontSize: '12px' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) {
                      return null;
                    }

                    const point = payload[0]?.payload as (typeof pagedLapsChartData)[number];
                    return (
                      <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200">
                        <div className="mb-2 font-semibold text-white">Lap {point.lapIndex}</div>
                        <div className="mb-1 text-zinc-300">Pace: <span className="text-purple-400">{formatPaceFromSeconds(point.paceSeconds)}</span></div>
                        <div className="mb-1 text-zinc-300">Time: <span className="text-white">{point.timeLabel}</span></div>
                        <div className="mb-1 text-zinc-300">Distance: <span className="text-white">{point.distanceKm.toFixed(2)} km</span></div>
                        {point.avgHr ? <div className="text-zinc-300">Avg HR: <span className="text-white">{point.avgHr} bpm</span></div> : null}
                      </div>
                    );
                  }}
                />
                <Bar dataKey="paceSeconds" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className={`${lapsView === 'table' ? 'block' : 'hidden'} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800">
                  <th className="text-left py-3 px-3 text-zinc-400 font-medium text-sm">Lap</th>
                  <th className="text-right py-3 px-3 text-zinc-400 font-medium text-sm">Distance</th>
                  <th className="text-right py-3 px-3 text-zinc-400 font-medium text-sm">Time</th>
                  <th className="text-right py-3 px-3 text-zinc-400 font-medium text-sm">Pace</th>
                  <th className="text-right py-3 px-3 text-zinc-400 font-medium text-sm">HR</th>
                </tr>
              </thead>
              <tbody>
                {pagedWorkoutLaps.map((lap) => (
                  <tr key={lap.lapIndex} className="border-b border-zinc-800/50">
                    <td className="py-3 px-3 text-base font-medium">{lap.lapIndex + 1}</td>
                    <td className="py-3 px-3 text-right text-sm">{lap.distanceKm.toFixed(2)} km</td>
                    <td className="py-3 px-3 text-right text-sm">{lap.timeSeconds > 0 ? formatDurationHms(lap.timeSeconds) : lap.time}</td>
                    <td className="py-3 px-3 text-right text-sm text-purple-400">
                      {lap.distanceKm > 0 ? formatPaceFromSeconds(lap.timeSeconds / lap.distanceKm) : '-'}
                    </td>
                    <td className="py-3 px-3 text-right text-sm">{lap.avgHr}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

