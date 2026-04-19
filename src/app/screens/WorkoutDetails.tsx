import { useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import { ArrowLeft, Activity, Heart, Clock, TrendingUp, Mountain, Flame } from 'lucide-react';
import { Card } from '../components/ui/card';
import { MetricCard } from '../components/MetricCard';
import { ViewToggle } from '../components/ViewToggle';
import { WorkoutSplitsTable } from '../components/WorkoutSplitsTable';
import { WorkoutSegmentsTable } from '../components/WorkoutSegmentsTable';
import { workouts } from '../data/workouts';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, LineChart, Line } from 'recharts';

export function WorkoutDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const workout = workouts.find(w => w.id === id);
  const [splitsView, setSplitsView] = useState<'chart' | 'table'>('chart');
  const [segmentView, setSegmentView] = useState<'chart' | 'table'>('chart');

  if (!workout) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">
        <p>Workout not found</p>
      </div>
    );
  }
  
  const formatPace = (pace: number) => {
    const mins = Math.floor(pace);
    const secs = Math.round((pace - mins) * 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };
  
  const splitsData = workout.splits.map((pace, idx) => ({
    id: `split-${idx}`,
    km: `${idx + 1}`,
    pace: pace,
  }));

  const segmentData = workout.segments.map((segment, idx) => ({
    id: `segment-${segment.type}-${idx}`,
    type: segment.type.charAt(0).toUpperCase() + segment.type.slice(1),
    distance: segment.distance,
    pace: segment.avgPace,
    heartRate: segment.avgHeartRate,
  }));
  
  return (
    <div className="min-h-screen bg-zinc-950 text-white pb-8">
      {/* Header */}
      <div className="px-4 pt-safe pt-6 pb-6">
        <button 
          onClick={() => navigate('/')}
          className="flex items-center gap-2 text-zinc-400 hover:text-white transition-colors mb-4"
        >
          <ArrowLeft className="w-5 h-5" />
          <span className="text-sm">Back</span>
        </button>
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-3xl font-bold mb-2">{workout.title}</h1>
            <p className="text-zinc-400 text-sm">
              {new Date(workout.date).toLocaleDateString('en-US', { 
                weekday: 'long',
                month: 'long', 
                day: 'numeric',
                year: 'numeric'
              })}
            </p>
          </div>
          <span className={`text-xs px-3 py-1.5 rounded font-medium ${
            workout.type === 'tempo' ? 'bg-orange-500/10 text-orange-400' :
            workout.type === 'interval' ? 'bg-red-500/10 text-red-400' :
            workout.type === 'long' ? 'bg-purple-500/10 text-purple-400' :
            'bg-blue-500/10 text-blue-400'
          }`}>
            {workout.type}
          </span>
        </div>
      </div>
      
      {/* Key Metrics */}
      <div className="px-4 mb-6">
        <h2 className="font-semibold mb-3">Overview</h2>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <MetricCard
            icon={Activity}
            label="Distance"
            value={workout.distance.toFixed(1)}
            unit="km"
            compact
          />
          <MetricCard
            icon={TrendingUp}
            label="Avg Pace"
            value={formatPace(workout.avgPace)}
            unit="/km"
            compact
          />
        </div>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <MetricCard
            icon={Clock}
            label="Duration"
            value={workout.duration.toString()}
            unit="min"
            compact
          />
          <MetricCard
            icon={Heart}
            label="Avg Heart Rate"
            value={workout.avgHeartRate.toString()}
            unit="bpm"
            compact
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <MetricCard
            icon={Flame}
            label="Calories"
            value={workout.calories.toString()}
            unit="kcal"
            compact
          />
          <MetricCard
            icon={Mountain}
            label="Elevation"
            value={workout.elevation.toString()}
            unit="m"
            compact
          />
        </div>
      </div>
      
      {/* Splits Chart */}
      <div className="px-4 mb-6">
        <Card className="p-4 bg-zinc-900/50 border-zinc-800">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h3 className="font-semibold mb-1">Kilometer Splits</h3>
              <p className="text-xs text-zinc-400">Pace consistency throughout the run</p>
            </div>
            <ViewToggle view={splitsView} onViewChange={setSplitsView} />
          </div>
          <div className={`transition-opacity duration-200 ${splitsView === 'chart' ? 'opacity-100' : 'opacity-0 hidden'}`}>
            <ResponsiveContainer width="100%" height={200}>
            <LineChart data={splitsData}>
              <XAxis 
                dataKey="km" 
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                label={{ value: 'Kilometer', position: 'insideBottom', offset: -5, fontSize: 11, fill: '#71717a' }}
              />
              <YAxis 
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                domain={['dataMin - 0.3', 'dataMax + 0.3']}
                tickFormatter={(value) => formatPace(value)}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#18181b',
                  border: '1px solid #27272a',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                formatter={(value: number) => [formatPace(value), 'Pace']}
              />
              <Line
                key="pace-line"
                type="monotone"
                dataKey="pace"
                stroke="#3b82f6"
                strokeWidth={2}
                dot={{ fill: '#3b82f6', r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
          </div>
          <div className={`transition-opacity duration-200 ${splitsView === 'table' ? 'opacity-100' : 'opacity-0 hidden'}`}>
            {splitsView === 'table' && (
              <WorkoutSplitsTable data={splitsData} formatPace={formatPace} />
            )}
          </div>
        </Card>
      </div>
      
      {/* Segment Breakdown */}
      <div className="px-4 mb-6">
        <h2 className="font-semibold mb-3">Segment Breakdown</h2>
        <div className="space-y-3">
          {workout.segments.map((segment, idx) => (
            <Card key={idx} className="p-4 bg-zinc-900/50 border-zinc-800">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-medium capitalize">{segment.type}</h3>
                <span className={`text-xs px-2 py-1 rounded ${
                  segment.type === 'warmup' ? 'bg-blue-500/10 text-blue-400' :
                  segment.type === 'main' ? 'bg-orange-500/10 text-orange-400' :
                  'bg-purple-500/10 text-purple-400'
                }`}>
                  {segment.distance.toFixed(1)} km
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <div className="text-xs text-zinc-500 mb-1">Pace</div>
                  <div className="text-sm font-medium">{formatPace(segment.avgPace)}</div>
                </div>
                <div>
                  <div className="text-xs text-zinc-500 mb-1">Duration</div>
                  <div className="text-sm font-medium">{segment.duration} min</div>
                </div>
                <div>
                  <div className="text-xs text-zinc-500 mb-1">Avg HR</div>
                  <div className="text-sm font-medium">{segment.avgHeartRate} bpm</div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>
      
      {/* Segment Comparison Chart */}
      <div className="px-4 mb-6">
        <Card className="p-4 bg-zinc-900/50 border-zinc-800">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h3 className="font-semibold mb-1">Segment Performance</h3>
              <p className="text-xs text-zinc-400">Pace and heart rate by segment</p>
            </div>
            <ViewToggle view={segmentView} onViewChange={setSegmentView} />
          </div>
          <div className={`transition-opacity duration-200 ${segmentView === 'chart' ? 'opacity-100' : 'opacity-0 hidden'}`}>
            <ResponsiveContainer width="100%" height={220}>
            <BarChart data={segmentData}>
              <XAxis 
                dataKey="type" 
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
              />
              <YAxis 
                yAxisId="left"
                stroke="#71717a"
                fontSize={11}
                tickLine={false}
                tickFormatter={(value) => formatPace(value)}
              />
              <YAxis 
                yAxisId="right"
                orientation="right"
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
                formatter={(value: number, name: string) => {
                  if (name === 'pace') return [formatPace(value), 'Pace'];
                  return [value, 'Heart Rate'];
                }}
              />
              <Bar key="pace-bar" yAxisId="left" dataKey="pace" fill="#3b82f6" radius={[4, 4, 0, 0]} name="Pace" />
              <Bar key="hr-bar" yAxisId="right" dataKey="heartRate" fill="#ef4444" radius={[4, 4, 0, 0]} name="Heart Rate" />
            </BarChart>
          </ResponsiveContainer>
          </div>
          <div className={`transition-opacity duration-200 ${segmentView === 'table' ? 'opacity-100' : 'opacity-0 hidden'}`}>
            {segmentView === 'table' && (
              <WorkoutSegmentsTable data={segmentData} formatPace={formatPace} />
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
