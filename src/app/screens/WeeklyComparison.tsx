import { useState } from 'react';
import { Calendar, TrendingUp, Activity, Clock, Mountain, Zap } from 'lucide-react';
import { BottomNav } from '../components/BottomNav';
import { Card } from '../components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { ViewToggle } from '../components/ViewToggle';
import { ComparisonMetricsTable } from '../components/ComparisonMetricsTable';
import { PaceTrendTable } from '../components/PaceTrendTable';
import { weeklyStats } from '../data/workouts';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, Legend, LineChart, Line } from 'recharts';

export function WeeklyComparison() {
  const [week1Index, setWeek1Index] = useState(0);
  const [week2Index, setWeek2Index] = useState(1);
  const [comparisonView, setComparisonView] = useState<'chart' | 'table'>('chart');
  const [trendView, setTrendView] = useState<'chart' | 'table'>('chart');

  const applyPreset = (preset: string) => {
    switch (preset) {
      case 'last-vs-previous':
        setWeek1Index(0);
        setWeek2Index(1);
        break;
      case 'this-vs-last-month':
        setWeek1Index(0);
        setWeek2Index(Math.min(3, weeklyStats.length - 1));
        break;
    }
  };
  
  const week1 = weeklyStats[week1Index];
  const week2 = weeklyStats[week2Index];
  
  const formatPace = (pace: number) => {
    const mins = Math.floor(pace);
    const secs = Math.round((pace - mins) * 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };
  
  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };
  
  const calculateChange = (current: number, previous: number, lowerIsBetter = false) => {
    const change = ((current - previous) / previous) * 100;
    return lowerIsBetter ? -change : change;
  };
  
  const comparisonData = [
    {
      id: 'distance',
      metric: 'Distance',
      week1: week1.totalDistance,
      week2: week2.totalDistance,
    },
    {
      id: 'duration',
      metric: 'Duration',
      week1: week1.totalDuration,
      week2: week2.totalDuration,
    },
    {
      id: 'workouts',
      metric: 'Workouts',
      week1: week1.workoutCount,
      week2: week2.workoutCount,
    },
    {
      id: 'elevation',
      metric: 'Elevation',
      week1: week1.totalElevation,
      week2: week2.totalElevation,
    },
  ];
  
  // Weekly trend data
  const trendData = weeklyStats.map((week, idx) => ({
    id: week.weekStart,
    week: formatDate(week.weekStart),
    distance: week.totalDistance,
    pace: week.avgPace,
    index: idx,
  })).reverse();
  
  return (
    <div className="min-h-screen bg-zinc-950 text-white pb-24">
      {/* Header */}
      <div className="px-4 pt-safe pt-8 pb-4">
        <div className="flex items-center gap-3 mb-2">
          <Calendar className="w-6 h-6 text-blue-400" />
          <h1 className="text-2xl font-bold">Weekly Analysis</h1>
        </div>
        <p className="text-zinc-400 text-sm">Compare training volume across weeks</p>
      </div>
      
      {/* Quick Presets */}
      <div className="px-4 mb-4">
        <div className="mb-2">
          <h3 className="text-sm font-semibold mb-1">Quick Presets</h3>
          <p className="text-xs text-zinc-400">Common comparison periods</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => applyPreset('last-vs-previous')}
            className="flex-1 px-3 py-2 bg-zinc-900 border border-zinc-800 rounded hover:border-blue-500/50 hover:bg-blue-500/5 transition-all text-xs"
          >
            <div className="flex items-center justify-center gap-1.5">
              <Zap className="w-3 h-3 text-blue-400" />
              <span>Last Week vs Previous</span>
            </div>
          </button>
          <button
            onClick={() => applyPreset('this-vs-last-month')}
            className="flex-1 px-3 py-2 bg-zinc-900 border border-zinc-800 rounded hover:border-purple-500/50 hover:bg-purple-500/5 transition-all text-xs"
          >
            <div className="flex items-center justify-center gap-1.5">
              <Zap className="w-3 h-3 text-purple-400" />
              <span>Recent vs 4 Weeks Ago</span>
            </div>
          </button>
        </div>
      </div>

      {/* Week Selectors */}
      <div className="px-4 mb-6">
        <div className="mb-2">
          <h3 className="text-sm font-semibold mb-1">Custom Selection</h3>
          <p className="text-xs text-zinc-400">Choose specific weeks to compare</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-blue-400 mb-2 block">Selected Period</label>
            <Select value={week1Index.toString()} onValueChange={(val) => setWeek1Index(parseInt(val))}>
              <SelectTrigger className="bg-zinc-900 border-2 border-blue-500/30 text-white hover:border-blue-500/50 transition-colors">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-zinc-900 border-zinc-800">
                {weeklyStats.map((week, idx) => (
                  <SelectItem key={idx} value={idx.toString()} className="text-white">
                    Week of {formatDate(week.weekStart)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs font-medium text-purple-400 mb-2 block">Comparison Period</label>
            <Select value={week2Index.toString()} onValueChange={(val) => setWeek2Index(parseInt(val))}>
              <SelectTrigger className="bg-zinc-900 border-2 border-purple-500/30 text-white hover:border-purple-500/50 transition-colors">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-zinc-900 border-zinc-800">
                {weeklyStats.map((week, idx) => (
                  <SelectItem key={idx} value={idx.toString()} className="text-white">
                    Week of {formatDate(week.weekStart)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
      
      {/* Summary Cards */}
      <div className="px-4 mb-6">
        <div className="mb-3">
          <h2 className="font-semibold text-lg">Overview</h2>
          <p className="text-xs text-zinc-400">Key metrics comparison</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Card className="p-4 bg-zinc-900/50 border-zinc-800">
            <div className="flex items-center gap-2 mb-2">
              <Activity className="w-4 h-4 text-blue-400" />
              <span className="text-xs text-zinc-400">Total Distance</span>
            </div>
            <div className="space-y-2">
              <div>
                <div className="text-xs font-medium text-blue-400">Selected Period</div>
                <div className="text-xl font-semibold text-white">{week1.totalDistance} km</div>
              </div>
              <div>
                <div className="text-xs font-medium text-purple-400">Comparison Period</div>
                <div className="text-xl font-semibold text-white">{week2.totalDistance} km</div>
              </div>
            </div>
            {week1.totalDistance !== week2.totalDistance && (
              <div className={`mt-2 text-xs font-medium ${
                week1.totalDistance > week2.totalDistance
                  ? 'text-emerald-400'
                  : 'text-red-400'
              }`}>
                {calculateChange(week1.totalDistance, week2.totalDistance).toFixed(1)}% change
              </div>
            )}
          </Card>
          
          <Card className="p-4 bg-zinc-900/50 border-zinc-800">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="w-4 h-4 text-orange-400" />
              <span className="text-xs text-zinc-400">Avg Pace</span>
            </div>
            <div className="space-y-2">
              <div>
                <div className="text-xs font-medium text-blue-400">Selected Period</div>
                <div className="text-xl font-semibold text-white">{formatPace(week1.avgPace)}</div>
              </div>
              <div>
                <div className="text-xs font-medium text-purple-400">Comparison Period</div>
                <div className="text-xl font-semibold text-white">{formatPace(week2.avgPace)}</div>
              </div>
            </div>
            {week1.avgPace !== week2.avgPace && (
              <div className={`mt-2 text-xs font-medium ${
                week1.avgPace < week2.avgPace
                  ? 'text-emerald-400'
                  : 'text-red-400'
              }`}>
                {calculateChange(week1.avgPace, week2.avgPace, true).toFixed(1)}% change
              </div>
            )}
          </Card>

          <Card className="p-4 bg-zinc-900/50 border-zinc-800">
            <div className="flex items-center gap-2 mb-2">
              <Clock className="w-4 h-4 text-emerald-400" />
              <span className="text-xs text-zinc-400">Total Time</span>
            </div>
            <div className="space-y-2">
              <div>
                <div className="text-xs font-medium text-blue-400">Selected Period</div>
                <div className="text-xl font-semibold text-white">{week1.totalDuration} min</div>
              </div>
              <div>
                <div className="text-xs font-medium text-purple-400">Comparison Period</div>
                <div className="text-xl font-semibold text-white">{week2.totalDuration} min</div>
              </div>
            </div>
            {week1.totalDuration !== week2.totalDuration && (
              <div className={`mt-2 text-xs font-medium ${
                week1.totalDuration > week2.totalDuration
                  ? 'text-emerald-400'
                  : 'text-red-400'
              }`}>
                {calculateChange(week1.totalDuration, week2.totalDuration).toFixed(1)}% change
              </div>
            )}
          </Card>

          <Card className="p-4 bg-zinc-900/50 border-zinc-800">
            <div className="flex items-center gap-2 mb-2">
              <Mountain className="w-4 h-4 text-yellow-400" />
              <span className="text-xs text-zinc-400">Elevation</span>
            </div>
            <div className="space-y-2">
              <div>
                <div className="text-xs font-medium text-blue-400">Selected Period</div>
                <div className="text-xl font-semibold text-white">{week1.totalElevation} m</div>
              </div>
              <div>
                <div className="text-xs font-medium text-purple-400">Comparison Period</div>
                <div className="text-xl font-semibold text-white">{week2.totalElevation} m</div>
              </div>
            </div>
            {week1.totalElevation !== week2.totalElevation && (
              <div className={`mt-2 text-xs font-medium ${
                week1.totalElevation > week2.totalElevation
                  ? 'text-emerald-400'
                  : 'text-red-400'
              }`}>
                {calculateChange(week1.totalElevation, week2.totalElevation).toFixed(1)}% change
              </div>
            )}
          </Card>
        </div>
      </div>
      
      {/* Comparison Chart */}
      <div className="px-4 mb-6">
        <div className="flex items-start justify-between mb-3">
          <div>
            <h2 className="font-semibold text-lg">Visual Comparison</h2>
            <p className="text-xs text-zinc-400">Side-by-side metrics analysis</p>
          </div>
          <ViewToggle view={comparisonView} onViewChange={setComparisonView} />
        </div>
        <Card className="p-4 bg-zinc-900/50 border-zinc-800">
          <div className={`transition-opacity duration-200 ${comparisonView === 'chart' ? 'opacity-100' : 'opacity-0 hidden'}`}>
            <ResponsiveContainer width="100%" height={240}>
            <BarChart data={comparisonData}>
              <XAxis
                dataKey="metric"
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
              />
              <YAxis
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#18181b',
                  border: '1px solid #27272a',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: '12px' }}
                formatter={(value) => value === 'week1'
                  ? `Selected: ${formatDate(week1.weekStart)}`
                  : `Comparison: ${formatDate(week2.weekStart)}`
                }
              />
              <Bar key="week1-bar" dataKey="week1" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              <Bar key="week2-bar" dataKey="week2" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          </div>
          <div className={`transition-opacity duration-200 ${comparisonView === 'table' ? 'opacity-100' : 'opacity-0 hidden'}`}>
            {comparisonView === 'table' && (
              <ComparisonMetricsTable
                data={comparisonData}
                columns={[`Week of ${formatDate(week1.weekStart)}`, `Week of ${formatDate(week2.weekStart)}`]}
                colors={[
                  { border: 'border-blue-500', text: 'text-blue-400', bg: 'bg-blue-500/10', stroke: '#3b82f6' },
                  { border: 'border-purple-500', text: 'text-purple-400', bg: 'bg-purple-500/10', stroke: '#8b5cf6' },
                ]}
              />
            )}
          </div>
        </Card>
      </div>

      {/* Trend Over Time */}
      <div className="px-4 mb-6">
        <div className="flex items-start justify-between mb-3">
          <div>
            <h2 className="font-semibold text-lg">Historical Trend</h2>
            <p className="text-xs text-zinc-400">Weekly volume progression over time</p>
          </div>
          <ViewToggle view={trendView} onViewChange={setTrendView} />
        </div>
        <Card className="p-4 bg-zinc-900/50 border-zinc-800">
          <div className={`transition-opacity duration-200 ${trendView === 'chart' ? 'opacity-100' : 'opacity-0 hidden'}`}>
            <ResponsiveContainer width="100%" height={200}>
            <LineChart data={trendData}>
              <XAxis
                dataKey="week"
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
              />
              <YAxis
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#18181b',
                  border: '1px solid #27272a',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
              <Line
                key="distance-line"
                type="monotone"
                dataKey="distance"
                stroke="#10b981"
                strokeWidth={2}
                dot={{ fill: '#10b981', r: 4 }}
                name="Distance (km)"
              />
            </LineChart>
          </ResponsiveContainer>
          </div>
          <div className={`transition-opacity duration-200 ${trendView === 'table' ? 'opacity-100' : 'opacity-0 hidden'}`}>
            {trendView === 'table' && (
              <PaceTrendTable
                data={trendData}
                formatPace={(pace) => {
                  const mins = Math.floor(pace);
                  const secs = Math.round((pace - mins) * 60);
                  return `${mins}:${secs.toString().padStart(2, '0')}`;
                }}
              />
            )}
          </div>
        </Card>
      </div>
      
      <BottomNav />
    </div>
  );
}
