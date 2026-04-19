import React, { useState, useMemo, useEffect } from 'react';
import { ArrowLeftRight, Activity, Heart, Timer, TrendingUp } from 'lucide-react';
import { useLocation } from 'react-router';
import { BottomNav } from '../components/BottomNav';
import { Card } from '../components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { WorkoutSelector } from '../components/WorkoutSelector';
import { PeriodSelector } from '../components/PeriodSelector';
import { ComparisonMetricCard } from '../components/ComparisonMetricCard';
import { InfoTip } from '../components/InfoTip';
import { ViewToggle } from '../components/ViewToggle';
import { InsightCard } from '../components/InsightCard';
import { workouts, Workout } from '../data/workouts';
import { LineChart, Line, XAxis, YAxis, ResponsiveContainer, Tooltip, Legend, BarChart, Bar } from 'recharts';

interface Period {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
}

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

export function WorkoutComparison() {
  const location = useLocation();
  const [selectionMode, setSelectionMode] = useState<'workouts' | 'periods'>('workouts');

  // Workouts mode state
  const [selectedWorkoutIds, setSelectedWorkoutIds] = useState<string[]>([workouts[0].id, workouts[1].id]);

  // Periods mode state
  const [periods, setPeriods] = useState<Period[]>([
    { id: '1', label: 'Period 1', startDate: '2026-04-01', endDate: '2026-04-07' },
    { id: '2', label: 'Period 2', startDate: '2026-04-08', endDate: '2026-04-14' },
  ]);

  // View toggle states
  const [paceProgressionView, setPaceProgressionView] = useState<'chart' | 'table'>('chart');
  const [segmentView, setSegmentView] = useState<'chart' | 'table'>('chart');

  // Initialize from location state if available
  useEffect(() => {
    if (location.state && (location.state as any).selectedWorkoutIds) {
      const ids = (location.state as any).selectedWorkoutIds as string[];
      if (ids.length > 0) {
        setSelectedWorkoutIds(ids);
      }
    }
  }, [location.state]);

  const formatPace = (pace: number) => {
    const mins = Math.floor(pace);
    const secs = Math.round((pace - mins) * 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleSelectWorkout = (id: string) => {
    if (selectedWorkoutIds.length < 8 && !selectedWorkoutIds.includes(id)) {
      setSelectedWorkoutIds([...selectedWorkoutIds, id]);
    }
  };

  const handleRemoveWorkout = (id: string) => {
    setSelectedWorkoutIds(selectedWorkoutIds.filter(wid => wid !== id));
  };

  const handleReorderWorkouts = (newIds: string[]) => {
    setSelectedWorkoutIds(newIds);
  };

  // Period handlers
  const handleAddPeriod = () => {
    const newId = (Math.max(0, ...periods.map(p => parseInt(p.id))) + 1).toString();
    setPeriods([...periods, {
      id: newId,
      label: `Period ${periods.length + 1}`,
      startDate: new Date().toISOString().split('T')[0],
      endDate: new Date().toISOString().split('T')[0],
    }]);
  };

  const handleRemovePeriod = (id: string) => {
    setPeriods(periods.filter(p => p.id !== id));
  };

  const handleUpdatePeriodLabel = (id: string, label: string) => {
    setPeriods(periods.map(p => p.id === id ? { ...p, label } : p));
  };

  const handleUpdatePeriodStartDate = (id: string, startDate: string) => {
    setPeriods(periods.map(p => p.id === id ? { ...p, startDate } : p));
  };

  const handleUpdatePeriodEndDate = (id: string, endDate: string) => {
    setPeriods(periods.map(p => p.id === id ? { ...p, endDate } : p));
  };

  // Aggregate workouts within a period into a "virtual workout"
  const aggregatePeriodWorkouts = (period: Period): Workout | null => {
    const periodWorkouts = workouts.filter(w => {
      const date = new Date(w.date);
      return date >= new Date(period.startDate) && date <= new Date(period.endDate);
    });

    if (periodWorkouts.length === 0) return null;

    // Calculate aggregated metrics
    const totalDistance = periodWorkouts.reduce((sum, w) => sum + w.distance, 0);
    const totalDuration = periodWorkouts.reduce((sum, w) => sum + w.duration, 0);
    const avgPace = periodWorkouts.reduce((sum, w) => sum + w.avgPace, 0) / periodWorkouts.length;
    const avgHeartRate = Math.round(periodWorkouts.reduce((sum, w) => sum + w.avgHeartRate, 0) / periodWorkouts.length);
    const totalCalories = periodWorkouts.reduce((sum, w) => sum + w.calories, 0);
    const totalElevation = periodWorkouts.reduce((sum, w) => sum + w.elevation, 0);

    // Create aggregated splits (average across all workouts in the period)
    const maxSplits = Math.max(...periodWorkouts.map(w => w.detailedSplits?.length || 0));
    const detailedSplits = Array.from({ length: maxSplits }, (_, i) => {
      const splitsAtIndex = periodWorkouts
        .map(w => w.detailedSplits?.[i])
        .filter(Boolean) as any[];

      if (splitsAtIndex.length === 0) return null;

      const avgPaceForSplit = splitsAtIndex.reduce((sum, s) => sum + s.pace, 0) / splitsAtIndex.length;
      const avgHRForSplit = Math.round(splitsAtIndex.reduce((sum, s) => sum + s.avgHeartRate, 0) / splitsAtIndex.length);

      return {
        splitType: splitsAtIndex[0].splitType,
        value: splitsAtIndex[0].value,
        label: splitsAtIndex[0].label,
        pace: avgPaceForSplit,
        avgHeartRate: avgHRForSplit,
      };
    }).filter(Boolean) as any[];

    // Create aggregated segments
    const segmentTypes = ['warmup', 'main', 'cooldown'];
    const segments = segmentTypes.map(type => {
      const segmentsOfType = periodWorkouts
        .map(w => w.segments.find(s => s.type === type))
        .filter(Boolean) as any[];

      if (segmentsOfType.length === 0) {
        return { type, distance: 0, avgPace: 0 };
      }

      return {
        type,
        distance: segmentsOfType.reduce((sum, s) => sum + s.distance, 0) / segmentsOfType.length,
        avgPace: segmentsOfType.reduce((sum, s) => sum + s.avgPace, 0) / segmentsOfType.length,
      };
    });

    // Create a virtual workout that matches the Workout interface
    return {
      id: `period-${period.id}`,
      title: period.label,
      date: period.startDate,
      type: 'easy' as const,
      distance: totalDistance,
      duration: totalDuration,
      avgPace,
      avgHeartRate,
      calories: totalCalories,
      elevation: totalElevation,
      splits: [],
      detailedSplits,
      splitType: detailedSplits[0]?.splitType || 'distance',
      segments,
      route: '',
      weather: { temp: 0, condition: '' },
    };
  };

  // Get selected workouts or aggregated periods
  const selectedWorkouts = useMemo(() => {
    if (selectionMode === 'workouts') {
      return selectedWorkoutIds
        .map(id => workouts.find(w => w.id === id))
        .filter(Boolean) as Workout[];
    } else {
      return periods
        .map(period => aggregatePeriodWorkouts(period))
        .filter(Boolean) as Workout[];
    }
  }, [selectionMode, selectedWorkoutIds, periods]);

  // Generate comparison insights
  const comparisonInsights = useMemo(() => {
    if (selectedWorkouts.length < 2) return [];

    const avgPace = selectedWorkouts.reduce((sum, w) => sum + w.avgPace, 0) / selectedWorkouts.length;
    const avgDistance = selectedWorkouts.reduce((sum, w) => sum + w.distance, 0) / selectedWorkouts.length;
    const fastestWorkout = selectedWorkouts.reduce((fastest, w) => w.avgPace < fastest.avgPace ? w : fastest);
    const longestWorkout = selectedWorkouts.reduce((longest, w) => w.distance > longest.distance ? w : longest);

    return [
      {
        text: `<span class="font-semibold text-white">${fastestWorkout.title}</span> had the fastest average pace at ${formatPace(fastestWorkout.avgPace)}`,
        isPositive: true,
      },
      {
        text: `<span class="font-semibold text-white">${longestWorkout.title}</span> covered the most distance with ${longestWorkout.distance.toFixed(1)} km`,
        isPositive: true,
      },
    ];
  }, [selectedWorkouts]);

  // Prepare multi-workout chart data based on actual splits
  const splitsChartData = useMemo(() => {
    if (selectedWorkouts.length === 0) return [];

    const maxSplits = Math.max(...selectedWorkouts.map(w => w.detailedSplits?.length || w.splits.length));

    return Array.from({ length: maxSplits }, (_, i) => {
      const dataPoint: any = {
        id: `split-${i}`,
        splitIndex: i + 1,
        splitNumber: i + 1,
      };

      selectedWorkouts.forEach((workout, idx) => {
        const split = workout.detailedSplits?.[i];
        if (split) {
          if (idx === 0) {
            dataPoint.splitType = split.splitType;
            dataPoint.splitValue = split.label;
          }
          dataPoint[`workout${idx}_pace`] = split.pace;
          dataPoint[`workout${idx}_hr`] = split.avgHeartRate;
          dataPoint[`workout${idx}_splitLabel`] = split.label;
          dataPoint[`workout${idx}_splitType`] = split.splitType;
        } else {
          dataPoint[`workout${idx}_pace`] = null;
          dataPoint[`workout${idx}_hr`] = null;
          dataPoint[`workout${idx}_splitLabel`] = null;
          dataPoint[`workout${idx}_splitType`] = null;
        }
      });

      return dataPoint;
    });
  }, [selectedWorkouts]);

  // Prepare segment comparison
  const segmentTypes = ['warmup', 'main', 'cooldown'];
  const segmentChartData = segmentTypes.map((type, i) => {
    const dataPoint: any = {
      id: `segment-${i}`,
      segment: type.charAt(0).toUpperCase() + type.slice(1)
    };
    selectedWorkouts.forEach((workout, idx) => {
      const segment = workout.segments.find(s => s.type === type);
      dataPoint[`workout${idx}`] = segment?.avgPace || 0;
    });
    return dataPoint;
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-white pb-24">
      {/* Header */}
      <div className="px-4 pt-safe pt-8 pb-4">
        <div className="flex items-center gap-3 mb-2">
          <ArrowLeftRight className="w-6 h-6 text-blue-400" />
          <h1 className="text-2xl font-bold">Compare</h1>
        </div>
        <p className="text-zinc-400 text-sm">
          {selectionMode === 'workouts'
            ? 'Analyze performance across individual workouts'
            : 'Compare training periods and track progress over time'}
        </p>
      </div>

      {/* Selection Mode Tabs */}
      <div className="px-4 mb-6">
        <Tabs value={selectionMode} onValueChange={(v) => setSelectionMode(v as any)} className="w-full">
          <TabsList className="grid w-full grid-cols-2 bg-zinc-900 border-2 border-zinc-800 p-1 mb-4">
            <TabsTrigger
              value="workouts"
              className="data-[state=active]:bg-blue-500 data-[state=active]:text-white transition-all duration-200"
            >
              By Workout
            </TabsTrigger>
            <TabsTrigger
              value="periods"
              className="data-[state=active]:bg-purple-500 data-[state=active]:text-white transition-all duration-200"
            >
              By Period
            </TabsTrigger>
          </TabsList>

          {/* Workout Selection */}
          <TabsContent value="workouts">
            <WorkoutSelector
              workouts={workouts}
              selectedIds={selectedWorkoutIds}
              onSelect={handleSelectWorkout}
              onRemove={handleRemoveWorkout}
              onReorder={handleReorderWorkouts}
              maxSelections={8}
              colors={WORKOUT_COLORS.map(c => c.border)}
            />
            {selectedWorkouts.length === 0 && (
              <InfoTip message="Select up to 8 workouts to compare their performance metrics side-by-side." />
            )}
          </TabsContent>

          {/* Period Selection */}
          <TabsContent value="periods">
            <PeriodSelector
              periods={periods}
              onAdd={handleAddPeriod}
              onRemove={handleRemovePeriod}
              onUpdateLabel={handleUpdatePeriodLabel}
              onUpdateStartDate={handleUpdatePeriodStartDate}
              onUpdateEndDate={handleUpdatePeriodEndDate}
              maxPeriods={8}
              colors={WORKOUT_COLORS.map(c => c.border)}
            />
            {periods.length === 0 && (
              <InfoTip message="Add up to 8 date ranges to compare training periods." />
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Unified Comparison Visualization */}
      {selectedWorkouts.length >= 2 && (
        <div className="px-4 space-y-6">
          {/* Comparison Insights */}
          <InsightCard insights={comparisonInsights} />

          {/* Overview Cards */}
          <div>
            <div className="mb-3">
              <h2 className="font-semibold text-lg">Overview</h2>
              <p className="text-xs text-zinc-400">Core performance metrics</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <ComparisonMetricCard
                icon={Activity}
                label="Distance"
                iconColor="text-blue-400"
                workoutValues={selectedWorkouts.map((w, idx) => ({
                  label: w.title,
                  value: `${w.distance.toFixed(1)} km`,
                  color: WORKOUT_COLORS[idx].text,
                }))}
              />
              <ComparisonMetricCard
                icon={TrendingUp}
                label="Avg Pace"
                iconColor="text-orange-400"
                workoutValues={selectedWorkouts.map((w, idx) => ({
                  label: w.title,
                  value: formatPace(w.avgPace),
                  color: WORKOUT_COLORS[idx].text,
                }))}
              />
              <ComparisonMetricCard
                icon={Timer}
                label="Duration"
                iconColor="text-purple-400"
                workoutValues={selectedWorkouts.map((w, idx) => ({
                  label: w.title,
                  value: `${w.duration} min`,
                  color: WORKOUT_COLORS[idx].text,
                }))}
              />
              <ComparisonMetricCard
                icon={Heart}
                label="Heart Rate"
                iconColor="text-red-400"
                workoutValues={selectedWorkouts.map((w, idx) => ({
                  label: w.title,
                  value: `${w.avgHeartRate} bpm`,
                  color: WORKOUT_COLORS[idx].text,
                }))}
              />
            </div>
          </div>

          {/* Splits & Progression */}
          <div>
            <div className="mb-3">
              <h2 className="font-semibold text-lg">Splits & Progression</h2>
              <p className="text-xs text-zinc-400">Split-by-split performance comparison</p>
            </div>

            <Card className="p-4 bg-zinc-900/50 border-zinc-800 mb-3">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="font-semibold mb-1">Pace Progression</h3>
                  <p className="text-xs text-zinc-400">Split-by-split pace with heart rate data</p>
                </div>
                <ViewToggle view={paceProgressionView} onViewChange={setPaceProgressionView} />
              </div>

              <div className={`transition-opacity duration-200 ${paceProgressionView === 'chart' ? 'opacity-100' : 'opacity-0 hidden'}`}>
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={splitsChartData}>
                    <XAxis
                      dataKey="splitNumber"
                      stroke="#71717a"
                      fontSize={11}
                      tickLine={false}
                      label={{ value: 'Split #', position: 'insideBottom', offset: -5, style: { fontSize: 10, fill: '#71717a' } }}
                    />
                    <YAxis
                      stroke="#71717a"
                      fontSize={11}
                      tickLine={false}
                      tickFormatter={(value) => formatPace(value)}
                      domain={['dataMin - 0.3', 'dataMax + 0.3']}
                      label={{ value: 'Pace (min/km)', angle: -90, position: 'insideLeft', style: { fontSize: 10, fill: '#71717a' } }}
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
                        if (!active || !payload || payload.length === 0) return null;
                        const data = payload[0].payload;

                        return (
                          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-3 shadow-lg">
                            <div className="font-semibold text-white mb-2 text-sm">
                              Split {data.splitNumber}
                              {data.splitValue && <span className="text-zinc-400 ml-2">({data.splitValue})</span>}
                            </div>
                            <div className="space-y-1">
                              {payload.map((entry: any, idx: number) => {
                                const workoutIdx = parseInt(entry.dataKey.match(/workout(\d+)/)?.[1] || '0');
                                const workout = selectedWorkouts[workoutIdx];
                                const hrValue = data[`workout${workoutIdx}_hr`];
                                const splitLabel = data[`workout${workoutIdx}_splitLabel`];

                                if (entry.value === null) return null;

                                return (
                                  <div key={idx} className="text-xs">
                                    <div className="flex items-center gap-2 mb-1">
                                      <div className={`w-2 h-2 rounded-full`} style={{ backgroundColor: entry.color }}></div>
                                      <span className="font-medium text-white">{workout?.title}</span>
                                    </div>
                                    {splitLabel && splitLabel !== data.splitValue && (
                                      <div className="text-zinc-400 ml-4">Split: {splitLabel}</div>
                                    )}
                                    <div className="text-white ml-4">Pace: {formatPace(entry.value)}</div>
                                    {hrValue && (
                                      <div className="text-zinc-400 ml-4">Avg HR: {hrValue} bpm</div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: '11px' }}
                      formatter={(value, entry, index) => selectedWorkouts[index]?.title || value}
                    />
                    {selectedWorkouts.map((workout, idx) => (
                      <Line
                        key={`line-${workout.id}`}
                        type="monotone"
                        dataKey={`workout${idx}_pace`}
                        stroke={WORKOUT_COLORS[idx].stroke}
                        strokeWidth={2}
                        dot={{ r: 3 }}
                        connectNulls
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className={`transition-opacity duration-200 ${paceProgressionView === 'table' ? 'opacity-100' : 'opacity-0 hidden'}`}>
                {paceProgressionView === 'table' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-zinc-800">
                          <th className="text-center py-2 px-2 text-xs font-medium text-zinc-400 w-8">#</th>
                          <th className="text-left py-2 px-3 text-xs font-medium text-zinc-400">Type</th>
                          <th className="text-left py-2 px-3 text-xs font-medium text-zinc-400">Value</th>
                          {selectedWorkouts.map((workout, idx) => (
                            <th key={idx} colSpan={2} className="text-center py-2 px-3 border-l border-zinc-800/50">
                              <div className="flex items-center justify-center gap-2">
                                <div className={`w-2 h-2 rounded-full ${WORKOUT_COLORS[idx].bg.replace('/10', '')}`}></div>
                                <span className={`text-xs font-medium ${WORKOUT_COLORS[idx].text}`}>
                                  {workout.title}
                                </span>
                              </div>
                            </th>
                          ))}
                        </tr>
                        <tr className="border-b border-zinc-800">
                          <th className="text-center py-2 px-2 text-xs font-medium text-zinc-400"></th>
                          <th className="text-left py-2 px-3 text-xs font-medium text-zinc-400"></th>
                          <th className="text-left py-2 px-3 text-xs font-medium text-zinc-400"></th>
                          {selectedWorkouts.map((_, idx) => (
                            <React.Fragment key={idx}>
                              <th className="text-right py-2 px-2 text-[10px] text-zinc-500 border-l border-zinc-800/50">Pace</th>
                              <th className="text-right py-2 px-2 text-[10px] text-zinc-500">Avg HR</th>
                            </React.Fragment>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {splitsChartData.map((row) => {
                          let splitTypeDisplay = '';
                          let splitValueDisplay = '';
                          for (let idx = 0; idx < selectedWorkouts.length; idx++) {
                            const splitType = row[`workout${idx}_splitType`];
                            const splitLabel = row[`workout${idx}_splitLabel`];
                            if (splitType && splitLabel) {
                              splitTypeDisplay = splitType === 'distance' ? 'Distance' : 'Time';
                              splitValueDisplay = splitLabel;
                              break;
                            }
                          }

                          return (
                            <tr key={row.id} className="border-b border-zinc-800/50 hover:bg-zinc-800/30">
                              <td className="py-2 px-2 text-center font-mono text-zinc-400 text-xs">{row.splitNumber}</td>
                              <td className="py-2 px-3 text-xs text-zinc-400">{splitTypeDisplay}</td>
                              <td className="py-2 px-3 font-mono text-zinc-400 text-xs">{splitValueDisplay}</td>
                              {selectedWorkouts.map((_, idx) => (
                                <React.Fragment key={idx}>
                                  <td className={`py-2 px-2 text-right font-mono ${WORKOUT_COLORS[idx].text} border-l border-zinc-800/50`}>
                                    {row[`workout${idx}_pace`] ? formatPace(row[`workout${idx}_pace`]) : '—'}
                                  </td>
                                  <td className={`py-2 px-2 text-right font-mono text-xs text-zinc-400`}>
                                    {row[`workout${idx}_hr`] || '—'}
                                  </td>
                                </React.Fragment>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </Card>

            {/* Segment Breakdown */}
            <Card className="p-4 bg-zinc-900/50 border-zinc-800">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="font-semibold mb-1">Segment Breakdown</h3>
                  <p className="text-xs text-zinc-400">Average pace by workout phase</p>
                </div>
                <ViewToggle view={segmentView} onViewChange={setSegmentView} />
              </div>

              <div className={`transition-opacity duration-200 ${segmentView === 'chart' ? 'opacity-100' : 'opacity-0 hidden'}`}>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={segmentChartData}>
                    <XAxis
                      dataKey="segment"
                      stroke="#71717a"
                      fontSize={11}
                      tickLine={false}
                    />
                    <YAxis
                      stroke="#71717a"
                      fontSize={11}
                      tickLine={false}
                      tickFormatter={(value) => formatPace(value)}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#18181b',
                        border: '1px solid #27272a',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      formatter={(value: number) => formatPace(value)}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: '11px' }}
                      formatter={(value, entry, index) => selectedWorkouts[index]?.title || value}
                    />
                    {selectedWorkouts.map((workout, idx) => (
                      <Bar
                        key={`bar-${workout.id}`}
                        dataKey={`workout${idx}`}
                        fill={WORKOUT_COLORS[idx].stroke}
                        radius={[4, 4, 0, 0]}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className={`transition-opacity duration-200 ${segmentView === 'table' ? 'opacity-100' : 'opacity-0 hidden'}`}>
                {segmentView === 'table' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-zinc-800">
                          <th className="text-left py-2 px-3 text-xs font-medium text-zinc-400">Segment</th>
                          {selectedWorkouts.map((workout, idx) => (
                            <th key={idx} className="text-right py-2 px-3">
                              <div className="flex items-center justify-end gap-2">
                                <div className={`w-2 h-2 rounded-full ${WORKOUT_COLORS[idx].bg.replace('/10', '')}`}></div>
                                <span className={`text-xs font-medium ${WORKOUT_COLORS[idx].text}`}>
                                  {workout.title}
                                </span>
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {segmentChartData.map((row) => (
                          <tr key={row.id} className="border-b border-zinc-800/50 hover:bg-zinc-800/30">
                            <td className="py-2 px-3 text-zinc-400">{row.segment}</td>
                            {selectedWorkouts.map((_, idx) => (
                              <td key={idx} className={`py-2 px-3 text-right font-mono ${WORKOUT_COLORS[idx].text}`}>
                                {row[`workout${idx}`] ? formatPace(row[`workout${idx}`]) : '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}

      {selectedWorkouts.length < 2 && (
        <div className="px-4">
          <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
            <p className="text-zinc-400">
              {selectionMode === 'workouts'
                ? 'Select at least 2 workouts to compare'
                : 'Add at least 2 periods to compare'}
            </p>
          </Card>
        </div>
      )}

      <BottomNav />
    </div>
  );
}
