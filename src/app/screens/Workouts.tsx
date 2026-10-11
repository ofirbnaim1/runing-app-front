import { ArrowRight, ChevronDown, ChevronUp, Plus, RefreshCw, Search, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useEffect, useMemo, useState } from 'react';
import { Card } from '../components/ui/card';
import { DateRangeFields } from '../components/DateRangeFields';
import { LoadingState } from '../components/LoadingState';
import { WorkoutOverviewList } from '../components/workouts/WorkoutOverviewList';
import { Button } from '../components/ui/button';
import type { AssignedWorkout } from '../api/planning-contracts';
import { getAthletePlannedWorkoutDetail } from '../api/coach';
import { AssignedWorkoutInlineDetails } from '../components/planning/AssignedWorkoutPresentation';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { fetchAthleteWorkouts, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
import { formatAppDate, formatDistanceKmValue } from '../utils/formatters';
import { getIconSemanticClass } from '../design/iconSemantics';
import type { UnifiedWorkoutCardPreview } from './workoutCardTypes';
import { withBackNavigation } from '../navigation/backNavigation';
import {
  getAthleteWorkoutOrigin,
  getRunOrigin,
  getRunOriginLabel,
  isRunningWorkoutSummary,
  mergeRunningActivities,
} from '../utils/runningActivities';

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
    actualRunAvgPaceSecondsPerKm: workout.actualRunAvgPaceSecondsPerKm ?? null,
    avgHr: workout.avgHr || null,
    targetSummary: '',
    activityId: workout.activityId,
    assignedWorkoutId: null,
    plannedWorkoutKey: null,
    comparisonAvailable: false,
    source: workout.sport || 'RUNNING',
    origin: getRunOrigin(workout),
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
    actualRunAvgPaceSecondsPerKm: null,
    avgHr: null,
    targetSummary: workout.targetSummary || '',
    activityId: workout.activityId,
    assignedWorkoutId: workout.assignedWorkoutId,
    plannedWorkoutKey: workout.plannedWorkoutKey,
    comparisonAvailable: Boolean(workout.comparisonAvailable && workout.activityId && workout.plannedWorkoutKey),
    source: workout.source || '',
    origin: getAthleteWorkoutOrigin(workout),
  };
}

export function mergeCompletedMetrics(
  workouts: AthleteWorkoutListItemDto[],
  completedLibrary: WorkoutSummaryListItemDto[],
) {
  return mergeRunningActivities(
    workouts.map(toUnifiedCard),
    completedLibrary,
    (workout) => workout.activityId,
    (base, completed) => ({
      ...base,
      distanceMeters: Math.round((completed.totalDistanceKm || 0) * 1000),
      durationSeconds: completed.totalTimeSeconds || base.durationSeconds,
      avgPace: completed.avgPace || '',
      actualRunAvgPaceSecondsPerKm: completed.actualRunAvgPaceSecondsPerKm ?? null,
      avgHr: completed.avgHr || null,
      source: completed.sport || base.source,
      origin: base.origin === 'planned' ? 'planned' : getRunOrigin(completed),
    }),
    toCompletedCard,
  );
}

function compareDatesDescending(left: string, right: string) {
  const leftValue = Date.parse(left);
  const rightValue = Date.parse(right);

  if (Number.isNaN(leftValue) && Number.isNaN(rightValue)) {
    return 0;
  }

  if (Number.isNaN(leftValue)) {
    return 1;
  }

  if (Number.isNaN(rightValue)) {
    return -1;
  }

  return rightValue - leftValue;
}

function formatSummaryDuration(totalSeconds: number) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  return [hours, minutes, seconds].map((value) => value.toString().padStart(2, '0')).join(':');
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
  const [expandedWorkoutIds, setExpandedWorkoutIds] = useState<Set<string>>(() => new Set());
  const [plannedDetails, setPlannedDetails] = useState<Record<string, AssignedWorkout>>({});
  const [detailLoadingIds, setDetailLoadingIds] = useState<Set<string>>(() => new Set());
  const [detailErrorIds, setDetailErrorIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setWorkouts([]);
    setSelectedWorkoutIds([]);
    setError('');
    setExpandedWorkoutIds(new Set());
    setPlannedDetails({});
    setDetailLoadingIds(new Set());
    setDetailErrorIds(new Set());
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
          setWorkouts(response.items.filter(isRunningWorkoutSummary).map(toCompletedCard));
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
    }).sort((left, right) => compareDatesDescending(left.date, right.date));
  }, [endDate, searchQuery, startDate, workouts]);

  const selectedWorkouts = selectedWorkoutIds
    .map((id) => workouts.find((workout) => workout.activityId === id))
    .filter(Boolean) as UnifiedWorkoutCard[];

  const completedSummary = useMemo(() => {
    const countedActivityIds = new Set<string>();
    let totalDistanceMeters = 0;
    let totalTimeSeconds = 0;
    let runs = 0;

    filteredWorkouts.forEach((workout) => {
      if (workout.status !== 'completed' || !workout.activityId || countedActivityIds.has(workout.activityId)) {
        return;
      }

      countedActivityIds.add(workout.activityId);
      runs += 1;

      if (Number.isFinite(workout.distanceMeters) && (workout.distanceMeters ?? 0) > 0) {
        totalDistanceMeters += workout.distanceMeters ?? 0;
      }

      if (Number.isFinite(workout.durationSeconds) && (workout.durationSeconds ?? 0) > 0) {
        totalTimeSeconds += workout.durationSeconds ?? 0;
      }
    });

    return {
      totalDistanceLabel: `${formatDistanceKmValue(totalDistanceMeters / 1000)} km`,
      totalTimeLabel: formatSummaryDuration(totalTimeSeconds),
      runs,
    };
  }, [filteredWorkouts]);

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
      navigate(`/workout/${workout.activityId}`, {
        state: withBackNavigation({
          workoutTitle: workout.title,
          comparisonAvailable: workout.comparisonAvailable,
          plannedWorkoutKey: workout.plannedWorkoutKey,
        }, { to: '/workouts', label: 'Workouts' }),
      });
      return;
    }

    if (workout.assignedWorkoutId) {
      navigate(`/workouts/scheduled/${workout.assignedWorkoutId}`, {
        state: withBackNavigation({
          preview: workout,
          clubId,
          athleteEmail,
        }, { to: '/workouts', label: 'Workouts' }),
      });
    }
  };

  const toggleWorkoutDetails = async (workout: UnifiedWorkoutCard) => {
    if (expandedWorkoutIds.has(workout.id)) {
      setExpandedWorkoutIds((current) => {
        const next = new Set(current);
        next.delete(workout.id);
        return next;
      });
      return;
    }

    setExpandedWorkoutIds((current) => new Set(current).add(workout.id));
    if (workout.origin === 'garmin' || plannedDetails[workout.id] || detailLoadingIds.has(workout.id)) return;

    if (!workout.assignedWorkoutId || !clubId || !athleteEmail) {
      setDetailErrorIds((current) => new Set(current).add(workout.id));
      return;
    }

    setDetailLoadingIds((current) => new Set(current).add(workout.id));
    setDetailErrorIds((current) => {
      const next = new Set(current);
      next.delete(workout.id);
      return next;
    });
    try {
      const details = await getAthletePlannedWorkoutDetail(workout.assignedWorkoutId, { clubId, athleteEmail });
      setPlannedDetails((current) => ({ ...current, [workout.id]: details }));
    } catch {
      setDetailErrorIds((current) => new Set(current).add(workout.id));
    } finally {
      setDetailLoadingIds((current) => {
        const next = new Set(current);
        next.delete(workout.id);
        return next;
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
    <div className="app-screen overflow-x-hidden bg-zinc-950 text-white">
      <div className="app-content px-4 pt-safe pt-8 pb-4">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold mb-1">Workouts</h1>
            <p className="text-sm text-zinc-400">{filteredWorkouts.length} workouts</p>
          </div>
        </div>

        <div className="min-w-0 space-y-3">
          <div className="relative min-w-0">
            <Search className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 ${getIconSemanticClass('action')}`} />
            <input
              type="text"
              placeholder="Search workouts by title..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-w-0 max-w-full box-border rounded-lg border border-zinc-800 bg-zinc-900 py-2.5 pl-10 pr-4 text-base text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-purple-500 md:text-sm"
            />
          </div>

          <DateRangeFields
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
            className="w-full min-w-0 max-w-full"
          />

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
                    <div className="text-zinc-400">{formatAppDate(workout.date)}</div>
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
          <LoadingState cardClassName="border-zinc-800 bg-zinc-900/50 p-8" />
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
                : 'Workouts sent by your coach and completed Garmin activities will appear here.'}
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <Card className="min-w-0 gap-0 border-zinc-800 bg-zinc-950 p-2.5 sm:p-3">
                <p className="text-[10px] font-medium text-zinc-500 sm:text-xs">Distance</p>
                <p className="mt-0.5 text-base font-semibold leading-tight text-white" dir="ltr">{completedSummary.totalDistanceLabel}</p>
              </Card>
              <Card className="min-w-0 gap-0 border-zinc-800 bg-zinc-950 p-2.5 sm:p-3">
                <p className="text-[10px] font-medium text-zinc-500 sm:text-xs">Time</p>
                <p className="mt-0.5 text-base font-semibold leading-tight text-white" dir="ltr">{completedSummary.totalTimeLabel}</p>
              </Card>
              <Card className="min-w-0 gap-0 border-zinc-800 bg-zinc-950 p-2.5 sm:p-3">
                <p className="text-[10px] font-medium text-zinc-500 sm:text-xs">Runs</p>
                <p className="mt-0.5 text-base font-semibold leading-tight text-white" dir="ltr">{completedSummary.runs}</p>
              </Card>
            </div>

            <WorkoutOverviewList
              showRunAveragePace
              rows={filteredWorkouts.map((workout) => ({
                ...workout,
                hasActualMetrics: workout.status === 'completed' && Boolean(workout.activityId),
                origin: workout.origin,
                showOrigin: false,
                statusLabel: workout.origin === 'garmin' ? getRunOriginLabel(workout.origin) : undefined,
              }))}
              onRowClick={handleOpenWorkout}
              isRowExpanded={(workout) => expandedWorkoutIds.has(workout.id)}
              renderExpandedRow={(workout) => {
                if (workout.origin === 'garmin') {
                  return <p className="text-sm text-zinc-300">No planned workout details. This run was imported from Garmin.</p>;
                }
                if (detailLoadingIds.has(workout.id)) {
                  return <p className="text-sm text-zinc-400" role="status">Loading workout details…</p>;
                }
                if (detailErrorIds.has(workout.id)) {
                  return <p className="text-sm text-red-300">Could not load workout details. Please try again.</p>;
                }
                const details = plannedDetails[workout.id];
                return details ? <AssignedWorkoutInlineDetails workout={details} /> : null;
              }}
              renderRowActions={(workout) => {
                const canCompare = workout.status === 'completed' && Boolean(workout.activityId);
                const isSelected = selectedWorkoutIds.includes(workout.activityId);
                const selectionIndex = selectedWorkoutIds.indexOf(workout.activityId);
                const expanded = expandedWorkoutIds.has(workout.id);

                return (
                  <div className="flex items-center justify-center gap-1.5">
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      aria-label={expanded ? 'Collapse workout details' : 'Expand workout details'}
                      aria-expanded={expanded}
                      onClick={(event) => {
                        event.stopPropagation();
                        void toggleWorkoutDetails(workout);
                      }}
                      className="h-7 w-7 shrink-0 border-zinc-700 bg-zinc-900/80 text-zinc-200 hover:bg-zinc-800"
                    >
                      {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                    </Button>
                    {canCompare && workout.activityId ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        disabled={isSelected || selectedWorkoutIds.length >= 8}
                        aria-label={isSelected ? 'Added to compare' : 'Add to compare'}
                        title={isSelected ? 'Added to compare' : 'Add to compare'}
                        onClick={(event) => {
                          event.stopPropagation();
                          addToCompare(workout.activityId!);
                        }}
                        className={`h-7 w-7 shrink-0 border-zinc-700 text-sm ${
                          isSelected
                            ? `${WORKOUT_COLORS[selectionIndex % WORKOUT_COLORS.length]} bg-zinc-800/60 text-zinc-100`
                            : 'bg-zinc-900/80 text-zinc-200 hover:bg-zinc-800'
                        }`}
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    ) : (
                      <span aria-hidden="true" data-workout-action-placeholder className="h-7 w-7 shrink-0" />
                    )}
                  </div>
                );
              }}
            />
          </div>
        )}
      </div>

    </div>
  );
}
