import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { WeeklyRunningTargetDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { getAthleteWeeklyRunningTarget, getPlanningAthletes, getPlanningGroups, listAthletePlannedWorkouts, listCoachAssignments, updateAthleteWeeklyRunningTarget } from '../api/coach';
import { toApiError } from '../api/client';
import type { AssignedWorkout, Athlete, AthleteGroup, AthletePlannedWorkoutsQuery, CoachAssignmentsQuery, WorkoutStep } from '../api/planning-contracts';
import { fetchWorkouts } from '../api/runcompare';
import { DateRangeFields } from '../components/DateRangeFields';
import { LoadingState } from '../components/LoadingState';
import { buildWorkoutPreviewItems } from '../components/planning/workout-preview';
import { AssignedWorkoutInlineDetails } from '../components/planning/AssignedWorkoutPresentation';
import { SortableColumnHeader, parseDateSortValue, useSortableRows, type SortValue } from '../components/table/sorting';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { Label } from '../components/ui/label';
import { WorkoutOverviewList } from '../components/workouts/WorkoutOverviewList';
import { getPlanningSession } from '../planning-session';
import { formatAppDate, formatDistanceKmValue, formatDistanceMeters, formatDurationHms } from '../utils/formatters';
import {
  getRunOrigin,
  getRunOriginLabel,
  isRunningWorkoutSummary,
  matchesWorkoutFilters,
  type RunOrigin,
  type WorkoutSourceFilter,
} from '../utils/runningActivities';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { withBackNavigation } from '../navigation/backNavigation';
import { AthleteGoalSummary } from '../components/planning/AthleteGoalSummary';

type AthleteViewFilters = {
  dateFrom: string;
  dateTo: string;
};

type OverviewStatus = 'completed' | 'scheduled' | 'cancelled';
type OverviewMode = 'athlete' | 'group';
type GroupSortKey = 'workout' | 'date';

type AthleteWorkoutOverviewRow = {
  id: string;
  title: string;
  date: string;
  status: OverviewStatus;
  distanceMeters: number | null;
  durationSeconds: number | null;
  avgPace: string;
  actualRunDistanceKm: number | null;
  actualRunDurationSeconds: number | null;
  actualRunAvgPaceSecondsPerKm: number | null;
  activityId: string | null;
  assignedWorkoutId: string | null;
  plannedWorkoutKey: string | null;
  comparisonAvailable: boolean;
  origin?: RunOrigin;
  plannedDetails: AssignedWorkout | null;
};

type GroupWorkoutOverviewRow = {
  id: string;
  title: string;
  date: string;
  notes: string;
  steps: WorkoutStep[];
};

const EMPTY_METRIC = '\u2014';
function emptyFilters(): AthleteViewFilters {
  return {
    dateFrom: '',
    dateTo: '',
  };
}

function athleteDisplay(athlete: Athlete) {
  return athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim() || athlete.email;
}

function groupDisplay(group: AthleteGroup) {
  return group.name || 'Unnamed group';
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
    actualRunDistanceKm: workout.actualRunDistanceKm ?? null,
    actualRunDurationSeconds: workout.actualRunDurationSeconds ?? null,
    actualRunAvgPaceSecondsPerKm: workout.actualRunAvgPaceSecondsPerKm ?? null,
    activityId: workout.activityId,
    assignedWorkoutId: assignment?.assignedWorkoutId ?? null,
    plannedWorkoutKey: assignment?.plannedWorkoutKey ?? null,
    comparisonAvailable: Boolean(assignment?.plannedWorkoutKey && workout.activityId),
    origin: assignment ? 'planned' : getRunOrigin(workout),
    plannedDetails: assignment,
  };
}

function toFallbackCompletedOverviewRow(assignment: AssignedWorkout): AthleteWorkoutOverviewRow {
  return {
    id: assignment.assignedWorkoutId,
    title: assignment.name,
    date: assignment.completedAt || assignment.scheduledDate,
    status: 'completed',
    distanceMeters: null,
    durationSeconds: null,
    avgPace: '',
    actualRunDistanceKm: null,
    actualRunDurationSeconds: null,
    actualRunAvgPaceSecondsPerKm: null,
    activityId: assignment.garminActivityId ?? null,
    assignedWorkoutId: assignment.assignedWorkoutId,
    plannedWorkoutKey: assignment.plannedWorkoutKey ?? null,
    comparisonAvailable: Boolean(assignment.plannedWorkoutKey && assignment.garminActivityId),
    origin: 'planned',
    plannedDetails: assignment,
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
    distanceMeters: null,
    durationSeconds: null,
    avgPace: '',
    actualRunDistanceKm: null,
    actualRunDurationSeconds: null,
    actualRunAvgPaceSecondsPerKm: null,
    activityId: assignment.garminActivityId ?? null,
    assignedWorkoutId: assignment.assignedWorkoutId,
    plannedWorkoutKey: assignment.plannedWorkoutKey ?? null,
    comparisonAvailable: false,
    origin: 'planned',
    plannedDetails: assignment,
  };
}

function formatMetric(value: string | null | undefined) {
  return value && value.trim() ? value : EMPTY_METRIC;
}

function isActualCompletedRow(row: AthleteWorkoutOverviewRow) {
  return row.status === 'completed' && Boolean(row.activityId);
}

function formatRowDistance(row: AthleteWorkoutOverviewRow) {
  if (!isActualCompletedRow(row) || !row.distanceMeters || row.distanceMeters <= 0) {
    return EMPTY_METRIC;
  }

  return formatMetric(formatDistanceMeters(row.distanceMeters));
}

function formatRowTime(row: AthleteWorkoutOverviewRow) {
  if (!isActualCompletedRow(row) || !row.durationSeconds || row.durationSeconds <= 0) {
    return EMPTY_METRIC;
  }

  return formatMetric(formatDurationHms(row.durationSeconds));
}

function formatRowPace(row: AthleteWorkoutOverviewRow) {
  return isActualCompletedRow(row) ? formatMetric(row.avgPace) : EMPTY_METRIC;
}

function formatSummaryDuration(totalSeconds: number) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  return [hours, minutes, seconds].map((value) => value.toString().padStart(2, '0')).join(':');
}

function getGroupSortValue(row: GroupWorkoutOverviewRow, key: GroupSortKey): SortValue {
  if (key === 'date') {
    return parseDateSortValue(row.date);
  }

  return row.title;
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

  for (const workout of completedWorkouts.filter(isRunningWorkoutSummary)) {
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

function buildGroupOverviewRows(assignments: AssignedWorkout[]) {
  const rowsByKey = new Map<string, GroupWorkoutOverviewRow>();

  assignments.forEach((assignment) => {
    const key = [
      assignment.assignmentBatchId || assignment.assignedWorkoutId,
      assignment.plannedWorkoutId,
      assignment.scheduledDate,
      assignment.name,
    ].join('|');

    if (rowsByKey.has(key)) {
      return;
    }

    rowsByKey.set(key, {
      id: key,
      title: assignment.name,
      date: assignment.scheduledDate,
      notes: assignment.notes || '',
      steps: assignment.resolvedSteps || [],
    });
  });

  return Array.from(rowsByKey.values()).sort((left, right) => compareDatesDescending(left.date, right.date));
}

export function PlanningAthleteView() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { clubId } = getPlanningSession();
  const [overviewMode, setOverviewMode] = useState<OverviewMode>('athlete');
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [selectedAthleteId, setSelectedAthleteId] = useState(() => searchParams.get('athleteId')?.trim() || '');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [workoutSource, setWorkoutSource] = useState<WorkoutSourceFilter>('coach');
  const [filters, setFilters] = useState<AthleteViewFilters>(emptyFilters);
  const [assignments, setAssignments] = useState<AssignedWorkout[]>([]);
  const [completedWorkouts, setCompletedWorkouts] = useState<WorkoutSummaryListItemDto[]>([]);
  const [loadingTargets, setLoadingTargets] = useState(false);
  const [loadingWorkouts, setLoadingWorkouts] = useState(false);
  const [error, setError] = useState('');
  const [groupPreviewRow, setGroupPreviewRow] = useState<GroupWorkoutOverviewRow | null>(null);
  const [weeklyTarget, setWeeklyTarget] = useState<WeeklyRunningTargetDto | null>(null);
  const [targetInput, setTargetInput] = useState('');
  const [savingTarget, setSavingTarget] = useState(false);
  const [targetError, setTargetError] = useState('');
  const [expandedWorkoutIds, setExpandedWorkoutIds] = useState<Set<string>>(() => new Set());

  const selectedAthlete = useMemo(
    () => athletes.find((athlete) => athlete.athleteId === selectedAthleteId) ?? null,
    [athletes, selectedAthleteId],
  );

  const selectedGroup = useMemo(
    () => groups.find((group) => group.groupId === selectedGroupId) ?? null,
    [groups, selectedGroupId],
  );

  const sortedAthletes = useMemo(
    () => [...athletes].sort((a, b) => athleteDisplay(a).localeCompare(athleteDisplay(b))),
    [athletes],
  );

  const sortedGroups = useMemo(
    () => [...groups].sort((a, b) => groupDisplay(a).localeCompare(groupDisplay(b))),
    [groups],
  );

  const overviewRows = useMemo(
    () => buildOverviewRows(assignments, completedWorkouts),
    [assignments, completedWorkouts],
  );

  const groupOverviewRows = useMemo(
    () => buildGroupOverviewRows(assignments),
    [assignments],
  );
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const filteredOverviewRows = useMemo(
    () => overviewRows.filter((row) => matchesWorkoutFilters(row.title, row.origin, workoutSource, normalizedSearchQuery)),
    [normalizedSearchQuery, overviewRows, workoutSource],
  );
  const filteredGroupOverviewRows = useMemo(
    () => groupOverviewRows.filter((row) => !normalizedSearchQuery || row.title.toLowerCase().includes(normalizedSearchQuery)),
    [groupOverviewRows, normalizedSearchQuery],
  );
  const {
    sortedRows: sortedGroupOverviewRows,
    sortState: groupSortState,
    setSort: setGroupSort,
  } = useSortableRows({
    rows: filteredGroupOverviewRows,
    initialSort: { key: 'date', direction: 'desc' },
    getValue: getGroupSortValue,
    tieBreaker: (left, right) => left.title.localeCompare(right.title, undefined, { sensitivity: 'base' }),
  });
  const groupPreviewItems = useMemo(
    () => (groupPreviewRow ? buildWorkoutPreviewItems(groupPreviewRow.steps) : []),
    [groupPreviewRow],
  );

  const completedSummary = useMemo(() => {
    const actualCompletedIds = new Set(
      completedWorkouts.map((workout) => workout.activityId).filter((activityId): activityId is string => Boolean(activityId)),
    );
    const countedActivityIds = new Set<string>();
    let totalDistanceMeters = 0;
    let totalTimeSeconds = 0;
    let runs = 0;

    filteredOverviewRows.forEach((row) => {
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
  }, [completedWorkouts, filteredOverviewRows]);

  const loadTargets = useCallback(async () => {
    try {
      setLoadingTargets(true);
      setError('');
      const [athleteResponse, groupResponse] = await Promise.all([
        getPlanningAthletes(clubId),
        getPlanningGroups(clubId),
      ]);

      setAthletes(athleteResponse.items);
      setGroups(groupResponse.items);

      if (!selectedAthleteId && athleteResponse.items.length > 0) {
        setSelectedAthleteId(athleteResponse.items[0].athleteId);
      } else if (selectedAthleteId && !athleteResponse.items.some((athlete) => athlete.athleteId === selectedAthleteId)) {
        setSelectedAthleteId('');
      }

      if (!selectedGroupId && groupResponse.items.length > 0) {
        setSelectedGroupId(groupResponse.items[0].groupId);
      } else if (selectedGroupId && !groupResponse.items.some((group) => group.groupId === selectedGroupId)) {
        setSelectedGroupId('');
      }
    } catch (err) {
      setError(toApiError(err).message);
      setAthletes([]);
      setGroups([]);
      setSelectedAthleteId('');
      setSelectedGroupId('');
    } finally {
      setLoadingTargets(false);
    }
  }, [clubId, selectedAthleteId, selectedGroupId]);

  const loadWorkouts = useCallback(async () => {
    if (overviewMode === 'athlete' && !selectedAthlete) {
      setAssignments([]);
      setCompletedWorkouts([]);
      return;
    }

    if (overviewMode === 'group' && !selectedGroup) {
      setAssignments([]);
      setCompletedWorkouts([]);
      return;
    }

    try {
      setLoadingWorkouts(true);
      setError('');

      if (overviewMode === 'group' && selectedGroup) {
        const query: CoachAssignmentsQuery = {
          clubId,
          groupId: selectedGroup.groupId,
        };

        if (filters.dateFrom) query.dateFrom = filters.dateFrom;
        if (filters.dateTo) query.dateTo = filters.dateTo;

        const assignmentResponse = await listCoachAssignments(query);
        setAssignments(assignmentResponse.items);
        setCompletedWorkouts([]);
        return;
      }

      if (!selectedAthlete) {
        setAssignments([]);
        setCompletedWorkouts([]);
        return;
      }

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
  }, [clubId, filters.dateFrom, filters.dateTo, overviewMode, selectedAthlete, selectedGroup]);

  useEffect(() => {
    void loadTargets();
  }, [loadTargets]);

  useEffect(() => {
    void loadWorkouts();
  }, [loadWorkouts]);

  useEffect(() => {
    setExpandedWorkoutIds(new Set());
  }, [overviewMode, selectedAthleteId, selectedGroupId]);

  const toggleWorkoutDetails = (workoutId: string) => {
    setExpandedWorkoutIds((current) => {
      const next = new Set(current);
      if (next.has(workoutId)) next.delete(workoutId);
      else next.add(workoutId);
      return next;
    });
  };

  useEffect(() => {
    if (overviewMode !== 'athlete' || !selectedAthleteId) {
      setWeeklyTarget(null);
      setTargetInput('');
      return;
    }
    void getAthleteWeeklyRunningTarget(selectedAthleteId)
      .then((value) => {
        setWeeklyTarget(value);
        setTargetInput(value.targetKm?.toString() ?? '');
        setTargetError('');
      })
      .catch((err) => setTargetError(toApiError(err).message));
  }, [overviewMode, selectedAthleteId]);

  const saveWeeklyTarget = async () => {
    const value = Number(targetInput);
    if (!Number.isFinite(value) || value <= 0 || value > 300) {
      setTargetError('Enter a target greater than 0 and no more than 300 km.');
      return;
    }
    try {
      setSavingTarget(true);
      setTargetError('');
      const result = await updateAthleteWeeklyRunningTarget(selectedAthleteId, value);
      setWeeklyTarget(result);
      setTargetInput(result.targetKm?.toString() ?? '');
    } catch (err) {
      setTargetError(toApiError(err).message);
    } finally {
      setSavingTarget(false);
    }
  };

  const setFilter = (key: keyof AthleteViewFilters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const resetFilters = () => {
    setSearchQuery('');
    setWorkoutSource('coach');
    setFilters(emptyFilters());
  };

  const showAthleteSummary = overviewMode === 'athlete' && selectedAthlete && !loadingWorkouts;
  const hasSelectableTarget = overviewMode === 'athlete' ? Boolean(selectedAthlete) : Boolean(selectedGroup);
  const activeRowsCount = overviewMode === 'athlete' ? filteredOverviewRows.length : filteredGroupOverviewRows.length;

  const openRow = (row: AthleteWorkoutOverviewRow) => {
    const athleteEmail = selectedAthlete?.email?.trim() || '';
    if (!athleteEmail) {
      setError('Select an athlete before opening workout details.');
      return;
    }

    const athleteOverviewRoute = `/planning/athlete-view?athleteId=${encodeURIComponent(selectedAthleteId)}`;

    if (row.status === 'completed' && row.activityId) {
      navigate(`/workout/${row.activityId}`, {
        state: withBackNavigation({
          workoutTitle: row.title,
          comparisonAvailable: row.comparisonAvailable,
          plannedWorkoutKey: row.plannedWorkoutKey,
          athleteEmail,
          clubId,
          source: 'coach-athlete-overview',
        }, { to: athleteOverviewRoute, label: 'Athlete Workouts' }),
      });
      return;
    }

    if (row.assignedWorkoutId) {
      navigate(`/workouts/scheduled/${row.assignedWorkoutId}`, {
        state: withBackNavigation({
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
        }, { to: athleteOverviewRoute, label: 'Athlete Workouts' }),
      });
      return;
    }

    setError('This workout cannot be opened yet because its details are not available.');
  };

  return (
      <div className="min-h-screen overflow-x-hidden bg-zinc-950 pb-24 text-white">
        <div className="px-4 pb-4 pt-8 pt-safe">
          <PageBackNavigation
            fallback={{ to: '/planning/athletes', label: 'Athletes' }}
            allowedOrigins={[{ to: '/planning', label: 'Planning' }]}
            className="mb-2"
          />
          <h1 className="text-2xl font-bold">Athlete Workouts Overview</h1>
        <p className="mt-2 text-sm text-zinc-400">Completed and scheduled workouts by athlete or group.</p>
      </div>

      <div className="space-y-3 overflow-x-hidden px-4">
        {error ? (
          <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card>
        ) : null}

        <Card className="relative w-full max-w-full min-w-0 space-y-3 overflow-visible border-zinc-800 bg-zinc-900/60 p-3 box-border">
          <div className="space-y-2">
            <Label>View by</Label>
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-1">
              <button
                type="button"
                onClick={() => setOverviewMode('athlete')}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  overviewMode === 'athlete' ? 'bg-blue-500 text-white' : 'text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                Athlete
              </button>
              <button
                type="button"
                onClick={() => setOverviewMode('group')}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  overviewMode === 'group' ? 'bg-blue-500 text-white' : 'text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                Group
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <Label>{overviewMode === 'athlete' ? 'Athlete' : 'Group'}</Label>
            {overviewMode === 'athlete' ? (
              <select
                value={selectedAthleteId}
                onChange={(event) => setSelectedAthleteId(event.target.value)}
                className="h-9 w-full max-w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 box-border md:text-sm"
                disabled={loadingTargets || sortedAthletes.length === 0}
              >
                <option value="">Select athlete</option>
                {sortedAthletes.map((athlete) => (
                  <option key={athlete.athleteId} value={athlete.athleteId}>
                    {athleteDisplay(athlete)} ({athlete.email})
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={selectedGroupId}
                onChange={(event) => setSelectedGroupId(event.target.value)}
                className="h-9 w-full max-w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 box-border md:text-sm"
                disabled={loadingTargets || sortedGroups.length === 0}
              >
                <option value="">Select group</option>
                {sortedGroups.map((group) => (
                  <option key={group.groupId} value={group.groupId}>
                    {groupDisplay(group)} ({group.memberCount} athletes)
                  </option>
                ))}
              </select>
            )}
          </div>

          {overviewMode === 'athlete' && selectedAthlete ? (
            <AthleteGoalSummary athlete={selectedAthlete} />
          ) : null}

          <div className={`grid min-w-0 gap-3 ${overviewMode === 'athlete' ? 'sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]' : ''}`}>
            {overviewMode === 'athlete' ? (
              <div className="min-w-0 space-y-1">
                <Label htmlFor="athlete-workout-source">Source</Label>
                <select
                  id="athlete-workout-source"
                  value={workoutSource}
                  onChange={(event) => setWorkoutSource(event.target.value as WorkoutSourceFilter)}
                  className="h-10 w-full min-w-0 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-base text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500 md:text-sm"
                >
                  <option value="coach">Coach Workouts</option>
                  <option value="all">All</option>
                  <option value="garmin">Garmin Runs</option>
                </select>
              </div>
            ) : null}
            <div className="min-w-0 space-y-1">
              <Label htmlFor="athlete-workout-search">Filter workouts</Label>
              <div className="relative min-w-0">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="athlete-workout-search"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search by workout name..."
                  className="h-10 w-full min-w-0 rounded-lg border border-zinc-700 bg-zinc-950 py-2 pl-10 pr-3 text-base text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-500 md:text-sm"
                />
              </div>
            </div>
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

        {showAthleteSummary ? (
          <>
          <Card className="space-y-3 border-zinc-800 bg-zinc-950 p-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-white">Weekly Running Target</p>
                <p className="text-xs text-zinc-500">Current week · Sunday-Saturday</p>
              </div>
              <div className="flex items-end gap-2">
                <div>
                  <Label htmlFor="weekly-running-target">Target (km)</Label>
                  <input id="weekly-running-target" type="number" min="0.01" max="300" step="0.1" value={targetInput} onChange={(event) => setTargetInput(event.target.value)} className="mt-1 h-9 w-32 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-white md:text-sm" />
                </div>
                <Button type="button" size="sm" onClick={() => void saveWeeklyTarget()} disabled={savingTarget}>{savingTarget ? 'Saving…' : 'Save target'}</Button>
              </div>
            </div>
            {targetError ? <p className="text-xs text-red-300">{targetError}</p> : null}
            <div className="grid grid-cols-3 gap-2 text-sm">
              <div><p className="text-xs text-zinc-500">Target</p><p className="font-semibold">{weeklyTarget?.hasTarget ? `${formatDistanceKmValue(weeklyTarget.targetKm ?? 0)} km` : 'Not set'}</p></div>
              <div><p className="text-xs text-zinc-500">Completed</p><p className="font-semibold">{formatDistanceKmValue(weeklyTarget?.completedKm ?? 0)} km</p></div>
              <div><p className="text-xs text-zinc-500">Remaining</p><p className="font-semibold">{weeklyTarget?.remainingKm == null ? '—' : `${formatDistanceKmValue(weeklyTarget.remainingKm)} km`}</p></div>
            </div>
          </Card>
          <div className="grid grid-cols-3 gap-2 md:gap-3">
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
          </>
        ) : null}

        {loadingTargets ? (
          <LoadingState cardClassName="border-zinc-800 bg-zinc-900/60" />
        ) : overviewMode === 'athlete' && sortedAthletes.length === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-400">No athletes found for this club.</p>
            <Link to="/planning/athletes" className="mt-2 inline-block text-xs text-blue-300 hover:text-blue-200">
              Go to Athletes
            </Link>
          </Card>
        ) : overviewMode === 'group' && sortedGroups.length === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-400">No groups found for this club.</p>
            <Link to="/planning/groups" className="mt-2 inline-block text-xs text-blue-300 hover:text-blue-200">
              Go to Groups
            </Link>
          </Card>
        ) : !hasSelectableTarget ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-400">Select an {overviewMode} to view workouts.</p>
          </Card>
        ) : loadingWorkouts ? (
          <LoadingState cardClassName="border-zinc-800 bg-zinc-900/60" />
        ) : activeRowsCount === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <p className="text-sm text-zinc-400">
              {searchQuery.trim() ? 'No workouts match the current filters.' : 'No workouts yet.'}
            </p>
          </Card>
        ) : overviewMode === 'group' ? (
          <Card className="w-full min-w-0 max-w-full overflow-hidden border-zinc-800 bg-zinc-900/60">
            <p className="border-b border-zinc-800/80 px-3 py-2 text-[11px] text-zinc-500 sm:hidden">
              Swipe horizontally to view the full table.
            </p>
            <div className="relative w-full min-w-0 max-w-full overflow-hidden">
              <div
                className="w-full max-w-full overflow-x-auto overflow-y-hidden overscroll-x-contain [touch-action:pan-x]"
                role="region"
                aria-label="Group workout table"
                tabIndex={0}
              >
              <table className="w-full min-w-[360px] text-sm">
                <thead className="bg-zinc-900/90 text-left text-zinc-400">
                  <tr>
                    <SortableColumnHeader sortKey="workout" sortState={groupSortState} onSort={setGroupSort}>Workout</SortableColumnHeader>
                    <SortableColumnHeader sortKey="date" sortState={groupSortState} onSort={setGroupSort}>Date</SortableColumnHeader>
                  </tr>
                </thead>
                <tbody>
                  {sortedGroupOverviewRows.map((row) => (
                    <tr
                      key={row.id}
                      className="cursor-pointer border-t border-zinc-800/80 transition-colors hover:bg-zinc-800/45"
                      onClick={() => setGroupPreviewRow(row)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setGroupPreviewRow(row);
                        }
                      }}
                      tabIndex={0}
                    >
                      <td className="min-w-48 px-3 py-2.5 font-medium text-zinc-100 sm:px-4 sm:py-3">{row.title}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-zinc-300 sm:px-4 sm:py-3" dir="ltr">{formatAppDate(row.date) || EMPTY_METRIC}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </Card>
        ) : (
          <WorkoutOverviewList
            showRunAveragePace
            rows={filteredOverviewRows.map((row) => ({
              ...row,
              hasActualMetrics: isActualCompletedRow(row),
              origin: row.origin,
              showOrigin: false,
              statusLabel: row.origin === 'garmin' ? getRunOriginLabel(row.origin) : undefined,
            }))}
            onRowClick={openRow}
            isRowExpanded={(row) => expandedWorkoutIds.has(row.id)}
            renderExpandedRow={(row) => {
              if (row.origin === 'garmin') {
                return <p className="text-sm text-zinc-300">No planned workout details. This run was imported from Garmin.</p>;
              }
              return row.plannedDetails
                ? <AssignedWorkoutInlineDetails workout={row.plannedDetails} />
                : <p className="text-sm text-red-300">Could not load workout details. Please try again.</p>;
            }}
            renderRowActions={(row) => {
              const expanded = expandedWorkoutIds.has(row.id);
              return (
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  aria-label={expanded ? 'Collapse workout details' : 'Expand workout details'}
                  aria-expanded={expanded}
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleWorkoutDetails(row.id);
                  }}
                  className="h-7 w-7 shrink-0 border-zinc-700 bg-zinc-900/80 text-zinc-200 hover:bg-zinc-800"
                >
                  {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                </Button>
              );
            }}
          />
        )}
      </div>

      <Dialog open={Boolean(groupPreviewRow)} onOpenChange={(open) => (!open ? setGroupPreviewRow(null) : null)}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-zinc-800 bg-zinc-950 text-white sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Workout Preview</DialogTitle>
          </DialogHeader>

          {groupPreviewRow ? (
            <Card className="space-y-3 border-zinc-800 bg-zinc-900/60 p-3">
              <div>
                <p className="text-sm font-semibold text-zinc-100">{groupPreviewRow.title}</p>
                <p className="mt-1 text-xs text-zinc-500">Date: {formatAppDate(groupPreviewRow.date) || EMPTY_METRIC}</p>
                {groupPreviewRow.notes.trim() ? (
                  <p className="mt-2 whitespace-pre-wrap text-xs text-zinc-400">{groupPreviewRow.notes.trim()}</p>
                ) : null}
              </div>

              <div className="space-y-1.5 border-t border-zinc-800 pt-2">
                {groupPreviewItems.length === 0 ? (
                  <p className="text-xs text-zinc-500">No workout steps available.</p>
                ) : (
                  groupPreviewItems.map((item, index) => (
                    <div key={`${item.label}-${index}`} className={item.nested ? 'pl-4' : ''}>
                      <p className="text-sm font-medium leading-5 text-zinc-200">{item.label}</p>
                      {item.details ? <p className="pl-3 text-sm leading-5 text-zinc-400">{item.details}</p> : null}
                    </div>
                  ))
                )}
              </div>
            </Card>
          ) : null}
        </DialogContent>
      </Dialog>

    </div>
  );
}
