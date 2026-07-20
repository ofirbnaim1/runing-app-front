import { Calendar, Clock, Loader2, RefreshCw, Route, TrendingUp } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { WorkoutSummaryListItemDto } from '../api/contracts';
import { getPlanningAthletes, listAthletePlannedWorkouts } from '../api/coach';
import { toApiError } from '../api/client';
import type { AssignedWorkout, Athlete, AthletePlannedWorkoutsQuery } from '../api/planning-contracts';
import { fetchWorkouts } from '../api/runcompare';
import { DateRangeFields } from '../components/DateRangeFields';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Label } from '../components/ui/label';
import { formatPace } from '../components/planning/workout-step-utils';
import { getPlanningSession } from '../planning-session';
import { formatAppDate, formatDistanceKmValue, formatDistanceMeters, formatDurationHms } from '../utils/formatters';

type AthleteViewFilters = {
  dateFrom: string;
  dateTo: string;
};

type OverviewStatus = 'completed' | 'scheduled' | 'cancelled';

type AthleteWorkoutOverviewRow = {
  id: string;
  title: string;
  date: string;
  status: OverviewStatus;
  distanceMeters: number | null;
  durationSeconds: number | null;
  avgPace: string;
  activityId: string | null;
  assignedWorkoutId: string | null;
  plannedWorkoutKey: string | null;
  comparisonAvailable: boolean;
};

function emptyFilters(): AthleteViewFilters {
  return {
    dateFrom: '',
    dateTo: '',
  };
}

function athleteDisplay(athlete: Athlete) {
  return athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim() || athlete.email;
}

function getStatusLabel(status: OverviewStatus) {
  if (status === 'completed') return 'Completed';
  if (status === 'cancelled') return 'Cancelled';
  return 'Scheduled';
}

function getStatusClass(status: OverviewStatus) {
  if (status === 'completed') return 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200';
  if (status === 'cancelled') return 'border-zinc-600 bg-zinc-800/70 text-zinc-200';
  return 'border-sky-400/30 bg-sky-500/15 text-sky-200';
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

function toCompletedOverviewRow(
  workout: WorkoutSummaryListItemDto,
  assignment: AssignedWorkout | null,
): AthleteWorkoutOverviewRow {
  return {
    id: assignment?.assignedWorkoutId || workout.activityId,
    title: assignment?.name || workout.workoutName,
    date: workout.activityDate || workout.date || assignment?.completedAt || assignment?.scheduledDate || '',
    status: 'completed',
    distanceMeters: Number.isFinite(workout.totalDistanceKm) ? Math.round(workout.totalDistanceKm * 1000) : null,
    durationSeconds: Number.isFinite(workout.totalTimeSeconds) ? workout.totalTimeSeconds : null,
    avgPace: workout.avgPace || '',
    activityId: workout.activityId,
    assignedWorkoutId: assignment?.assignedWorkoutId ?? null,
    plannedWorkoutKey: assignment?.plannedWorkoutKey ?? null,
    comparisonAvailable: Boolean(assignment?.plannedWorkoutKey && workout.activityId),
  };
}

function toFallbackCompletedOverviewRow(assignment: AssignedWorkout): AthleteWorkoutOverviewRow {
  return {
    id: assignment.assignedWorkoutId,
    title: assignment.name,
    date: assignment.completedAt || assignment.scheduledDate,
    status: 'completed',
    distanceMeters: assignment.estimatedDistanceMeters ?? null,
    durationSeconds: assignment.estimatedDurationSeconds ?? null,
    avgPace: assignment.estimatedAvgPaceSecondsPerKm ? formatPace(assignment.estimatedAvgPaceSecondsPerKm) : '',
    activityId: assignment.garminActivityId ?? null,
    assignedWorkoutId: assignment.assignedWorkoutId,
    plannedWorkoutKey: assignment.plannedWorkoutKey ?? null,
    comparisonAvailable: Boolean(assignment.plannedWorkoutKey && assignment.garminActivityId),
  };
}

function getOverviewStatus(assignment: AssignedWorkout): OverviewStatus {
  if (assignment.status === 'completed') {
    return 'completed';
  }

  if (assignment.status === 'cancelled') {
    return 'cancelled';
  }

  return 'scheduled';
}

function toScheduledOverviewRow(assignment: AssignedWorkout): AthleteWorkoutOverviewRow {
  return {
    id: assignment.assignedWorkoutId,
    title: assignment.name,
    date: assignment.scheduledDate,
    status: getOverviewStatus(assignment),
    distanceMeters: assignment.estimatedDistanceMeters ?? null,
    durationSeconds: assignment.estimatedDurationSeconds ?? null,
    avgPace: assignment.estimatedAvgPaceSecondsPerKm ? formatPace(assignment.estimatedAvgPaceSecondsPerKm) : '',
    activityId: assignment.garminActivityId ?? null,
    assignedWorkoutId: assignment.assignedWorkoutId,
    plannedWorkoutKey: assignment.plannedWorkoutKey ?? null,
    comparisonAvailable: false,
  };
}

function formatMetric(value: string | null | undefined) {
  return value && value.trim() ? value : '—';
}

function formatSummaryDuration(totalSeconds: number) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  return [hours, minutes, seconds].map((value) => value.toString().padStart(2, '0')).join(':');
}

function buildOverviewRows(
  assignments: AssignedWorkout[],
  completedWorkouts: WorkoutSummaryListItemDto[],
) {
  const rows: AthleteWorkoutOverviewRow[] = [];
  const representedAssignmentIds = new Set<string>();
  const assignmentByActivityId = new Map<string, AssignedWorkout>();

  for (const assignment of assignments) {
    if (assignment.garminActivityId && !assignmentByActivityId.has(assignment.garminActivityId)) {
      assignmentByActivityId.set(assignment.garminActivityId, assignment);
    }
  }

  for (const workout of completedWorkouts) {
    const matchingAssignment = assignmentByActivityId.get(workout.activityId) ?? null;
    if (matchingAssignment) {
      representedAssignmentIds.add(matchingAssignment.assignedWorkoutId);
    }
    rows.push(toCompletedOverviewRow(workout, matchingAssignment));
  }

  for (const assignment of assignments) {
    if (representedAssignmentIds.has(assignment.assignedWorkoutId)) {
      continue;
    }

    if (assignment.status === 'completed') {
      rows.push(toFallbackCompletedOverviewRow(assignment));
      continue;
    }

    rows.push(toScheduledOverviewRow(assignment));
  }

  return rows.sort((left, right) => compareDatesDescending(left.date, right.date));
}

export function PlanningAthleteView() {
  const navigate = useNavigate();
  const { clubId } = getPlanningSession();
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [selectedAthleteId, setSelectedAthleteId] = useState('');
  const [filters, setFilters] = useState<AthleteViewFilters>(emptyFilters);
  const [assignments, setAssignments] = useState<AssignedWorkout[]>([]);
  const [completedWorkouts, setCompletedWorkouts] = useState<WorkoutSummaryListItemDto[]>([]);
  const [loadingAthletes, setLoadingAthletes] = useState(false);
  const [loadingWorkouts, setLoadingWorkouts] = useState(false);
  const [error, setError] = useState('');

  const selectedAthlete = useMemo(
    () => athletes.find((athlete) => athlete.athleteId === selectedAthleteId) ?? null,
    [athletes, selectedAthleteId],
  );

  const sortedAthletes = useMemo(
    () => [...athletes].sort((a, b) => athleteDisplay(a).localeCompare(athleteDisplay(b))),
    [athletes],
  );

  const overviewRows = useMemo(
    () => buildOverviewRows(assignments, completedWorkouts),
    [assignments, completedWorkouts],
  );

  const completedSummary = useMemo(() => {
    const actualCompletedIds = new Set(
      completedWorkouts.map((workout) => workout.activityId).filter((activityId): activityId is string => Boolean(activityId)),
    );
    const countedActivityIds = new Set<string>();
    let totalDistanceMeters = 0;
    let totalTimeSeconds = 0;
    let runs = 0;

    overviewRows.forEach((row) => {
      if (row.status !== 'completed' || !row.activityId || !actualCompletedIds.has(row.activityId) || countedActivityIds.has(row.activityId)) {
        return;
      }

      countedActivityIds.add(row.activityId);
      runs += 1;

      if (Number.isFinite(row.distanceMeters) && (row.distanceMeters ?? 0) > 0) {
        totalDistanceMeters += row.distanceMeters ?? 0;
      }

      if (Number.isFinite(row.durationSeconds) && (row.durationSeconds ?? 0) > 0) {
        totalTimeSeconds += row.durationSeconds ?? 0;
      }
    });

    return {
      totalDistanceLabel: `${formatDistanceKmValue(totalDistanceMeters / 1000)} km`,
      totalTimeLabel: formatSummaryDuration(totalTimeSeconds),
      runs,
    };
  }, [completedWorkouts, overviewRows]);

  const loadAthletes = useCallback(async () => {
    try {
      setLoadingAthletes(true);
      setError('');
      const response = await getPlanningAthletes(clubId);
      setAthletes(response.items);

      if (!selectedAthleteId && response.items.length > 0) {
        setSelectedAthleteId(response.items[0].athleteId);
      } else if (selectedAthleteId && !response.items.some((athlete) => athlete.athleteId === selectedAthleteId)) {
        setSelectedAthleteId('');
      }
    } catch (err) {
      setError(toApiError(err).message);
      setAthletes([]);
      setSelectedAthleteId('');
    } finally {
      setLoadingAthletes(false);
    }
  }, [clubId, selectedAthleteId]);

  const loadWorkouts = useCallback(async () => {
    if (!selectedAthlete) {
      setAssignments([]);
      setCompletedWorkouts([]);
      return;
    }

    try {
      setLoadingWorkouts(true);
      setError('');

      const query: AthletePlannedWorkoutsQuery = {
        clubId,
        athleteEmail: selectedAthlete.email,
      };

      if (filters.dateFrom) query.dateFrom = filters.dateFrom;
      if (filters.dateTo) query.dateTo = filters.dateTo;

      const [assignmentResponse, completedResponse] = await Promise.all([
        listAthletePlannedWorkouts(query),
        fetchWorkouts({
          athleteEmail: selectedAthlete.email,
          dateFrom: filters.dateFrom || undefined,
          dateTo: filters.dateTo || undefined,
        }),
      ]);

      setAssignments(assignmentResponse.items);
      setCompletedWorkouts(completedResponse.items);
    } catch (err) {
      setAssignments([]);
      setCompletedWorkouts([]);
      setError(toApiError(err).message);
    } finally {
      setLoadingWorkouts(false);
    }
  }, [clubId, filters.dateFrom, filters.dateTo, selectedAthlete]);

  useEffect(() => {
    void loadAthletes();
  }, [loadAthletes]);

  useEffect(() => {
    void loadWorkouts();
  }, [loadWorkouts]);

  const setFilter = (key: keyof AthleteViewFilters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const resetFilters = () => {
    setFilters(emptyFilters());
  };

  const openRow = (row: AthleteWorkoutOverviewRow) => {
    const athleteEmail = selectedAthlete?.email?.trim() || '';
    if (!athleteEmail) {
      setError('Select an athlete before opening workout details.');
      return;
    }

    if (row.status === 'completed' && row.activityId) {
      navigate(`/workout/${row.activityId}`, {
        state: {
          workoutTitle: row.title,
          comparisonAvailable: row.comparisonAvailable,
          plannedWorkoutKey: row.plannedWorkoutKey,
          athleteEmail,
          clubId,
          source: 'coach-athlete-overview',
        },
      });
      return;
    }

    if (row.assignedWorkoutId) {
      navigate(`/workouts/scheduled/${row.assignedWorkoutId}`, {
        state: {
          preview: {
            id: row.id,
            title: row.title,
            date: row.date,
            status: row.status === 'completed' ? 'completed' : 'scheduled',
            type: row.status === 'completed' ? 'activity' : 'planned',
            distanceMeters: row.distanceMeters,
            durationSeconds: row.durationSeconds,
            avgPace: row.avgPace,
            avgHr: null,
            targetSummary: '',
            activityId: row.activityId,
            assignedWorkoutId: row.assignedWorkoutId,
            plannedWorkoutKey: row.plannedWorkoutKey,
            comparisonAvailable: row.comparisonAvailable,
            source: '',
          },
          clubId,
          athleteEmail,
          source: 'coach-athlete-overview',
        },
      });
      return;
    }

    setError('This workout cannot be opened yet because its details are not available.');
  };

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pb-4 pt-8 pt-safe">
        <h1 className="text-2xl font-bold">Athlete Workouts Overview</h1>
        <p className="mt-2 text-sm text-zinc-400">Completed and scheduled workouts for the selected athlete.</p>
      </div>

      <div className="space-y-3 overflow-x-hidden px-4">
        {error ? (
          <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card>
        ) : null}

        <Card className="relative w-full max-w-full min-w-0 space-y-3 overflow-visible border-zinc-800 bg-zinc-900/60 p-3 box-border">
          <div className="space-y-1">
            <Label>Athlete</Label>
            <select
              value={selectedAthleteId}
              onChange={(event) => setSelectedAthleteId(event.target.value)}
              className="h-9 w-full max-w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 box-border md:text-sm"
              disabled={loadingAthletes || sortedAthletes.length === 0}
            >
              <option value="">Select athlete</option>
              {sortedAthletes.map((athlete) => (
                <option key={athlete.athleteId} value={athlete.athleteId}>
                  {athleteDisplay(athlete)} ({athlete.email})
                </option>
              ))}
            </select>
          </div>

          <div className="relative z-10 w-full min-w-0 max-w-full">
            <DateRangeFields
              startDate={filters.dateFrom}
              endDate={filters.dateTo}
              onStartDateChange={(value) => setFilter('dateFrom', value)}
              onEndDateChange={(value) => setFilter('dateTo', value)}
              startLabel="Date from"
              endLabel="Date to"
              className="w-full min-w-0 max-w-full"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="border-zinc-700" onClick={() => void loadWorkouts()}>
              <RefreshCw className="mr-1 h-3.5 w-3.5" />
              Refresh
            </Button>
            <Button type="button" size="sm" variant="outline" className="border-zinc-700" onClick={resetFilters}>
              Reset filters
            </Button>
          </div>
        </Card>

        {selectedAthlete && !loadingWorkouts ? (
          <div className="grid grid-cols-3 gap-2 md:gap-3">
            <Card className="min-w-0 border-zinc-800 bg-zinc-900/60 p-3">
              <p className="text-[11px] font-medium text-zinc-500 sm:text-xs">Distance</p>
              <p className="mt-1 text-sm font-semibold text-white sm:text-base" dir="ltr">{completedSummary.totalDistanceLabel}</p>
            </Card>
            <Card className="min-w-0 border-zinc-800 bg-zinc-900/60 p-3">
              <p className="text-[11px] font-medium text-zinc-500 sm:text-xs">Time</p>
              <p className="mt-1 text-sm font-semibold text-white sm:text-base" dir="ltr">{completedSummary.totalTimeLabel}</p>
            </Card>
            <Card className="min-w-0 border-zinc-800 bg-zinc-900/60 p-3">
              <p className="text-[11px] font-medium text-zinc-500 sm:text-xs">Runs</p>
              <p className="mt-1 text-sm font-semibold text-white sm:text-base" dir="ltr">{completedSummary.runs}</p>
            </Card>
          </div>
        ) : null}

        {loadingAthletes ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-400" />
            <p className="text-sm text-zinc-400">Loading athletes...</p>
          </Card>
        ) : sortedAthletes.length === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-400">No athletes found for this club.</p>
            <Link to="/planning/athletes" className="mt-2 inline-block text-xs text-blue-300 hover:text-blue-200">
              Go to Athletes
            </Link>
          </Card>
        ) : !selectedAthlete ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-400">Select an athlete to view workouts.</p>
          </Card>
        ) : loadingWorkouts ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-400" />
            <p className="text-sm text-zinc-400">Loading athlete workouts...</p>
          </Card>
        ) : overviewRows.length === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-400">No workouts yet.</p>
          </Card>
        ) : (
          <>
            <Card className="hidden overflow-hidden border-zinc-800 bg-zinc-900/60 md:block">
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-zinc-900/90 text-left text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Workout</th>
                      <th className="px-4 py-3 font-medium">Date</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Distance</th>
                      <th className="px-4 py-3 font-medium">Time</th>
                      <th className="px-4 py-3 font-medium">Avg Pace</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overviewRows.map((row) => (
                      <tr
                        key={row.id}
                        className="cursor-pointer border-t border-zinc-800/80 transition-colors hover:bg-zinc-800/45"
                        onClick={() => openRow(row)}
                      >
                        <td className="px-4 py-3 font-medium text-zinc-100">{row.title}</td>
                        <td className="px-4 py-3 text-zinc-300">{formatAppDate(row.date) || '—'}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${getStatusClass(row.status)}`}>
                            {getStatusLabel(row.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-zinc-300">{formatMetric(formatDistanceMeters(row.distanceMeters ?? 0))}</td>
                        <td className="px-4 py-3 text-zinc-300">{formatMetric(row.durationSeconds ? formatDurationHms(row.durationSeconds) : '')}</td>
                        <td className="px-4 py-3 text-zinc-300">{formatMetric(row.avgPace)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <div className="space-y-2 md:hidden">
              {overviewRows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => openRow(row)}
                  className="w-full min-w-0 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 text-left transition-colors hover:border-zinc-700 hover:bg-zinc-900"
                >
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-base font-semibold leading-6 text-zinc-100">{row.title}</p>
                      <p className="mt-1 text-sm text-zinc-400">{formatAppDate(row.date) || '—'}</p>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium ${getStatusClass(row.status)}`}>
                      {getStatusLabel(row.status)}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="min-w-0 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                        <Route className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                        Distance
                      </div>
                      <p className="mt-2 text-sm font-semibold text-white">{formatMetric(formatDistanceMeters(row.distanceMeters ?? 0))}</p>
                    </div>
                    <div className="min-w-0 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                        Time
                      </div>
                      <p className="mt-2 text-sm font-semibold text-white">
                        {formatMetric(row.durationSeconds ? formatDurationHms(row.durationSeconds) : '')}
                      </p>
                    </div>
                    <div className="min-w-0 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                        <Calendar className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                        Date
                      </div>
                      <p className="mt-2 text-sm font-semibold text-white">{formatAppDate(row.date) || '—'}</p>
                    </div>
                    <div className="min-w-0 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                        <TrendingUp className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                        Avg Pace
                      </div>
                      <p className="mt-2 text-sm font-semibold text-white">{formatMetric(row.avgPace)}</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

    </div>
  );
}
