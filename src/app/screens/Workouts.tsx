import { Activity, ArrowRight, Calendar, Clock, Heart, Plus, RefreshCw, Search, TrendingUp, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useEffect, useMemo, useState } from 'react';
import { Card } from '../components/ui/card';
import { BottomNav } from '../components/BottomNav';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { fetchAthleteWorkouts, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
import { formatDistanceMeters, formatDurationHms } from '../utils/formatters';
import { getIconSemanticClass } from '../design/iconSemantics';
import type { UnifiedWorkoutCardPreview } from './workoutCardTypes';

const WORKOUT_COLORS = [
  'border-blue-500',
  'border-purple-500',
  'border-orange-500',
  'border-emerald-500',
  'border-red-500',
  'border-yellow-500',
  'border-pink-500',
  'border-cyan-500',
];

type UnifiedWorkoutCard = UnifiedWorkoutCardPreview;

function toCompletedCard(workout: WorkoutSummaryListItemDto): UnifiedWorkoutCard {
  return {
    id: workout.activityId,
    title: workout.workoutName,
    date: workout.activityDate,
    status: 'completed',
    type: 'activity',
    distanceMeters: Math.round((workout.totalDistanceKm || 0) * 1000),
    durationSeconds: workout.totalTimeSeconds,
    avgPace: workout.avgPace,
    avgHr: workout.avgHr || null,
    targetSummary: '',
    activityId: workout.activityId,
    assignedWorkoutId: null,
    plannedWorkoutKey: null,
    comparisonAvailable: false,
    source: workout.sport || 'RUNNING',
  };
}

function toUnifiedCard(workout: AthleteWorkoutListItemDto): UnifiedWorkoutCard {
  return {
    id: workout.id,
    title: workout.title,
    date: workout.scheduledDate,
    status: workout.status === 'scheduled' ? 'scheduled' : 'completed',
    type: workout.type === 'planned' ? 'planned' : 'activity',
    distanceMeters: workout.distanceMeters,
    durationSeconds: workout.durationSeconds,
    avgPace: '',
    avgHr: null,
    targetSummary: workout.targetSummary || '',
    activityId: workout.activityId,
    assignedWorkoutId: workout.assignedWorkoutId,
    plannedWorkoutKey: workout.plannedWorkoutKey,
    comparisonAvailable: Boolean(workout.comparisonAvailable && workout.activityId && workout.plannedWorkoutKey),
    source: workout.source || '',
  };
}

function mergeCompletedMetrics(
  workouts: AthleteWorkoutListItemDto[],
  completedLibrary: WorkoutSummaryListItemDto[],
) {
  const completedByActivityId = new Map(completedLibrary.map((item) => [item.activityId, item] as const));

  return workouts.map((workout) => {
    const base = toUnifiedCard(workout);
    if (!base.activityId) {
      return base;
    }

    const completed = completedByActivityId.get(base.activityId);
    if (!completed) {
      return base;
    }

    return {
      ...base,
      distanceMeters: Math.round((completed.totalDistanceKm || 0) * 1000),
      durationSeconds: completed.totalTimeSeconds || base.durationSeconds,
      avgPace: completed.avgPace || '',
      avgHr: completed.avgHr || null,
      source: completed.sport || base.source,
    };
  });
}

function getStatusBadgeClass(status: UnifiedWorkoutCard['status']) {
  return status === 'scheduled'
    ? 'bg-sky-500/15 text-sky-200 border border-sky-400/30'
    : 'bg-emerald-500/15 text-emerald-200 border border-emerald-400/30';
}

function getStatusLabel(status: UnifiedWorkoutCard['status']) {
  return status === 'scheduled' ? 'Scheduled' : 'Completed';
}

export function Workouts() {
  const navigate = useNavigate();
  const { athleteEmail, authContext } = useSession();
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const clubId = authContext?.club?.clubId?.trim() || '';
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedWorkoutIds, setSelectedWorkoutIds] = useState<string[]>([]);
  const [workouts, setWorkouts] = useState<UnifiedWorkoutCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!athleteEmail) {
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        if (isAthlete) {
          const [response, completedResponse] = await Promise.all([
            fetchAthleteWorkouts(),
            fetchWorkouts({ athleteEmail }),
          ]);
          if (!cancelled) {
            setWorkouts(mergeCompletedMetrics(response.items, completedResponse.items));
          }
          return;
        }

        const response = await fetchWorkouts({ athleteEmail });
        if (!cancelled) {
          setWorkouts(response.items.map(toCompletedCard));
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

    void load();

    return () => {
      cancelled = true;
    };
  }, [athleteEmail, isAthlete]);

  const filteredWorkouts = useMemo(() => {
    return workouts.filter((workout) => {
      const normalizedQuery = searchQuery.trim().toLowerCase();
      const matchesSearch = !normalizedQuery
        || workout.title.toLowerCase().includes(normalizedQuery)
        || workout.targetSummary.toLowerCase().includes(normalizedQuery);

      const matchesStart = !startDate || workout.date >= startDate;
      const matchesEnd = !endDate || workout.date <= endDate;

      return matchesSearch && matchesStart && matchesEnd;
    });
  }, [endDate, searchQuery, startDate, workouts]);

  const selectedWorkouts = selectedWorkoutIds
    .map((id) => workouts.find((workout) => workout.activityId === id))
    .filter(Boolean) as UnifiedWorkoutCard[];

  const addToCompare = (workoutId: string) => {
    if (selectedWorkoutIds.includes(workoutId) || selectedWorkoutIds.length >= 8) {
      return;
    }

    setSelectedWorkoutIds([...selectedWorkoutIds, workoutId]);
  };

  const removeFromSelection = (workoutId: string) => {
    setSelectedWorkoutIds(selectedWorkoutIds.filter((id) => id !== workoutId));
  };

  const clearFilters = () => {
    setSearchQuery('');
    setStartDate('');
    setEndDate('');
  };

  const handleGoToCompare = () => {
    navigate('/compare', { state: { selectedWorkoutIds } });
  };

  const handleOpenWorkout = (workout: UnifiedWorkoutCard) => {
    if (workout.status === 'completed' && workout.activityId) {
      navigate(`/workout/${workout.activityId}`);
      return;
    }

    if (workout.assignedWorkoutId) {
      navigate(`/workouts/scheduled/${workout.assignedWorkoutId}`, {
        state: {
          preview: workout,
          clubId,
          athleteEmail,
        },
      });
    }
  };

  const hasActiveFilters = Boolean(searchQuery || startDate || endDate);

  if (!athleteEmail) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-900/50 border-zinc-800 max-w-md w-full">
          <h1 className="text-xl font-semibold mb-2">Missing athlete context</h1>
          <p className="text-sm text-zinc-400">Log in again before loading your workout library.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="app-screen bg-zinc-950 text-white">
      <div className="app-content px-4 pt-safe pt-8 pb-4">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold mb-1">Workouts</h1>
            <p className="text-sm text-zinc-400">{filteredWorkouts.length} workouts</p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="relative">
            <Search className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 ${getIconSemanticClass('action')}`} />
            <input
              type="text"
              placeholder="Search workouts by title or target..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <Calendar className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${getIconSemanticClass('date')}`} />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full pl-10 pr-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-sm text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>
            <div className="relative">
              <Calendar className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${getIconSemanticClass('date')}`} />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full pl-10 pr-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-sm text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>
          </div>

          {hasActiveFilters ? (
            <button onClick={clearFilters} className="text-xs text-zinc-400 hover:text-white transition-colors">
              Clear all filters
            </button>
          ) : null}
        </div>
      </div>

      {selectedWorkoutIds.length > 0 ? (
        <div className="app-content px-4 mb-4 sticky top-0 z-10 pt-2 pb-2 bg-zinc-950">
          <Card className="p-4 bg-purple-500/10 border-purple-500/30">
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-medium text-sm">Selected for Comparison</h3>
                <p className="text-xs text-zinc-400">{selectedWorkoutIds.length} of 8 workouts</p>
              </div>
              <button onClick={handleGoToCompare} className="flex items-center gap-1 px-4 py-2 bg-purple-500 hover:bg-purple-600 rounded-lg text-sm font-medium transition-colors">
                Go to Compare
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedWorkouts.map((workout, index) => (
                <div
                  key={workout.activityId}
                  className={`flex items-center gap-2 px-3 py-1.5 bg-zinc-900 border-2 ${WORKOUT_COLORS[index % WORKOUT_COLORS.length]} rounded-lg`}
                >
                  <div className="text-xs">
                    <div className="font-medium">{workout.title}</div>
                    <div className="text-zinc-400">{workout.date}</div>
                  </div>
                  <button onClick={() => removeFromSelection(workout.activityId!)} className="text-zinc-400 hover:text-white">
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}

      <div className="app-content px-4">
        {loading ? (
          <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
            <RefreshCw className={`w-5 h-5 animate-spin mx-auto mb-3 ${getIconSemanticClass('action')}`} />
            <p className="text-zinc-400">{isAthlete ? 'Loading workouts...' : 'Loading workouts from local storage...'}</p>
          </Card>
        ) : error ? (
          <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
            <p className="text-zinc-300 mb-3">{error}</p>
            <button onClick={() => window.location.reload()} className="text-sm font-medium text-purple-400 hover:text-white">
              Retry
            </button>
          </Card>
        ) : filteredWorkouts.length === 0 ? (
          <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
            <p className="text-zinc-200 text-base mb-2">No workouts to show yet.</p>
            <p className="text-zinc-400 text-sm">
              {hasActiveFilters
                ? 'Try adjusting your search or date filters.'
                : 'Scheduled coach workouts and completed Garmin workouts will appear here.'}
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {filteredWorkouts.map((workout) => {
              const canCompare = workout.status === 'completed' && Boolean(workout.activityId);
              const isSelected = workout.activityId ? selectedWorkoutIds.includes(workout.activityId) : false;
              const selectionIndex = workout.activityId ? selectedWorkoutIds.indexOf(workout.activityId) : -1;
              const scheduledMetricCount = [
                (workout.distanceMeters ?? 0) > 0,
                (workout.durationSeconds ?? 0) > 0,
                Boolean(workout.date),
              ].filter(Boolean).length;

              return (
                <Card
                  key={workout.id}
                  className={`p-4 bg-zinc-900/50 border-2 transition-all ${
                    isSelected
                      ? `${WORKOUT_COLORS[selectionIndex % WORKOUT_COLORS.length]} bg-zinc-800/50`
                      : workout.status === 'scheduled'
                        ? 'border-sky-500/25 hover:border-sky-400/35'
                        : 'border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div className="mb-3">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${getStatusBadgeClass(workout.status)}`}>
                        {getStatusLabel(workout.status)}
                      </span>
                    </div>
                    <h3 className="text-xl font-semibold leading-tight text-white mb-1">{workout.title}</h3>
                    <p className="text-sm text-zinc-400">{workout.date}</p>
                  </div>

                  {workout.status === 'scheduled' ? (
                    <div className="mb-3.5 rounded-2xl border border-sky-900/50 bg-slate-950/40 p-4">
                      <p className="mb-3 text-[11px] font-semibold tracking-[0.12em] text-sky-200/80">
                        Estimated workout
                      </p>
                      <div className={`grid grid-cols-1 gap-4 ${scheduledMetricCount >= 3 ? 'min-[460px]:grid-cols-3' : 'min-[460px]:grid-cols-2'}`}>
                        {(workout.distanceMeters ?? 0) > 0 ? (
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-slate-400">
                              <Activity className={`h-4 w-4 shrink-0 ${getIconSemanticClass('distance')}`} />
                              <div>Distance</div>
                            </div>
                            <div className="mt-2 whitespace-nowrap pr-2 text-lg font-semibold leading-tight text-white">
                              {formatDistanceMeters(workout.distanceMeters ?? 0)}
                            </div>
                          </div>
                        ) : null}
                        {(workout.durationSeconds ?? 0) > 0 ? (
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-slate-400">
                              <Clock className={`h-4 w-4 shrink-0 ${getIconSemanticClass('duration')}`} />
                              <div>Time</div>
                            </div>
                            <div className="mt-2 whitespace-nowrap pr-2 text-lg font-semibold leading-tight text-white">
                              {formatDurationHms(workout.durationSeconds ?? 0)}
                            </div>
                          </div>
                        ) : null}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-slate-400">
                            <Calendar className={`h-4 w-4 shrink-0 ${getIconSemanticClass('date')}`} />
                            <div>Date</div>
                          </div>
                          <div className="mt-2 whitespace-nowrap pr-3 text-base font-semibold leading-tight text-white sm:text-lg">
                            {workout.date}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="mb-3.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {(workout.distanceMeters ?? 0) > 0 ? (
                        <div>
                          <div className="flex items-center gap-1 mb-1">
                            <Activity className={`w-3.5 h-3.5 ${getIconSemanticClass('distance')}`} />
                            <div className="text-xs text-zinc-400 uppercase tracking-wide">Distance</div>
                          </div>
                          <div className="text-lg font-semibold text-white leading-tight">{formatDistanceMeters(workout.distanceMeters ?? 0)}</div>
                        </div>
                      ) : null}
                      {workout.avgPace ? (
                        <div>
                          <div className="flex items-center gap-1 mb-1">
                            <TrendingUp className={`w-3.5 h-3.5 ${getIconSemanticClass('pace')}`} />
                            <div className="text-xs text-zinc-400 uppercase tracking-wide">Pace</div>
                          </div>
                          <div className="text-lg font-semibold text-white leading-tight">{workout.avgPace}</div>
                        </div>
                      ) : null}
                      {(workout.durationSeconds ?? 0) > 0 ? (
                        <div>
                          <div className="flex items-center gap-1 mb-1">
                            <Clock className={`w-3.5 h-3.5 ${getIconSemanticClass('duration')}`} />
                            <div className="text-xs text-zinc-400 uppercase tracking-wide">Time</div>
                          </div>
                          <div className="text-lg font-semibold text-white leading-tight">{formatDurationHms(workout.durationSeconds ?? 0)}</div>
                        </div>
                      ) : null}
                      <div>
                        <div className="flex items-center gap-1 mb-1">
                          <Heart className={`w-3.5 h-3.5 ${getIconSemanticClass('heartRate')}`} />
                          <div className="text-xs text-zinc-400 uppercase tracking-wide">HR</div>
                        </div>
                        <div className="text-lg font-semibold text-white leading-tight">{workout.avgHr ?? '-'}</div>
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      onClick={() => handleOpenWorkout(workout)}
                      className="flex-1 px-3 py-2 text-sm bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors font-medium"
                    >
                      {workout.status === 'scheduled' ? 'View Schedule' : 'View Details'}
                    </button>
                    {canCompare && workout.activityId ? (
                      <button
                        onClick={() => addToCompare(workout.activityId)}
                        disabled={isSelected || selectedWorkoutIds.length >= 8}
                        className={`flex-1 px-3 py-2 text-sm rounded-lg transition-colors font-medium flex items-center justify-center gap-1 ${
                          isSelected
                            ? 'bg-purple-500/20 text-purple-400 cursor-default'
                            : selectedWorkoutIds.length >= 8
                              ? 'bg-zinc-800/50 text-zinc-600 cursor-not-allowed'
                              : 'bg-purple-500/10 text-purple-300 hover:bg-purple-500/20'
                        }`}
                      >
                        <>
                          <Plus className="w-3 h-3" />
                          Add to Compare
                        </>
                      </button>
                    ) : null}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  );
}
