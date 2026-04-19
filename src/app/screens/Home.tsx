import { useState, useMemo, useEffect } from 'react';
import { Activity, TrendingUp, Calendar, Heart, ChevronRight, Sparkles, TrendingDown, ArrowRight } from 'lucide-react';
import { SettingsDialog } from '../components/SettingsDialog';
import { BottomNav } from '../components/BottomNav';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { workouts } from '../data/workouts';
import { Link, useNavigate } from 'react-router';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, Line, ComposedChart } from 'recharts';
import axios from "axios";

const apiUrl = import.meta.env.VITE_API_URL;

const WORKOUT_COLORS = [
  { border: 'border-cyan-500', text: 'text-cyan-400', bg: 'bg-cyan-500/10', stroke: '#06b6d4', name: 'Neon Blue' },
  { border: 'border-purple-500', text: 'text-purple-400', bg: 'bg-purple-500/10', stroke: '#a855f7', name: 'Purple' },
  { border: 'border-lime-500', text: 'text-lime-400', bg: 'bg-lime-500/10', stroke: '#84cc16', name: 'Lime' },
];

type TimeRange = 'this-week' | 'last-week' | 'this-month' | 'custom';

type DashboardData = {
  weeklyDistance: number;
  avgPace: string;
  totalRuns: number;
  totalTime: string;
};

export function Home() {
  const navigate = useNavigate();
  const [timeRange, setTimeRange] = useState<TimeRange>('this-week');
  const [data, setData] = useState<DashboardData | null>(null);

 useEffect(() => {
  const fetchData = async () => {
    try {
      console.log("API URL:", apiUrl);

      const res = await axios.get(`${apiUrl}/debug-dashboard`);
      console.log("DATA:", res.data);

      setData(res.data);
    } catch (err) {
      console.error("ERROR:", err);
    }
  };

  fetchData();
}, []);


  // Get greeting based on time of day
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  };

  // Get time range label
  const getTimeRangeLabel = () => {
    switch (timeRange) {
      case 'this-week': return 'This Week';
      case 'last-week': return 'Last Week';
      case 'this-month': return 'This Month';
      case 'custom': return 'Custom';
    }
  };

  // Get comparison period label
  const getComparisonLabel = () => {
    switch (timeRange) {
      case 'this-week': return 'last week';
      case 'last-week': return '2 weeks ago';
      case 'this-month': return 'last month';
      case 'custom': return 'previous period';
    }
  };

  // Filter workouts based on selected time range
  const { currentPeriodWorkouts, previousPeriodWorkouts } = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (timeRange) {
      case 'this-week': {
        const weekStart = new Date(today);
        weekStart.setDate(today.getDate() - today.getDay());
        const current = workouts.filter(w => new Date(w.date) >= weekStart);

        const lastWeekStart = new Date(today);
        lastWeekStart.setDate(today.getDate() - today.getDay() - 7);
        const lastWeekEnd = new Date(today);
        lastWeekEnd.setDate(today.getDate() - today.getDay());
        const previous = workouts.filter(w => {
          const date = new Date(w.date);
          return date >= lastWeekStart && date < lastWeekEnd;
        });

        return { currentPeriodWorkouts: current, previousPeriodWorkouts: previous };
      }
      case 'last-week': {
        const lastWeekStart = new Date(today);
        lastWeekStart.setDate(today.getDate() - today.getDay() - 7);
        const lastWeekEnd = new Date(today);
        lastWeekEnd.setDate(today.getDate() - today.getDay());
        const current = workouts.filter(w => {
          const date = new Date(w.date);
          return date >= lastWeekStart && date < lastWeekEnd;
        });

        const twoWeeksAgoStart = new Date(today);
        twoWeeksAgoStart.setDate(today.getDate() - today.getDay() - 14);
        const twoWeeksAgoEnd = new Date(today);
        twoWeeksAgoEnd.setDate(today.getDate() - today.getDay() - 7);
        const previous = workouts.filter(w => {
          const date = new Date(w.date);
          return date >= twoWeeksAgoStart && date < twoWeeksAgoEnd;
        });

        return { currentPeriodWorkouts: current, previousPeriodWorkouts: previous };
      }
      case 'this-month': {
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const current = workouts.filter(w => new Date(w.date) >= monthStart);

        const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 1);
        const previous = workouts.filter(w => {
          const date = new Date(w.date);
          return date >= lastMonthStart && date < lastMonthEnd;
        });

        return { currentPeriodWorkouts: current, previousPeriodWorkouts: previous };
      }
      default:
        return { currentPeriodWorkouts: workouts, previousPeriodWorkouts: [] };
    }
  }, [timeRange]);

  const formatPace = (pace: number) => {
    const mins = Math.floor(pace);
    const secs = Math.round((pace - mins) * 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Calculate current period stats
  const currentStats = useMemo(() => {
    const totalDistance = currentPeriodWorkouts.reduce((sum, w) => sum + w.distance, 0);
    const totalDuration = currentPeriodWorkouts.reduce((sum, w) => sum + w.duration, 0);
    const avgPace = currentPeriodWorkouts.length > 0
      ? currentPeriodWorkouts.reduce((sum, w) => sum + w.avgPace, 0) / currentPeriodWorkouts.length
      : 0;
    const avgHR = currentPeriodWorkouts.length > 0
      ? Math.round(currentPeriodWorkouts.reduce((sum, w) => sum + w.avgHeartRate, 0) / currentPeriodWorkouts.length)
      : 0;

    return { totalDistance, totalDuration, avgPace, avgHR };
  }, [currentPeriodWorkouts]);

  // Calculate previous period stats
  const previousStats = useMemo(() => {
    const totalDistance = previousPeriodWorkouts.reduce((sum, w) => sum + w.distance, 0);
    const totalDuration = previousPeriodWorkouts.reduce((sum, w) => sum + w.duration, 0);
    const avgPace = previousPeriodWorkouts.length > 0
      ? previousPeriodWorkouts.reduce((sum, w) => sum + w.avgPace, 0) / previousPeriodWorkouts.length
      : 0;
    const avgHR = previousPeriodWorkouts.length > 0
      ? Math.round(previousPeriodWorkouts.reduce((sum, w) => sum + w.avgHeartRate, 0) / previousPeriodWorkouts.length)
      : 0;

    return { totalDistance, totalDuration, avgPace, avgHR };
  }, [previousPeriodWorkouts]);

  // Calculate percentage changes
  const changes = useMemo(() => {
    const distanceChange = previousStats.totalDistance > 0
      ? ((currentStats.totalDistance - previousStats.totalDistance) / previousStats.totalDistance) * 100
      : 0;
    const durationChange = previousStats.totalDuration > 0
      ? ((currentStats.totalDuration - previousStats.totalDuration) / previousStats.totalDuration) * 100
      : 0;
    const paceChange = previousStats.avgPace > 0 && currentStats.avgPace > 0
      ? ((previousStats.avgPace - currentStats.avgPace) / previousStats.avgPace) * 100
      : 0;
    const hrChange = previousStats.avgHR > 0 && currentStats.avgHR > 0
      ? ((currentStats.avgHR - previousStats.avgHR) / previousStats.avgHR) * 100
      : 0;

    return { distanceChange, durationChange, paceChange, hrChange };
  }, [currentStats, previousStats]);

  // AI-Powered Performance Insight
  const performanceInsight = useMemo(() => {
    if (currentPeriodWorkouts.length === 0) {
      return "Start your training to see performance insights.";
    }

    const comparisonLabel = getComparisonLabel();
    const paceImproved = changes.paceChange > 0;
    const hrImproved = changes.hrChange < 0;

    if (paceImproved && hrImproved) {
      return `Your pace is ${Math.abs(changes.paceChange).toFixed(1)}% faster than ${comparisonLabel} with a ${Math.abs(changes.hrChange).toFixed(0)}bpm lower average heart rate. You are becoming more efficient.`;
    } else if (paceImproved) {
      return `Your pace improved by ${Math.abs(changes.paceChange).toFixed(1)}% compared to ${comparisonLabel}, showing strong performance gains.`;
    } else if (hrImproved) {
      return `Your average heart rate decreased by ${Math.abs(changes.hrChange).toFixed(0)}bpm vs ${comparisonLabel}, indicating improved cardiovascular efficiency.`;
    } else {
      return `You maintained ${data?.weeklyDistance} km this period. Keep building your base for consistent progress.`;
    }
  }, [currentPeriodWorkouts, changes, currentStats, timeRange]);

  // Prepare weekly mileage chart with current and previous period overlay
  const weeklyMileageData = useMemo(() => {
    const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    return daysOfWeek.map((day, idx) => {
      const currentDayWorkouts = currentPeriodWorkouts.filter(w => new Date(w.date).getDay() === idx);
      const previousDayWorkouts = previousPeriodWorkouts.filter(w => new Date(w.date).getDay() === idx);

      const currentDistance = currentDayWorkouts.reduce((sum, w) => sum + w.distance, 0);
      const previousDistance = previousDayWorkouts.reduce((sum, w) => sum + w.distance, 0);

      return {
        id: `day-${idx}`,
        day,
        current: currentDistance,
        previous: previousDistance,
      };
    });
  }, [currentPeriodWorkouts, previousPeriodWorkouts]);

  // Recent workouts for comparison preview (always show latest 3)
  const recentWorkouts = workouts.slice(0, 3);

  return (
    <div className="min-h-screen bg-black text-white pb-24">
      {/* Header with Greeting */}
      <div className="px-4 pt-safe pt-8 pb-6">
        <div className="flex items-start justify-between mb-6">
          <div className="flex-1">
            <h1 className="text-3xl font-bold mb-1">
              {getGreeting()}, Ofir
            </h1>
            <p className="text-sm text-zinc-500">Performance Intelligence Platform</p>
          </div>
          <SettingsDialog />
        </div>

        {/* Time Range Selector - Pill Style */}
        <div className="flex gap-2">
          {[
            { value: 'this-week' as TimeRange, label: 'This Week' },
            { value: 'last-week' as TimeRange, label: 'Last Week' },
            { value: 'this-month' as TimeRange, label: 'This Month' },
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

      {/* AI-Powered Performance Insight */}
      {currentPeriodWorkouts.length > 0 && (
        <div className="px-4 mb-8">
          <Card className="p-5 bg-gradient-to-br from-cyan-500/20 via-purple-500/10 to-transparent border-cyan-500/30">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-cyan-500/20 flex items-center justify-center flex-shrink-0">
                <Sparkles className="w-5 h-5 text-cyan-400" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold mb-1 text-white">Performance Intelligence</h3>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  {performanceInsight}
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Enhanced Metrics with Change Indicators */}
      <div className="px-4 mb-8">
        <h2 className="text-sm font-semibold mb-4 text-zinc-400 uppercase tracking-wider">Overview</h2>
        <div className="grid grid-cols-2 gap-4">
          {/* Total Distance */}
          <Card className="p-4 bg-zinc-950 border-zinc-800">
            <div className="flex items-center gap-2 mb-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              <span className="text-xs text-zinc-500 uppercase tracking-wide">Distance</span>
            </div>
            <div className="mb-1">
              <span className="text-2xl font-bold text-white">
                {currentStats.totalDistance.toFixed(1)}
              </span>
              <span className="text-sm text-zinc-500 ml-1">km</span>
            </div>
            {previousStats.totalDistance > 0 && (
              <div className={`flex items-center gap-1 text-xs ${changes.distanceChange >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {changes.distanceChange >= 0 ? (
                  <TrendingUp className="w-3 h-3" />
                ) : (
                  <TrendingDown className="w-3 h-3" />
                )}
                <span>{Math.abs(changes.distanceChange).toFixed(1)}% vs {getComparisonLabel()}</span>
              </div>
            )}
          </Card>

          {/* Avg Pace */}
          <Card className="p-4 bg-zinc-950 border-zinc-800">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="w-4 h-4 text-purple-400" />
              <span className="text-xs text-zinc-500 uppercase tracking-wide">Avg Pace</span>
            </div>
            <div className="mb-1">
              <span className="text-2xl font-bold text-white">
                {currentStats.avgPace > 0 ? formatPace(currentStats.avgPace) : '-'}
              </span>
              <span className="text-sm text-zinc-500 ml-1">/km</span>
            </div>
            {previousStats.avgPace > 0 && currentStats.avgPace > 0 && (
              <div className={`flex items-center gap-1 text-xs ${changes.paceChange >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {changes.paceChange >= 0 ? (
                  <TrendingUp className="w-3 h-3" />
                ) : (
                  <TrendingDown className="w-3 h-3" />
                )}
                <span>{Math.abs(changes.paceChange).toFixed(1)}% vs {getComparisonLabel()}</span>
              </div>
            )}
          </Card>

          {/* Total Time */}
          <Card className="p-4 bg-zinc-950 border-zinc-800">
            <div className="flex items-center gap-2 mb-2">
              <Calendar className="w-4 h-4 text-lime-400" />
              <span className="text-xs text-zinc-500 uppercase tracking-wide">Total Time</span>
            </div>
            <div className="mb-1">
              <span className="text-2xl font-bold text-white">
                {currentStats.totalDuration}
              </span>
              <span className="text-sm text-zinc-500 ml-1">min</span>
            </div>
            {previousStats.totalDuration > 0 && (
              <div className={`flex items-center gap-1 text-xs ${changes.durationChange >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {changes.durationChange >= 0 ? (
                  <TrendingUp className="w-3 h-3" />
                ) : (
                  <TrendingDown className="w-3 h-3" />
                )}
                <span>{Math.abs(changes.durationChange).toFixed(1)}% vs {getComparisonLabel()}</span>
              </div>
            )}
          </Card>

          {/* Avg HR */}
          <Card className="p-4 bg-zinc-950 border-zinc-800">
            <div className="flex items-center gap-2 mb-2">
              <Heart className="w-4 h-4 text-red-400" />
              <span className="text-xs text-zinc-500 uppercase tracking-wide">Avg HR</span>
            </div>
            <div className="mb-1">
              <span className="text-2xl font-bold text-white">
                {currentStats.avgHR}
              </span>
              <span className="text-sm text-zinc-500 ml-1">bpm</span>
            </div>
            {previousStats.avgHR > 0 && currentStats.avgHR > 0 && (
              <div className={`flex items-center gap-1 text-xs ${changes.hrChange <= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {changes.hrChange <= 0 ? (
                  <TrendingDown className="w-3 h-3" />
                ) : (
                  <TrendingUp className="w-3 h-3" />
                )}
                <span>{Math.abs(changes.hrChange).toFixed(0)}bpm vs {getComparisonLabel()}</span>
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Quick Comparison - Enhanced Cards */}
      <div className="px-4 mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">Quick Comparison</h2>
            <p className="text-xs text-zinc-600 mt-0.5">Latest runs</p>
          </div>
          <Link
            to="/compare"
            className="flex items-center gap-1 text-sm font-semibold text-cyan-400 hover:text-cyan-300 transition-colors"
          >
            Compare More
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {recentWorkouts.map((workout, idx) => {
            const color = WORKOUT_COLORS[idx];
            return (
              <Link key={workout.id} to={`/workout/${workout.id}`}>
                <Card className={`p-4 bg-zinc-950 border-2 ${color.border} hover:bg-zinc-900/50 transition-all`}>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${color.bg.replace('/10', '')}`}></div>
                      <span className={`text-xs font-medium ${color.text}`}>
                        {color.name}
                      </span>
                    </div>
                    <span className="text-xs text-zinc-500">
                      {new Date(workout.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-white mb-3">{workout.title}</h3>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <div className="text-xs text-zinc-500 mb-1">Distance</div>
                      <div className={`text-sm font-semibold ${color.text}`}>{workout.distance.toFixed(1)} km</div>
                    </div>
                    <div>
                      <div className="text-xs text-zinc-500 mb-1">Pace</div>
                      <div className={`text-sm font-semibold ${color.text}`}>{formatPace(workout.avgPace)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-zinc-500 mb-1">HR</div>
                      <div className={`text-sm font-semibold ${color.text}`}>{workout.avgHeartRate} bpm</div>
                    </div>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>
      
      {/* Weekly Mileage with Previous Period Overlay */}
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
              <XAxis
                dataKey="day"
                stroke="#52525b"
                fontSize={11}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="#52525b"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                label={{ value: 'km', angle: -90, position: 'insideLeft', style: { fontSize: 10, fill: '#71717a' } }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#09090b',
                  border: '1px solid #27272a',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                labelStyle={{ color: '#a1a1aa', marginBottom: '4px' }}
                formatter={(value: number, name: string) => [
                  `${value.toFixed(1)} km`,
                  name === 'current' ? 'Current Period' : 'Previous Period'
                ]}
              />
              {/* Previous period - ghosted */}
              <Bar
                dataKey="previous"
                fill="#3f3f46"
                radius={[4, 4, 0, 0]}
                opacity={0.5}
              />
              {/* Current period - highlighted */}
              <Bar
                dataKey="current"
                fill="#06b6d4"
                radius={[4, 4, 0, 0]}
              />
              {/* Previous period line overlay */}
              <Line
                type="monotone"
                dataKey="previous"
                stroke="#71717a"
                strokeWidth={1}
                strokeDasharray="3 3"
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <BottomNav />
    </div>
  );
}