import { useEffect, useMemo, useState } from 'react';
import { Calendar, TrendingUp, Activity, Clock, Zap, Heart } from 'lucide-react';
import { BottomNav } from '../components/BottomNav';
import { Card } from '../components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../components/ui/select';
import { ViewToggle } from '../components/ViewToggle';
import { ComparisonMetricsTable } from '../components/ComparisonMetricsTable';
import { PaceTrendTable } from '../components/PaceTrendTable';
import { InsightCard } from '../components/InsightCard';
import { ChartLegendList } from '../components/ChartLegendList';
import { DEFAULT_CHART_MARGIN } from '../components/chartDefaults';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, LineChart, Line } from 'recharts';
import type {
  WeeklyComparisonPeriodRequestDto,
  WeeklyComparisonResponseDto,
  WeeklyComparisonPeriodSummaryDto,
  WorkoutSummaryListItemDto,
} from '../api/contracts';
import { compareWeekly, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
import { formatDurationHms } from '../utils/formatters';

type WeekOption = WeeklyComparisonPeriodRequestDto & {
  id: string;
};

type WeeklyComparisonPanelProps = {
  embedded?: boolean;
};

const COMPARISON_COLORS = [
  { border: 'border-blue-500', text: 'text-blue-400', bg: 'bg-blue-500/10', stroke: '#3b82f6' },
  { border: 'border-purple-500', text: 'text-purple-400', bg: 'bg-purple-500/10', stroke: '#8b5cf6' },
];

function parseWorkoutDate(dateValue: string) {
  if (!dateValue) {
    return null;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    const [year, month, day] = dateValue.split('-').map((part) => Number.parseInt(part, 10));
    return new Date(year, (month ?? 1) - 1, day ?? 1);
  }

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateValue)) {
    const [day, month, year] = dateValue.split('/').map((part) => Number.parseInt(part, 10));
    return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  }

  const fallback = new Date(dateValue);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function normalizeDate(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfWeek(dateValue: string | Date) {
  const baseDate = typeof dateValue === 'string' ? parseWorkoutDate(dateValue) : normalizeDate(dateValue);
  if (!baseDate) {
    return null;
  }

  const date = normalizeDate(baseDate);
  date.setDate(date.getDate() - date.getDay());
  return date;
}

function endOfWeek(dateValue: string | Date) {
  const start = startOfWeek(dateValue);
  if (!start) {
    return null;
  }

  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return end;
}

function toIsoDate(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDayLabel(dateValue: string) {
  const date = parseWorkoutDate(dateValue);
  if (!date) {
    return dateValue;
  }

  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function buildWeekOptions(workouts: WorkoutSummaryListItemDto[]) {
  const workoutWeekStarts = workouts
    .map((workout) => startOfWeek(workout.activityDate || workout.date))
    .filter((value): value is Date => value !== null)
    .sort((left, right) => left.getTime() - right.getTime());

  const currentWeekStart = startOfWeek(new Date());
  if (!currentWeekStart) {
    return [];
  }

  const firstWeekStart = workoutWeekStarts[0] ?? currentWeekStart;
  const weeks: WeekOption[] = [];

  for (let cursor = normalizeDate(firstWeekStart); cursor.getTime() <= currentWeekStart.getTime(); cursor.setDate(cursor.getDate() + 7)) {
    const start = normalizeDate(cursor);
    const end = endOfWeek(start);
    if (!end) {
      continue;
    }

    const id = toIsoDate(start);
    weeks.push({
      id,
      label: `Week of ${formatDayLabel(id)}`,
      dateFrom: id,
      dateTo: toIsoDate(end),
    });
  }

  return weeks.sort((left, right) => right.dateFrom.localeCompare(left.dateFrom));
}

function formatPace(paceSeconds: number) {
  if (!Number.isFinite(paceSeconds) || paceSeconds <= 0) {
    return '—';
  }

  const rounded = Math.round(paceSeconds);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function formatPaceLabel(paceValue: string) {
  return paceValue?.trim() ? paceValue : '—';
}

function parsePaceValue(paceValue: string) {
  const parts = paceValue.split(':');
  const minutes = Number.parseInt(parts[0] ?? '0', 10);
  const seconds = Number.parseInt(parts[1] ?? '0', 10);

  if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) {
    return 0;
  }

  return (minutes * 60) + seconds;
}

function calculateChange(current: number, previous: number, lowerIsBetter = false) {
  if (!Number.isFinite(previous) || previous === 0) {
    return 0;
  }

  const change = ((current - previous) / previous) * 100;
  return lowerIsBetter ? -change : change;
}

function formatDistanceValue(distanceKm: number) {
  return Number.isFinite(distanceKm) ? `${String(distanceKm)} km` : '0 km';
}

function formatAvgHeartRate(avgHr: number) {
  return avgHr > 0 ? `${avgHr} bpm` : '—';
}

function mergeWeekSummaries(
  weekOptions: WeekOption[],
  comparisonResponse: WeeklyComparisonResponseDto | null,
): WeeklyComparisonPeriodSummaryDto[] {
  const summariesById = new Map(
    (comparisonResponse?.periods ?? []).map((period) => [`${period.dateFrom}:${period.dateTo}`, period]),
  );

  return weekOptions.map((week) => {
    const existing = summariesById.get(`${week.dateFrom}:${week.dateTo}`);
    if (existing) {
      return existing;
    }

    return {
      label: week.label,
      dateFrom: week.dateFrom,
      dateTo: week.dateTo,
      totalDistanceKm: 0,
      totalTimeSeconds: 0,
      totalTimeMinutes: 0,
      workoutCount: 0,
      avgHr: 0,
      avgPace: '',
      distanceDeltaPct: 0,
      durationDeltaPct: 0,
      paceImprovementPct: 0,
    };
  });
}

export function WeeklyComparisonPanel({ embedded = false }: WeeklyComparisonPanelProps) {
  const { athleteEmail } = useSession();
  const [workouts, setWorkouts] = useState<WorkoutSummaryListItemDto[]>([]);
  const [comparisonResponse, setComparisonResponse] = useState<WeeklyComparisonResponseDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [week1Index, setWeek1Index] = useState(0);
  const [week2Index, setWeek2Index] = useState(1);
  const [comparisonView, setComparisonView] = useState<'chart' | 'table'>('chart');
  const [trendView, setTrendView] = useState<'chart' | 'table'>('chart');

  useEffect(() => {
    setWorkouts([]);
    setComparisonResponse(null);
    setError('');
  }, [athleteEmail]);

  useEffect(() => {
    if (!athleteEmail) {
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const workoutResponse = await fetchWorkouts({ athleteEmail });
        if (cancelled) {
          return;
        }

        setWorkouts(workoutResponse.items);
        const weekOptions = buildWeekOptions(workoutResponse.items);
        if (weekOptions.length >= 2) {
          const response = await compareWeekly(athleteEmail, weekOptions);
          if (!cancelled) {
            setComparisonResponse(response);
          }
        } else if (!cancelled) {
          setComparisonResponse(null);
        }
      } catch (nextError) {
        if (!cancelled) {
          setError(toApiError(nextError).message);
          setComparisonResponse(null);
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
  }, [athleteEmail]);

  const weekOptions = useMemo(() => buildWeekOptions(workouts), [workouts]);
  const periods = useMemo(
    () => mergeWeekSummaries(weekOptions, comparisonResponse),
    [comparisonResponse, weekOptions],
  );

  useEffect(() => {
    if (weekOptions.length >= 2) {
      setWeek1Index((current) => Math.min(current, weekOptions.length - 1));
      setWeek2Index((current) => {
        const next = Math.min(current, weekOptions.length - 1);
        return next === 0 && weekOptions.length > 1 ? 1 : next;
      });
      return;
    }

    setWeek1Index(0);
    setWeek2Index(1);
  }, [weekOptions]);

  const week1 = periods[week1Index];
  const week2 = periods[week2Index];

  const applyPreset = (preset: string) => {
    switch (preset) {
      case 'last-vs-previous':
        setWeek1Index(0);
        setWeek2Index(Math.min(1, Math.max(weekOptions.length - 1, 1)));
        break;
      case 'this-vs-last-month':
        setWeek1Index(0);
        setWeek2Index(Math.min(3, Math.max(weekOptions.length - 1, 1)));
        break;
      default:
        break;
    }
  };

  const comparisonData = useMemo(() => {
    if (!week1 || !week2) {
      return [];
    }

    return [
      {
        id: 'distance',
        metric: 'Distance',
        period1: formatDistanceValue(week1.totalDistanceKm),
        period2: formatDistanceValue(week2.totalDistanceKm),
        chart1: week1.totalDistanceKm,
        chart2: week2.totalDistanceKm,
      },
      {
        id: 'duration',
        metric: 'Duration',
        period1: formatDurationHms(week1.totalTimeSeconds),
        period2: formatDurationHms(week2.totalTimeSeconds),
        chart1: week1.totalTimeMinutes,
        chart2: week2.totalTimeMinutes,
      },
      {
        id: 'workouts',
        metric: 'Workouts',
        period1: `${week1.workoutCount}`,
        period2: `${week2.workoutCount}`,
        chart1: week1.workoutCount,
        chart2: week2.workoutCount,
      },
      {
        id: 'heart-rate',
        metric: 'Avg HR',
        period1: formatAvgHeartRate(week1.avgHr),
        period2: formatAvgHeartRate(week2.avgHr),
        chart1: week1.avgHr,
        chart2: week2.avgHr,
      },
    ];
  }, [week1, week2]);

  const trendData = useMemo(() => {
    return periods
      .slice()
      .reverse()
      .map((point) => ({
        id: `${point.dateFrom}:${point.dateTo}`,
        date: point.label,
        distance: point.totalDistanceKm,
        pace: parsePaceValue(point.avgPace),
      }));
  }, [periods]);

  const comparisonLegendItems = useMemo(() => {
    if (!week1 || !week2) {
      return [];
    }

    return [
      { id: week1.dateFrom, label: week1.label, color: COMPARISON_COLORS[0].stroke },
      { id: week2.dateFrom, label: week2.label, color: COMPARISON_COLORS[1].stroke },
    ];
  }, [week1, week2]);

  const trendLegendItems = useMemo(() => {
    return [
      { id: 'trend-distance', label: 'Distance (km)', color: '#10b981' },
      { id: 'trend-pace', label: 'Pace (sec/km)', color: '#06b6d4' },
    ];
  }, []);

  if (!athleteEmail) {
    return (
      <div className={`${embedded ? 'px-0' : 'min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6'}`}>
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full">
          <h1 className="text-xl font-semibold mb-2">Missing athlete context</h1>
          <p className="text-sm text-zinc-400">Log in again before loading weekly analysis.</p>
        </Card>
      </div>
    );
  }

  const content = (
    <>
      <div className={embedded ? 'mb-4' : 'px-4 pt-safe pt-8 pb-4'}>
        <div className="flex items-center gap-3 mb-2">
          <Calendar className="w-6 h-6 text-blue-400" />
          <h1 className="text-2xl font-bold">Weekly analysis</h1>
        </div>
        <p className="text-zinc-400 text-sm">Compare completed running workouts by Sunday-Saturday calendar week</p>
      </div>

      <div className={embedded ? 'mb-4' : 'px-4 mb-4'}>
        <div className="mb-2">
          <h3 className="text-sm font-semibold mb-1">Quick presets</h3>
          <p className="text-xs text-zinc-400">Common calendar week comparisons from completed runs</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => applyPreset('last-vs-previous')}
            disabled={weekOptions.length < 2}
            className="flex-1 px-3 py-2 bg-zinc-900 border border-zinc-800 rounded hover:border-blue-500/50 hover:bg-blue-500/5 transition-all text-xs disabled:opacity-50"
          >
            <div className="flex items-center justify-center gap-1.5">
              <Zap className="w-3 h-3 text-blue-400" />
              <span>Last week vs previous</span>
            </div>
          </button>
          <button
            onClick={() => applyPreset('this-vs-last-month')}
            disabled={weekOptions.length < 4}
            className="flex-1 px-3 py-2 bg-zinc-900 border border-zinc-800 rounded hover:border-purple-500/50 hover:bg-purple-500/5 transition-all text-xs disabled:opacity-50"
          >
            <div className="flex items-center justify-center gap-1.5">
              <Zap className="w-3 h-3 text-purple-400" />
              <span>Recent vs 4 weeks ago</span>
            </div>
          </button>
        </div>
      </div>

      {loading ? (
        <div className={embedded ? '' : 'px-4'}>
          <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
            <p className="text-zinc-400">Loading completed running workouts by calendar week...</p>
          </Card>
        </div>
      ) : error ? (
        <div className={embedded ? '' : 'px-4'}>
          <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
            <p className="text-zinc-300 mb-3">{error}</p>
          </Card>
        </div>
      ) : weekOptions.length < 2 || !week1 || !week2 ? (
        <div className={embedded ? '' : 'px-4'}>
          <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
            <p className="text-zinc-400">At least two calendar weeks are needed for weekly comparison.</p>
          </Card>
        </div>
      ) : (
        <>
          <div className={embedded ? 'mb-6' : 'px-4 mb-6'}>
            <div className="mb-2">
              <h3 className="text-sm font-semibold mb-1">Custom selection</h3>
              <p className="text-xs text-zinc-400">Choose specific Sunday-Saturday weeks to compare</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium text-blue-400 mb-2 block">Selected period</label>
                <Select value={week1Index.toString()} onValueChange={(value) => setWeek1Index(Number.parseInt(value, 10))}>
                  <SelectTrigger className="bg-zinc-900 border-2 border-blue-500/30 text-white hover:border-blue-500/50 transition-colors">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-zinc-900 border-zinc-800">
                    {weekOptions.map((week, index) => (
                      <SelectItem key={week.id} value={index.toString()} className="text-white">
                        {week.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-purple-400 mb-2 block">Comparison period</label>
                <Select value={week2Index.toString()} onValueChange={(value) => setWeek2Index(Number.parseInt(value, 10))}>
                  <SelectTrigger className="bg-zinc-900 border-2 border-purple-500/30 text-white hover:border-purple-500/50 transition-colors">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-zinc-900 border-zinc-800">
                    {weekOptions.map((week, index) => (
                      <SelectItem key={week.id} value={index.toString()} className="text-white">
                        {week.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {comparisonResponse && comparisonResponse.insights.length > 0 && (
            <div className={embedded ? 'mb-6' : 'px-4 mb-6'}>
              <InsightCard insights={comparisonResponse.insights} />
            </div>
          )}

          <div className={embedded ? 'mb-6' : 'px-4 mb-6'}>
            <div className="mb-3">
              <h2 className="font-semibold text-lg">Overview</h2>
              <p className="text-xs text-zinc-400">Key metrics comparison</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Card className="p-4 bg-zinc-900/50 border-zinc-800">
                <div className="flex items-center gap-2 mb-2">
                  <Activity className="w-4 h-4 text-blue-400" />
                  <span className="text-xs text-zinc-400">Total distance</span>
                </div>
                <div className="space-y-2">
                  <div>
                    <div className="text-xs font-medium text-blue-400">{week1.label}</div>
                    <div className="text-xl font-semibold text-white">{formatDistanceValue(week1.totalDistanceKm)}</div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-purple-400">{week2.label}</div>
                    <div className="text-xl font-semibold text-white">{formatDistanceValue(week2.totalDistanceKm)}</div>
                  </div>
                </div>
                <div className={`mt-2 text-xs font-medium ${week1.totalDistanceKm >= week2.totalDistanceKm ? 'text-emerald-400' : 'text-red-400'}`}>
                  {calculateChange(week1.totalDistanceKm, week2.totalDistanceKm).toFixed(1)}% change
                </div>
              </Card>

              <Card className="p-4 bg-zinc-900/50 border-zinc-800">
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp className="w-4 h-4 text-teal-400" />
                  <span className="text-xs text-zinc-400">Avg pace</span>
                </div>
                <div className="space-y-2">
                  <div>
                    <div className="text-xs font-medium text-blue-400">{week1.label}</div>
                    <div className="text-xl font-semibold text-white">{formatPaceLabel(week1.avgPace)}</div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-purple-400">{week2.label}</div>
                    <div className="text-xl font-semibold text-white">{formatPaceLabel(week2.avgPace)}</div>
                  </div>
                </div>
                <div className={`mt-2 text-xs font-medium ${parsePaceValue(week1.avgPace) <= parsePaceValue(week2.avgPace) ? 'text-emerald-400' : 'text-red-400'}`}>
                  {calculateChange(parsePaceValue(week1.avgPace), parsePaceValue(week2.avgPace), true).toFixed(1)}% change
                </div>
              </Card>

              <Card className="p-4 bg-zinc-900/50 border-zinc-800">
                <div className="flex items-center gap-2 mb-2">
                  <Clock className="w-4 h-4 text-orange-400" />
                  <span className="text-xs text-zinc-400">Total time</span>
                </div>
                <div className="space-y-2">
                  <div>
                    <div className="text-xs font-medium text-blue-400">{week1.label}</div>
                    <div className="text-xl font-semibold text-white">{formatDurationHms(week1.totalTimeSeconds)}</div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-purple-400">{week2.label}</div>
                    <div className="text-xl font-semibold text-white">{formatDurationHms(week2.totalTimeSeconds)}</div>
                  </div>
                </div>
                <div className={`mt-2 text-xs font-medium ${week1.totalTimeSeconds >= week2.totalTimeSeconds ? 'text-emerald-400' : 'text-red-400'}`}>
                  {calculateChange(week1.totalTimeSeconds, week2.totalTimeSeconds).toFixed(1)}% change
                </div>
              </Card>

              <Card className="p-4 bg-zinc-900/50 border-zinc-800">
                <div className="flex items-center gap-2 mb-2">
                  <Heart className="w-4 h-4 text-red-400" />
                  <span className="text-xs text-zinc-400">Workouts</span>
                </div>
                <div className="space-y-2">
                  <div>
                    <div className="text-xs font-medium text-blue-400">{week1.label}</div>
                    <div className="text-xl font-semibold text-white">{week1.workoutCount}</div>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-purple-400">{week2.label}</div>
                    <div className="text-xl font-semibold text-white">{week2.workoutCount}</div>
                  </div>
                </div>
                <div className={`mt-2 text-xs font-medium ${week1.workoutCount >= week2.workoutCount ? 'text-emerald-400' : 'text-red-400'}`}>
                  {calculateChange(week1.workoutCount, week2.workoutCount).toFixed(1)}% change
                </div>
              </Card>
            </div>
          </div>

          <div className={embedded ? 'mb-6' : 'px-4 mb-6'}>
            <div className="flex items-start justify-between mb-3 gap-3">
              <div>
                <h2 className="font-semibold text-lg">Visual comparison</h2>
                <p className="text-xs text-zinc-400">Side-by-side metrics analysis</p>
              </div>
              <ViewToggle view={comparisonView} onViewChange={setComparisonView} />
            </div>
            <Card className="p-4 bg-zinc-900/50 border-zinc-800">
              <div className={`${comparisonView === 'chart' ? 'block' : 'hidden'}`}>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={comparisonData} margin={DEFAULT_CHART_MARGIN}>
                    <XAxis dataKey="metric" stroke="#71717a" fontSize={11} tickLine={false} />
                    <YAxis stroke="#71717a" fontSize={11} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#18181b',
                        border: '1px solid #27272a',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="chart1" name={week1.label} fill={COMPARISON_COLORS[0].stroke} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="chart2" name={week2.label} fill={COMPARISON_COLORS[1].stroke} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
                <ChartLegendList items={comparisonLegendItems} />
              </div>

              <div className={`${comparisonView === 'table' ? 'block' : 'hidden'}`}>
                <ComparisonMetricsTable
                  data={comparisonData}
                  columns={[week1.label, week2.label]}
                  colors={COMPARISON_COLORS}
                />
              </div>
            </Card>
          </div>

          <div className={embedded ? '' : 'px-4 mb-6'}>
            <div className="flex items-start justify-between mb-3 gap-3">
              <div>
                <h2 className="font-semibold text-lg">Historical trend</h2>
                <p className="text-xs text-zinc-400">Calendar week progression over time</p>
              </div>
              <ViewToggle view={trendView} onViewChange={setTrendView} />
            </div>
            <Card className="p-4 bg-zinc-900/50 border-zinc-800">
              <div className={`${trendView === 'chart' ? 'block' : 'hidden'}`}>
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={trendData} margin={DEFAULT_CHART_MARGIN}>
                    <XAxis dataKey="date" stroke="#71717a" fontSize={11} tickLine={false} />
                    <YAxis stroke="#71717a" fontSize={11} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#18181b',
                        border: '1px solid #27272a',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="distance"
                      stroke="#10b981"
                      strokeWidth={2}
                      dot={{ fill: '#10b981', r: 4 }}
                      name="Distance (km)"
                    />
                    <Line
                      type="monotone"
                      dataKey="pace"
                      stroke="#06b6d4"
                      strokeWidth={2}
                      dot={{ fill: '#06b6d4', r: 4 }}
                      name="Pace (sec/km)"
                    />
                  </LineChart>
                </ResponsiveContainer>
                <ChartLegendList items={trendLegendItems} />
              </div>

              <div className={`${trendView === 'table' ? 'block' : 'hidden'}`}>
                <PaceTrendTable data={trendData} formatPace={formatPace} />
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  );

  if (embedded) {
    return <div className="space-y-6">{content}</div>;
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white pb-24">
      {content}
      <BottomNav />
    </div>
  );
}

export function WeeklyComparison() {
  return <WeeklyComparisonPanel />;
}
