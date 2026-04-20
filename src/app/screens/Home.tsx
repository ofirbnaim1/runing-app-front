import { useEffect, useMemo, useState } from 'react';
import { Activity, TrendingUp, Clock, Heart, ChevronRight, Sparkles, TrendingDown, RefreshCw } from 'lucide-react';
import { Link } from 'react-router';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, Line, ComposedChart } from 'recharts';
import { SettingsDialog } from '../components/SettingsDialog';
import { BottomNav } from '../components/BottomNav';
import { Card } from '../components/ui/card';
import type { DashboardRange, HomeDashboardDto } from '../api/contracts';
import { fetchHomeDashboard } from '../api/runcompare';
import { toApiError } from '../api/client';
import { getAthleteEmail } from '../session';
import { getIconSemanticClass } from '../design/iconSemantics';

const WORKOUT_COLORS = [
  { border: 'border-cyan-500', text: 'text-cyan-400', bg: 'bg-cyan-500/10', stroke: '#06b6d4', name: 'Neon Blue' },
  { border: 'border-purple-500', text: 'text-purple-400', bg: 'bg-purple-500/10', stroke: '#a855f7', name: 'Purple' },
  { border: 'border-lime-500', text: 'text-lime-400', bg: 'bg-lime-500/10', stroke: '#84cc16', name: 'Lime' },
];

export function Home() {
  const athleteEmail = getAthleteEmail();
  const [timeRange, setTimeRange] = useState<DashboardRange>('this-week');
  const [cache, setCache] = useState<Partial<Record<DashboardRange, HomeDashboardDto>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const dashboard = cache[timeRange];

  useEffect(() => {
    if (!athleteEmail || cache[timeRange]) {
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const next = await fetchHomeDashboard(athleteEmail, timeRange);
        if (!cancelled) {
          setCache((current) => ({ ...current, [timeRange]: next }));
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
  }, [athleteEmail, cache, timeRange]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  };

  const changeColor = (value: number, positiveIsGood = true) => {
    const positive = positiveIsGood ? value >= 0 : value <= 0;
    return positive ? 'text-emerald-400' : 'text-red-400';
  };

  const weeklyMileageData = useMemo(() => {
    return (dashboard?.weeklyMileage ?? []).map((point, index) => ({
      id: `day-${index}`,
      day: point.label,
      current: point.currentDistanceKm,
      previous: point.comparisonDistanceKm,
    }));
  }, [dashboard]);

  const reload = async () => {
    if (!athleteEmail) {
      return;
    }

    try {
      setLoading(true);
      setError('');
      const next = await fetchHomeDashboard(athleteEmail, timeRange);
      setCache((current) => ({ ...current, [timeRange]: next }));
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  if (!athleteEmail) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-950 border-zinc-800 max-w-md w-full">
          <h1 className="text-xl font-semibold mb-2">No athlete email found</h1>
          <p className="text-sm text-zinc-400">Complete the login flow first so the dashboard can load local workout data.</p>
        </Card>
      </div>
    );
  }

  if (loading && !dashboard) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-950 border-zinc-800 max-w-md w-full text-center">
          <RefreshCw className={`w-6 h-6 animate-spin mx-auto mb-3 ${getIconSemanticClass('action')}`} />
          <p className="text-sm text-zinc-300">Loading your local dashboard...</p>
        </Card>
      </div>
    );
  }

  if (error && !dashboard) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-950 border-zinc-800 max-w-md w-full">
          <h1 className="text-xl font-semibold mb-2">Could not load dashboard</h1>
          <p className="text-sm text-zinc-400 mb-4">{error}</p>
          <button onClick={reload} className="px-4 py-2 rounded-lg bg-cyan-500 text-black font-medium">
            Try again
          </button>
        </Card>
      </div>
    );
  }

  if (!dashboard) {
    return null;
  }

  const disconnected = !dashboard.sync.connected;

  return (
    <div className="min-h-screen bg-black text-white pb-24">
      <div className="px-4 pt-safe pt-8 pb-6">
        <div className="flex items-start justify-between mb-6">
          <div className="flex-1">
            <h1 className="text-3xl font-bold mb-1">{getGreeting()}, Ofir</h1>
            <p className="text-sm text-zinc-500">Performance Intelligence Platform</p>
          </div>
          <SettingsDialog />
        </div>

        <div className="flex gap-2">
          {[
            { value: 'this-week' as DashboardRange, label: 'This Week' },
            { value: 'last-week' as DashboardRange, label: 'Last Week' },
            { value: 'this-month' as DashboardRange, label: 'This Month' },
          ].map((option) => (
            <button
              key={option.value}
              onClick={() => setTimeRange(option.value)}
              className={`px-4 py-2 rounded-full text-xs font-medium transition-all ${
                timeRange === option.value
                  ? 'bg-cyan-500 text-black'
                  : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {disconnected && (
        <div className="px-4 mb-6">
          <Card className="p-4 bg-red-500/10 border-red-500/20">
            <h3 className="font-semibold mb-1">Garmin is not connected</h3>
            <p className="text-sm text-zinc-300">Reconnect Garmin before relying on dashboard metrics.</p>
          </Card>
        </div>
      )}

      {dashboard.sync.status === 'syncing' && (
        <div className="px-4 mb-6">
          <Card className="p-4 bg-yellow-500/10 border-yellow-500/20">
            <h3 className="font-semibold mb-1">Initial sync in progress</h3>
            <p className="text-sm text-zinc-300">Workouts are available locally, but the first Garmin backfill is still running.</p>
          </Card>
        </div>
      )}

      {error && dashboard && (
        <div className="px-4 mb-6">
          <Card className="p-4 bg-red-500/10 border-red-500/20 flex items-center justify-between gap-4">
            <p className="text-sm text-zinc-300">Showing cached dashboard data. Latest refresh failed: {error}</p>
            <button onClick={reload} className="text-sm font-medium text-red-300 hover:text-white">
              Retry
            </button>
          </Card>
        </div>
      )}

      <div className="px-4 mb-8">
        <Card className="p-5 bg-gradient-to-br from-cyan-500/20 via-purple-500/10 to-transparent border-cyan-500/30">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-cyan-500/20 flex items-center justify-center flex-shrink-0">
              <Sparkles className={`w-5 h-5 ${getIconSemanticClass('insight')}`} />
            </div>
            <div className="flex-1">
              <h3 className="font-semibold mb-1 text-white">{dashboard.insight.headline}</h3>
              <p className="text-sm text-zinc-300 leading-relaxed">{dashboard.insight.body}</p>
            </div>
          </div>
        </Card>
      </div>

      <div className="px-4 mb-8">
        <h2 className="text-sm font-semibold mb-4 text-zinc-400 uppercase tracking-wider">Overview</h2>
        <div className="grid grid-cols-2 gap-4">
          <Card className="p-4 bg-zinc-950 border-zinc-800">
            <div className="flex items-center gap-2 mb-2">
              <Activity className={`w-4 h-4 ${getIconSemanticClass('distance')}`} />
              <span className="text-xs text-zinc-500 uppercase tracking-wide">Distance</span>
            </div>
            <div className="mb-1">
              <span className="text-2xl font-bold text-white">{dashboard.currentPeriod.totalDistanceKm.toFixed(1)}</span>
              <span className="text-sm text-zinc-500 ml-1">km</span>
            </div>
            <div className={`flex items-center gap-1 text-xs ${changeColor(dashboard.changes.distancePct)}`}>
              {dashboard.changes.distancePct >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
              <span>{Math.abs(dashboard.changes.distancePct).toFixed(1)}% vs {dashboard.comparisonPeriod.label}</span>
            </div>
          </Card>

          <Card className="p-4 bg-zinc-950 border-zinc-800">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className={`w-4 h-4 ${getIconSemanticClass('pace')}`} />
              <span className="text-xs text-zinc-500 uppercase tracking-wide">Avg Pace</span>
            </div>
            <div className="mb-1">
              <span className="text-2xl font-bold text-white">{dashboard.currentPeriod.avgPace || '-'}</span>
              <span className="text-sm text-zinc-500 ml-1">/km</span>
            </div>
            <div className={`flex items-center gap-1 text-xs ${changeColor(dashboard.changes.paceImprovementPct)}`}>
              {dashboard.changes.paceImprovementPct >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
              <span>{Math.abs(dashboard.changes.paceImprovementPct).toFixed(1)}% vs {dashboard.comparisonPeriod.label}</span>
            </div>
          </Card>

          <Card className="p-4 bg-zinc-950 border-zinc-800">
            <div className="flex items-center gap-2 mb-2">
              <Clock className={`w-4 h-4 ${getIconSemanticClass('duration')}`} />
              <span className="text-xs text-zinc-500 uppercase tracking-wide">Total Time</span>
            </div>
            <div className="mb-1">
              <span className="text-2xl font-bold text-white">{dashboard.currentPeriod.totalTimeMinutes}</span>
              <span className="text-sm text-zinc-500 ml-1">min</span>
            </div>
            <div className={`flex items-center gap-1 text-xs ${changeColor(dashboard.changes.durationPct)}`}>
              {dashboard.changes.durationPct >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
              <span>{Math.abs(dashboard.changes.durationPct).toFixed(1)}% vs {dashboard.comparisonPeriod.label}</span>
            </div>
          </Card>

          <Card className="p-4 bg-zinc-950 border-zinc-800">
            <div className="flex items-center gap-2 mb-2">
              <Heart className={`w-4 h-4 ${getIconSemanticClass('heartRate')}`} />
              <span className="text-xs text-zinc-500 uppercase tracking-wide">Avg HR</span>
            </div>
            <div className="mb-1">
              <span className="text-2xl font-bold text-white">{dashboard.currentPeriod.avgHr}</span>
              <span className="text-sm text-zinc-500 ml-1">bpm</span>
            </div>
            <div className={`flex items-center gap-1 text-xs ${changeColor(dashboard.changes.avgHrDelta, false)}`}>
              {dashboard.changes.avgHrDelta <= 0 ? <TrendingDown className="w-3 h-3" /> : <TrendingUp className="w-3 h-3" />}
              <span>{Math.abs(dashboard.changes.avgHrDelta)} bpm vs {dashboard.comparisonPeriod.label}</span>
            </div>
          </Card>
        </div>
      </div>

      <div className="px-4 mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">Quick Comparison</h2>
            <p className="text-xs text-zinc-600 mt-0.5">Latest runs</p>
          </div>
          <Link to="/compare" className="flex items-center gap-1 text-sm font-semibold text-cyan-400 hover:text-cyan-300 transition-colors">
            Compare More
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {dashboard.recentWorkouts.length === 0 ? (
            <Card className="p-4 bg-zinc-950 border-zinc-800">
              <p className="text-sm text-zinc-400">No recent workouts were found for this athlete yet.</p>
            </Card>
          ) : (
            dashboard.recentWorkouts.map((workout, idx) => {
              const color = WORKOUT_COLORS[idx % WORKOUT_COLORS.length];
              return (
                <Link key={workout.activityId} to={`/workout/${workout.activityId}`}>
                  <Card className={`p-4 bg-zinc-950 border-2 ${color.border} hover:bg-zinc-900/50 transition-all`}>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${color.bg.replace('/10', '')}`}></div>
                        <span className={`text-xs font-medium ${color.text}`}>{color.name}</span>
                      </div>
                      <span className="text-xs text-zinc-500">{workout.activityDate}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-white mb-3">{workout.workoutName}</h3>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <div className="text-xs text-zinc-500 mb-1">Distance</div>
                        <div className={`text-sm font-semibold ${color.text}`}>{workout.totalDistanceKm.toFixed(1)} km</div>
                      </div>
                      <div>
                        <div className="text-xs text-zinc-500 mb-1">Pace</div>
                        <div className={`text-sm font-semibold ${color.text}`}>{workout.avgPace}</div>
                      </div>
                      <div>
                        <div className="text-xs text-zinc-500 mb-1">HR</div>
                        <div className={`text-sm font-semibold ${color.text}`}>{workout.avgHr} bpm</div>
                      </div>
                    </div>
                  </Card>
                </Link>
              );
            })
          )}
        </div>
      </div>

      <div className="px-4 mb-8">
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">Weekly Mileage</h2>
          <div className="flex items-center gap-3 mt-1">
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-3 bg-cyan-500 rounded"></div>
              <span className="text-xs text-zinc-500">Current</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-3 bg-zinc-700 rounded"></div>
              <span className="text-xs text-zinc-500">Previous</span>
            </div>
          </div>
        </div>
        <Card className="p-4 bg-zinc-950 border-zinc-800">
          <ResponsiveContainer width="100%" height={200}>
            <ComposedChart data={weeklyMileageData}>
              <XAxis dataKey="day" stroke="#52525b" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="#52525b" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#09090b',
                  border: '1px solid #27272a',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                formatter={(value: number, name: string) => [
                  `${value.toFixed(1)} km`,
                  name === 'current' ? dashboard.currentPeriod.label : dashboard.comparisonPeriod.label,
                ]}
              />
              <Bar dataKey="previous" fill="#3f3f46" radius={[4, 4, 0, 0]} opacity={0.5} />
              <Bar dataKey="current" fill="#06b6d4" radius={[4, 4, 0, 0]} />
              <Line type="monotone" dataKey="previous" stroke="#71717a" strokeWidth={1} strokeDasharray="3 3" dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <BottomNav />
    </div>
  );
}
