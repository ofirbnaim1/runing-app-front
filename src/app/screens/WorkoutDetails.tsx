import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import { ArrowLeft, Activity, Heart, Clock, TrendingUp, Repeat, RefreshCw, CalendarDays } from 'lucide-react';
import { Card } from '../components/ui/card';
import { MetricCard } from '../components/MetricCard';
import { ViewToggle } from '../components/ViewToggle';
import { ChartPaginationControls } from '../components/ChartPaginationControls';
import { ChartLegendList } from '../components/ChartLegendList';
import { DEFAULT_AXIS_LABEL_STYLE, DEFAULT_CHART_MARGIN } from '../components/chartDefaults';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, LineChart, Line } from 'recharts';
import type { WorkoutDetailsDto, WorkoutLapDto, WorkoutSplitDto } from '../api/contracts';
import { fetchWorkoutDetails } from '../api/runcompare';
import { toApiError } from '../api/client';
import { getAthleteEmail } from '../session';
import { formatDurationHms } from '../utils/formatters';
import { getIconSemanticClass } from '../design/iconSemantics';

type ChartView = 'chart' | 'table';

type WorkoutStructureRow = {
  index: number;
  plannedType: string;
  plannedTarget: string;
  plannedPaceSeconds: number;
  actualDistanceKm: number;
  actualTimeSeconds: number;
  actualTimeLabel: string;
  actualPaceSeconds: number;
  actualPaceLabel: string;
  actualHr: number;
};

function paceToSeconds(pace: string) {
  const [minutes, seconds] = pace.split(':').map(Number);
  if (Number.isNaN(minutes) || Number.isNaN(seconds)) {
    return 0;
  }

  return (minutes * 60) + seconds;
}

function formatPaceFromSeconds(paceSeconds: number) {
  if (!Number.isFinite(paceSeconds) || paceSeconds <= 0) {
    return '-';
  }

  const rounded = Math.round(paceSeconds);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function formatPlannedType(durationType: string) {
  return durationType.toLowerCase() === 'time' ? 'Time' : 'Distance';
}

function formatPlannedTarget(step: WorkoutSplitDto) {
  if (step.durationType.toLowerCase() === 'time') {
    return step.plannedTimeSeconds > 0 ? formatDurationHms(step.plannedTimeSeconds) : '-';
  }

  return step.plannedDistanceKm > 0 ? `${step.plannedDistanceKm.toFixed(2)} km` : '-';
}

function calculatePlannedPaceSeconds(step: WorkoutSplitDto) {
  if (step.durationType.toLowerCase() !== 'distance') {
    return 0;
  }

  if (step.plannedDistanceKm <= 0 || step.plannedTimeSeconds <= 0) {
    return 0;
  }

  return step.plannedTimeSeconds / step.plannedDistanceKm;
}

function buildStructureRows(workout: WorkoutDetailsDto): WorkoutStructureRow[] {
  const rowCount = Math.max(workout.splits.length, workout.laps.length);

  return Array.from({ length: rowCount }, (_, index) => {
    const step = workout.splits[index];
    const lap = workout.laps[index];
    const fallbackActualDistanceKm = step?.actualDistanceKm ?? 0;
    const fallbackActualTimeSeconds = step?.actualTimeSeconds ?? 0;
    const actualDistanceKm = lap?.distanceKm ?? fallbackActualDistanceKm;
    const actualTimeSeconds = lap?.timeSeconds ?? fallbackActualTimeSeconds;
    const actualPaceLabel = lap
      ? (lap.distanceKm > 0 ? formatPaceFromSeconds(lap.timeSeconds / lap.distanceKm) : '-')
      : (step?.actualAvgPace || '-');

    return {
      index: index + 1,
      plannedType: step ? formatPlannedType(step.durationType) : '',
      plannedTarget: step ? formatPlannedTarget(step) : '',
      plannedPaceSeconds: step ? calculatePlannedPaceSeconds(step) : 0,
      actualDistanceKm,
      actualTimeSeconds,
      actualTimeLabel: actualTimeSeconds > 0 ? formatDurationHms(actualTimeSeconds) : (step?.actualTime || '-'),
      actualPaceSeconds: lap
        ? (lap.distanceKm > 0 ? lap.timeSeconds / lap.distanceKm : 0)
        : paceToSeconds(step?.actualAvgPace || ''),
      actualPaceLabel,
      actualHr: lap?.avgHr ?? step?.avgHr ?? 0,
    };
  });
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

  const hasSteps = (workout?.splits.length ?? 0) > 0;
  const hasLaps = (workout?.laps.length ?? 0) > 0;
  const hasPlannedVsActual = hasSteps && hasLaps;

  const structureRows = useMemo(() => {
    return workout ? buildStructureRows(workout) : [];
  }, [workout]);

  const stepsChartData = useMemo(() => {
    return structureRows.map((row) => ({
      id: `row-${row.index}`,
      index: row.index,
      plannedPaceSeconds: row.plannedPaceSeconds || null,
      actualPaceSeconds: row.actualPaceSeconds || null,
      plannedType: row.plannedType,
      plannedTarget: row.plannedTarget,
      actualHr: row.actualHr || null,
      actualDistanceKm: row.actualDistanceKm,
      actualTimeLabel: row.actualTimeLabel,
      actualPaceLabel: row.actualPaceLabel,
    }));
  }, [structureRows]);

  const lapsChartData = useMemo(() => {
    return workout ? buildLapsChartData(workout.laps) : [];
  }, [workout]);

  const structureLegendItems = useMemo(() => {
    const items = [];

    if (hasSteps) {
      items.push({ id: 'planned-pace', label: 'Planned pace', color: '#3b82f6' });
    }

    items.push({ id: 'actual-pace', label: 'Actual pace', color: '#10b981' });
    return items;
  }, [hasSteps]);

  useEffect(() => {
    setStepsPage(0);
  }, [stepsPageSize, stepsChartData.length]);

  useEffect(() => {
    setLapsPage(0);
  }, [lapsPageSize, lapsChartData.length]);

  const pagedStepsChartData = useMemo(() => {
    const start = stepsPage * stepsPageSize;
    return stepsChartData.slice(start, start + stepsPageSize);
  }, [stepsChartData, stepsPage, stepsPageSize]);

  const pagedStructureRows = useMemo(() => {
    const start = stepsPage * stepsPageSize;
    return structureRows.slice(start, start + stepsPageSize);
  }, [structureRows, stepsPage, stepsPageSize]);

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
              <p className="text-sm leading-6 text-zinc-400">
                {hasPlannedVsActual
                  ? 'Planned step targets compared with the recorded laps from this workout.'
                  : hasSteps
                  ? 'Planned workout structure. Actual execution will appear when recorded laps are available.'
                  : 'Recorded lap pace from the completed workout. No structured plan was saved for this session.'}
              </p>
            </div>
            <ViewToggle view={stepsView} onViewChange={setStepsView} />
          </div>

          {stepsChartData.length > 0 && (
            <ChartPaginationControls
              page={stepsPage}
              pageSize={stepsPageSize}
              totalCount={stepsChartData.length}
              onPageChange={setStepsPage}
              onPageSizeChange={setStepsPageSize}
              label={hasSteps ? 'steps' : 'laps'}
            />
          )}

          <div className={`${stepsView === 'chart' ? 'block' : 'hidden'}`}>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={pagedStepsChartData} margin={DEFAULT_CHART_MARGIN}>
                <XAxis
                  dataKey="index"
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                  label={{ value: hasSteps ? 'Step' : 'Lap', position: 'bottom', offset: 10, style: DEFAULT_AXIS_LABEL_STYLE }}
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

                    const point = payload[0]?.payload as (typeof pagedStepsChartData)[number];
                    return (
                      <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200">
                        <div className="mb-2 font-semibold text-white">
                          {hasSteps ? `Step ${point.index}` : `Lap ${point.index}`}
                        </div>
                        {point.plannedTarget ? (
                          <div className="mb-1 text-zinc-300">
                            Planned {point.plannedType.toLowerCase()}: <span className="text-white">{point.plannedTarget}</span>
                          </div>
                        ) : null}
                        {point.plannedPaceSeconds ? (
                          <div className="mb-1 text-zinc-300">
                            Planned pace: <span className="text-blue-400">{formatPaceFromSeconds(point.plannedPaceSeconds)}</span>
                          </div>
                        ) : null}
                        <div className="mb-1 text-zinc-300">
                          Actual pace: <span className="text-emerald-400">{point.actualPaceLabel || '-'}</span>
                        </div>
                        <div className="mb-1 text-zinc-300">
                          Actual time: <span className="text-white">{point.actualTimeLabel || '-'}</span>
                        </div>
                        {point.actualDistanceKm > 0 ? (
                          <div className="mb-1 text-zinc-300">
                            Actual distance: <span className="text-white">{point.actualDistanceKm.toFixed(2)} km</span>
                          </div>
                        ) : null}
                        {point.actualHr ? (
                          <div className="text-zinc-300">
                            Avg HR: <span className="text-white">{point.actualHr} bpm</span>
                          </div>
                        ) : null}
                      </div>
                    );
                  }}
                />
                {hasSteps && (
                  <Line type="monotone" dataKey="plannedPaceSeconds" name="Planned pace" stroke="#3b82f6" strokeWidth={2} dot={{ fill: '#3b82f6', r: 3 }} connectNulls />
                )}
                <Line type="monotone" dataKey="actualPaceSeconds" name="Actual pace" stroke="#10b981" strokeWidth={2} dot={{ fill: '#10b981', r: 3 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
            <ChartLegendList items={structureLegendItems} />
          </div>

          <div className={`${stepsView === 'table' ? 'block' : 'hidden'} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800">
                  <th className="text-left py-3 px-3 text-zinc-400 font-medium text-sm">Step</th>
                  {hasSteps && <th className="text-left py-3 px-3 text-zinc-400 font-medium text-sm">Type</th>}
                  {hasSteps && <th className="text-right py-3 px-3 text-zinc-400 font-medium text-sm">Planned</th>}
                  <th className="text-right py-3 px-3 text-zinc-400 font-medium text-sm">Actual</th>
                  <th className="text-right py-3 px-3 text-zinc-400 font-medium text-sm">Pace</th>
                  <th className="text-right py-3 px-3 text-zinc-400 font-medium text-sm">HR</th>
                </tr>
              </thead>
              <tbody>
                {pagedStructureRows.map((row) => (
                  <tr key={row.index} className="border-b border-zinc-800/50">
                    <td className="py-3 px-3 text-base font-medium">{row.index}</td>
                    {hasSteps && <td className="py-3 px-3 text-sm text-zinc-300">{row.plannedType || '-'}</td>}
                    {hasSteps && <td className="py-3 px-3 text-right text-sm text-zinc-300">{row.plannedTarget || '-'}</td>}
                    <td className="py-3 px-3 text-right text-sm text-zinc-300">
                      {row.actualDistanceKm > 0 ? `${row.actualDistanceKm.toFixed(2)} km` : '-'}
                      <div className="text-sm text-zinc-500">{row.actualTimeLabel}</div>
                    </td>
                    <td className="py-3 px-3 text-right text-sm text-emerald-400">{row.actualPaceLabel || '-'}</td>
                    <td className="py-3 px-3 text-right text-sm">{row.actualHr || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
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
