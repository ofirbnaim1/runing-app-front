import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import { ArrowLeft, Activity, Heart, Clock, TrendingUp, Repeat, RefreshCw, CalendarDays } from 'lucide-react';
import { Card } from '../components/ui/card';
import { MetricCard } from '../components/MetricCard';
import { ViewToggle } from '../components/ViewToggle';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, LineChart, Line } from 'recharts';
import type { WorkoutDetailsDto } from '../api/contracts';
import { fetchWorkoutDetails } from '../api/runcompare';
import { toApiError } from '../api/client';
import { getAthleteEmail } from '../session';
import { formatDurationHms } from '../utils/formatters';
import { getIconSemanticClass } from '../design/iconSemantics';

function paceToMinutes(pace: string) {
  const [minutes, seconds] = pace.split(':').map(Number);
  if (Number.isNaN(minutes) || Number.isNaN(seconds)) {
    return 0;
  }

  return minutes + (seconds / 60);
}

function formatPaceFromMinutes(pace: number) {
  const mins = Math.floor(pace);
  const secs = Math.round((pace - mins) * 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function WorkoutDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const athleteEmail = getAthleteEmail();
  const [workout, setWorkout] = useState<WorkoutDetailsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stepsView, setStepsView] = useState<'chart' | 'table'>('chart');
  const [lapsView, setLapsView] = useState<'chart' | 'table'>('chart');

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

  const stepsChartData = useMemo(() => {
    return (workout?.splits ?? []).map((split) => ({
      id: `step-${split.stepIndex}`,
      index: split.stepIndex + 1,
      pace: paceToMinutes(split.actualAvgPace),
      avgHr: split.avgHr,
      distance: split.actualDistanceKm,
    }));
  }, [workout]);

  const lapsChartData = useMemo(() => {
    return (workout?.laps ?? []).map((lap) => ({
      id: `lap-${lap.lapIndex}`,
      lap: lap.lapIndex + 1,
      pace: lap.distanceKm > 0 ? (lap.timeSeconds / 60) / lap.distanceKm : 0,
      avgHr: lap.avgHr,
      distance: lap.distanceKm,
      time: lap.time,
    }));
  }, [workout]);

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
      <div className="px-4 pt-safe pt-6 pb-6">
        <button onClick={() => navigate('/workouts')} className="flex items-center gap-2 text-zinc-400 hover:text-white transition-colors mb-4">
          <ArrowLeft className={`w-5 h-5 ${getIconSemanticClass('action')}`} />
          <span className="text-sm">Back</span>
        </button>
        <div className="flex items-start justify-between">
          <div className="max-w-[80%]">
            <div className="mb-3 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.22em] text-zinc-500">
              <span className="h-px w-8 bg-zinc-800" />
              Workout Details
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-white leading-tight">{workout.workoutName}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-zinc-400">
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
              <p className="text-xs text-zinc-400">Structured execution by workout step</p>
            </div>
            <ViewToggle view={stepsView} onViewChange={setStepsView} />
          </div>

          <div className={`${stepsView === 'chart' ? 'block' : 'hidden'}`}>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={stepsChartData}>
                <XAxis dataKey="index" stroke="#71717a" fontSize={11} tickLine={false} />
                <YAxis stroke="#71717a" fontSize={11} tickLine={false} tickFormatter={formatPaceFromMinutes} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', fontSize: '12px' }}
                  formatter={(value: number, name: string) => {
                    if (name === 'pace') return [formatPaceFromMinutes(value), 'Pace'];
                    return [value, 'Avg HR'];
                  }}
                />
                <Line type="monotone" dataKey="pace" stroke="#3b82f6" strokeWidth={2} dot={{ fill: '#3b82f6', r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className={`${stepsView === 'table' ? 'block' : 'hidden'} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800">
                  <th className="text-left py-2 px-3 text-zinc-400 font-medium text-xs">Step</th>
                  <th className="text-left py-2 px-3 text-zinc-400 font-medium text-xs">Intensity</th>
                  <th className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">Actual</th>
                  <th className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">Pace</th>
                  <th className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">HR</th>
                </tr>
              </thead>
              <tbody>
                {workout.splits.map((split) => (
                  <tr key={split.stepIndex} className="border-b border-zinc-800/50">
                    <td className="py-2 px-3 font-medium">Step {split.stepIndex + 1}</td>
                    <td className="py-2 px-3 text-zinc-300">{split.intensity} / {split.durationType}</td>
                    <td className="py-2 px-3 text-right">{split.actualDistanceKm.toFixed(2)} km</td>
                    <td className="py-2 px-3 text-right text-blue-400">{split.actualAvgPace}</td>
                    <td className="py-2 px-3 text-right">{split.avgHr}</td>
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
              <p className="text-xs text-zinc-400">Actual lap-by-lap breakdown from Garmin data</p>
            </div>
            <ViewToggle view={lapsView} onViewChange={setLapsView} />
          </div>

          <div className={`${lapsView === 'chart' ? 'block' : 'hidden'}`}>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={lapsChartData}>
                <XAxis dataKey="lap" stroke="#71717a" fontSize={11} tickLine={false} />
                <YAxis stroke="#71717a" fontSize={11} tickLine={false} tickFormatter={formatPaceFromMinutes} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', fontSize: '12px' }}
                  formatter={(value: number, name: string) => {
                    if (name === 'pace') return [formatPaceFromMinutes(value), 'Pace'];
                    return [value, 'Avg HR'];
                  }}
                />
                <Bar dataKey="pace" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className={`${lapsView === 'table' ? 'block' : 'hidden'} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800">
                  <th className="text-left py-2 px-3 text-zinc-400 font-medium text-xs">Lap</th>
                  <th className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">Distance</th>
                  <th className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">Time</th>
                  <th className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">Pace</th>
                  <th className="text-right py-2 px-3 text-zinc-400 font-medium text-xs">HR</th>
                </tr>
              </thead>
              <tbody>
                {workout.laps.map((lap) => (
                  <tr key={lap.lapIndex} className="border-b border-zinc-800/50">
                    <td className="py-2 px-3 font-medium flex items-center gap-2">
                      <Repeat className={`w-3 h-3 ${getIconSemanticClass('action')}`} />
                      Lap {lap.lapIndex + 1}
                    </td>
                    <td className="py-2 px-3 text-right">{lap.distanceKm.toFixed(2)} km</td>
                    <td className="py-2 px-3 text-right">{lap.time}</td>
                    <td className="py-2 px-3 text-right text-purple-400">
                      {lap.distanceKm > 0 ? formatPaceFromMinutes((lap.timeSeconds / 60) / lap.distanceKm) : '-'}
                    </td>
                    <td className="py-2 px-3 text-right">{lap.avgHr}</td>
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
