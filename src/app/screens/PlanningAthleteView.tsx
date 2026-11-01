import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { t, tn } from '../i18n/i18n.ts';
import { ChevronDown, ChevronUp, Pencil, Search } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import type { AthleteFeedbackDto, AthleteTrainingProfileDto, TrainingLoadResponseDto, WeeklyRunningTargetDto, WorkoutSummaryListItemDto, WorkoutThreadUnreadItemDto } from '../api/contracts';
import {
  getAthleteWeeklyRunningTarget,
  getCoachAthleteFitness,
  getCoachAthleteTrainingLoad,
  getCoachAthleteTrainingProfile,
  getCoachAthleteWeeklySummary,
  getPlanningAthletes,
  getPlanningGroups,
  listAthletePlannedWorkouts,
  listCoachAssignments,
  updateAthleteWeeklyRunningTarget,
  markCoachWorkoutSeen,
} from '../api/coach';
import { toApiError } from '../api/client';
import type { AssignedWorkout, Athlete, AthleteGroup, AthletePlannedWorkoutsQuery, AthleteWeeklySummaryResponse, CoachAssignmentsQuery, WorkoutStep } from '../api/planning-contracts';
import { fetchWorkouts } from '../api/runcompare';
import { fetchUnreadWorkoutThreads } from '../api/workout-threads';
import { DateRangeFields } from '../components/DateRangeFields';
import { buildWorkoutPreviewItems } from '../components/planning/workout-preview';
import { AssignedWorkoutInlineDetails } from '../components/planning/AssignedWorkoutPresentation';
import { SortableColumnHeader, parseDateSortValue, useSortableRows, type SortValue } from '../components/table/sorting';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { WorkoutOverviewList } from '../components/workouts/WorkoutOverviewList';
import { AthleteFeedbackDetails } from '../components/workouts/AthleteFeedback';
import { HealthDeclarationCard } from '../components/health/HealthDeclarationCard';
import { PaymentPlanCard } from '../components/payments/PaymentPlanCard';
import { AccountSwitchCard } from '../components/coach/athlete-view/AccountSwitchCard';
import {
  CollapsibleCard,
  GlassAvatar,
  GlassCard,
  GlassEmptyState,
  GlassLoadingState,
  PageHeader,
  StatTile,
  ToneBadge,
} from '../components/glass';
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import { WeekNavigator } from '../components/coach/WeekNavigator';
import {
  HrZonesCard,
  TrainingLoadCard,
  VdotPacesCard,
  WeekComplianceCard,
  WeekTargetCard,
  WeekWorkoutsCard,
  type Loadable,
} from '../components/coach/CoachAthleteInsights';
import { getWeekStart, isEndpointUnavailable, toLocalIsoDay, type WeekWorkoutRow } from '../utils/coachGlass';
import { getPlanningSession } from '../planning-session';
import { formatAppDate, formatDistance, formatDuration, formatPaceText } from '../utils/formatters';
import {
  getRunOrigin,
  getRunOriginLabel,
  isRunningWorkoutSummary,
  matchesWorkoutFilters,
  type RunOrigin,
  type WorkoutSourceFilter,
} from '../utils/runningActivities';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { COACH_TODAY_ORIGIN, resolveBackNavigation, withBackNavigation } from '../navigation/backNavigation';
import {
  athleteViewSearch,
  athleteViewTabSearch,
  readAthleteViewParams,
  readAthleteViewTab,
  type AthleteViewTab,
} from '../navigation/athleteViewUrl.ts';
import { AthleteActionsMenu } from '../components/coach/athlete-view/AthleteActionsMenu';
import { AthleteBasicsCard } from '../components/coach/athlete-view/AthleteBasicsCard';
import { AthleteConversationsTab, conversationKey, type ConversationRow } from '../components/coach/athlete-view/AthleteConversationsTab';
import { parseThreadKey } from '../utils/needsAttention';
import { AthleteSideColumn } from '../components/coach/athlete-view/AthleteSideColumn';
import { AthleteViewTabs, athletePanelId, athleteTabId } from '../components/coach/athlete-view/AthleteViewTabs';
import { AthletePainCard } from '../components/coach/athlete-view/AthletePainCard';
import { PlannedVsDoneCard } from '../components/coach/athlete-view/PlannedVsDoneCard';
import { recentPainReports } from '../utils/painReports';
import { MeRunnerCard } from '../components/me/MeSections';
import { AthleteGoalSummary } from '../components/planning/AthleteGoalSummary';
import { buildAssignWorkoutPath } from '../components/planning/assign-athlete-link';
import { FitnessCard, type FitnessLoad } from '../components/fitness/FitnessCard';
import { GoalsTimelineCard } from '../components/goals/GoalsTimelineCard';
import { AthleteEventsCard } from '../components/calendar-events/AthleteEventsCard';
import { AthleteMetricsCard } from '../components/metrics/AthleteMetricsCard';
import { useCalendarEvents } from '../components/calendar-events/useCalendarEvents';
import { describeNextRace, eventsForAthlete, nextRace } from '../components/calendar-events/calendar-events';
import { AppSelect } from '../components/glass';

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
  /** The planned workout's short code, shown as a chip (coach view). */
  code?: string;
  /** B14-lite: the athlete's feedback on the run (read-only for the coach). */
  athleteFeedback?: AthleteFeedbackDto | null;
};

type GroupWorkoutOverviewRow = {
  id: string;
  title: string;
  date: string;
  notes: string;
  steps: WorkoutStep[];
};

const EMPTY_METRIC = '\u2014';
/** Rows of the previous-weeks list shown at first; "Show more" adds the same number. */
const HISTORY_STEP = 15;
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
  return group.name || t('Unnamed group');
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
    code: assignment?.code ?? '',
    athleteFeedback: workout.athleteFeedback ?? null,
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
    code: assignment?.code ?? '',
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
    code: assignment?.code ?? '',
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

  return formatMetric(formatDistance(row.distanceMeters / 1000));
}

function formatRowTime(row: AthleteWorkoutOverviewRow) {
  if (!isActualCompletedRow(row) || !row.durationSeconds || row.durationSeconds <= 0) {
    return EMPTY_METRIC;
  }

  return formatMetric(formatDuration(row.durationSeconds));
}

function formatRowPace(row: AthleteWorkoutOverviewRow) {
  return isActualCompletedRow(row) ? formatMetric(formatPaceText(row.avgPace)) : EMPTY_METRIC;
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
  const [searchParams, setSearchParams] = useSearchParams();
  const { clubId, coachEmail } = getPlanningSession();
  // Who and how the coach is viewing lives in the URL (athleteId, view, groupId, tab).
  const [initialView] = useState(() => readAthleteViewParams(searchParams.toString()));
  const [focusConversation] = useState(() => searchParams.get('focus') === 'conversation');
  // The inbox's "reply" names the thread itself (`thread=w:{id}` / `a:{id}`).
  const [focusThread] = useState(() => parseThreadKey(searchParams.get('thread')));
  const [focusPain, setFocusPain] = useState(() => searchParams.get('focus') === 'pain');
  // The inbox's "race to approve" opens the suggested race; confirming it returns to where the coach came from.
  const location = useLocation();
  const [focusRace] = useState(() => searchParams.get('focus') === 'race');
  const returnAfterRace = () => navigate(resolveBackNavigation(location.state, COACH_TODAY_ORIGIN).to);
  const [overviewMode] = useState<OverviewMode>(initialView.view);
  const [tab, setTab] = useState<AthleteViewTab>(() => (
    // "Race to approve" opens the race in the events card, which lives on the profile tab.
    !searchParams.get('tab') && searchParams.get('focus') === 'conversation' ? 'conversations'
      : !searchParams.get('tab') && searchParams.get('focus') === 'race' ? 'profile'
        : readAthleteViewTab(searchParams.toString())
  ));
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [selectedAthleteId, setSelectedAthleteId] = useState(initialView.athleteId);
  const [selectedGroupId, setSelectedGroupId] = useState(initialView.groupId);
  const [searchQuery, setSearchQuery] = useState('');
  // Every run the athlete did, planned or not: an unplanned run hidden by a "coach workouts" default was
  // reported missing (Chen, 2026-10-31).
  const [workoutSource, setWorkoutSource] = useState<WorkoutSourceFilter>('all');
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
  const [historyVisible, setHistoryVisible] = useState(HISTORY_STEP);
  const todayIso = useMemo(() => toLocalIsoDay(), []);
  const currentWeekStart = useMemo(() => getWeekStart(todayIso), [todayIso]);
  const [summaryWeekStart, setSummaryWeekStart] = useState(currentWeekStart);
  const [weekReloadKey, setWeekReloadKey] = useState(0);
  const [weeklySummary, setWeeklySummary] = useState<Loadable<AthleteWeeklySummaryResponse>>({ status: 'idle' });
  const [currentWeekSummary, setCurrentWeekSummary] = useState<Loadable<AthleteWeeklySummaryResponse>>({ status: 'idle' });
  const [trainingProfile, setTrainingProfile] = useState<Loadable<AthleteTrainingProfileDto>>({ status: 'idle' });
  const [trainingLoad, setTrainingLoad] = useState<Loadable<TrainingLoadResponseDto>>({ status: 'idle' });
  const [fitness, setFitness] = useState<FitnessLoad>({ status: 'idle' });
  const [fitnessReloadKey, setFitnessReloadKey] = useState(0);
  const [profileReloadKey, setProfileReloadKey] = useState(0);
  const [unreadItems, setUnreadItems] = useState<WorkoutThreadUnreadItemDto[]>([]);
  const [unreadReloadKey, setUnreadReloadKey] = useState(0);
  const [autoOpenKey, setAutoOpenKey] = useState('');

  // Write the view back without adding history entries, so Back from a workout returns to it.
  useEffect(() => {
    const currentSearch = searchParams.toString() ? `?${searchParams.toString()}` : '';
    const nextSearch = athleteViewTabSearch(
      tab,
      athleteViewSearch(
        { view: overviewMode, athleteId: selectedAthleteId, groupId: selectedGroupId },
        currentSearch,
      ),
    );
    if (nextSearch !== currentSearch) {
      setSearchParams(new URLSearchParams(nextSearch), { replace: true });
    }
    // Only a selection change writes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overviewMode, selectedAthleteId, selectedGroupId, tab]);

  const selectedAthlete = useMemo(
    () => athletes.find((athlete) => athlete.athleteId === selectedAthleteId) ?? null,
    [athletes, selectedAthleteId],
  );

  const selectedGroup = useMemo(
    () => groups.find((group) => group.groupId === selectedGroupId) ?? null,
    [groups, selectedGroupId],
  );

  // Races, notes and unavailable spans of the next half year: the card below and "Next race" in the header.
  const eventsTo = useMemo(() => new Date(Date.parse(`${todayIso}T00:00:00Z`) + 180 * 86_400_000).toISOString().slice(0, 10), [todayIso]);
  const athleteEvents = useCalendarEvents(
    overviewMode === 'athlete' && selectedAthlete ? { role: 'coach', clubId: getPlanningSession().clubId, athleteId: selectedAthlete.athleteId } : null,
    // From the shown week too, so its days carry their away days and races.
    summaryWeekStart < todayIso ? summaryWeekStart : todayIso,
    eventsTo,
  );
  const upcomingRace = nextRace(athleteEvents.events, todayIso);

  const sortedGroups = useMemo(
    () => [...groups].sort((a, b) => groupDisplay(a).localeCompare(groupDisplay(b))),
    [groups],
  );

  const overviewRows = useMemo(
    () => buildOverviewRows(assignments, completedWorkouts),
    [assignments, completedWorkouts],
  );
  // Pain the athlete reported lately, on any run (planned or not), always on top of the board.
  const painReports = useMemo(() => recentPainReports(overviewRows, todayIso), [overviewRows, todayIso]);
  useEffect(() => {
    // From the Today list's "pain" row: the pain card leads the board, so the page opens at the top (athlete, tabs,
    // then the card) instead of scrolling the header away; it scrolls only when the card starts low, and glows once.
    if (!focusPain || !painReports.length) return;
    const card = document.getElementById('athlete-pain');
    window.scrollTo({ top: 0 });
    if (card) {
      if (card.getBoundingClientRect().top > window.innerHeight * 0.6) card.scrollIntoView({ block: 'start' });
      card.dataset.focused = 'true';
      window.setTimeout(() => { delete card.dataset.focused; }, 2400);
    }
    setFocusPain(false);
  }, [focusPain, painReports.length]);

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
      totalDistanceLabel: formatDistance(totalDistanceMeters / 1000),
      totalTimeLabel: formatDuration(totalTimeSeconds),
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
    setHistoryVisible(HISTORY_STEP);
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

  // Glass athlete sections (D3 weekly summary, D5 training profile and load). Each one fails on its
  // own: 404 / 501 render "not available yet" and the rest of the screen keeps working.
  const athleteInsightsId = overviewMode === 'athlete' ? selectedAthleteId : '';

  useEffect(() => {
    setSummaryWeekStart(currentWeekStart);
  }, [athleteInsightsId, currentWeekStart]);

  useEffect(() => {
    if (!athleteInsightsId) {
      setWeeklySummary({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setWeeklySummary({ status: 'loading' });
    // The current week goes without weekStart so the backend uses the athlete's local week.
    getCoachAthleteWeeklySummary(athleteInsightsId, summaryWeekStart === currentWeekStart ? undefined : summaryWeekStart)
      .then((data) => {
        if (!cancelled) setWeeklySummary({ status: 'ready', data });
      })
      .catch((err) => {
        if (cancelled) return;
        setWeeklySummary(isEndpointUnavailable(err) ? { status: 'unavailable' } : { status: 'error', message: toApiError(err).message });
      });
    return () => {
      cancelled = true;
    };
  }, [athleteInsightsId, currentWeekStart, summaryWeekStart, weekReloadKey]);

  // The current week on its own, for the performance tab and the side column while the board shows another week.
  useEffect(() => {
    if (!athleteInsightsId) {
      setCurrentWeekSummary({ status: 'idle' });
      return;
    }
    if (summaryWeekStart === currentWeekStart) {
      setCurrentWeekSummary(weeklySummary);
      return;
    }
    let cancelled = false;
    getCoachAthleteWeeklySummary(athleteInsightsId)
      .then((data) => {
        if (!cancelled) setCurrentWeekSummary({ status: 'ready', data });
      })
      .catch((err) => {
        if (cancelled) return;
        setCurrentWeekSummary(isEndpointUnavailable(err) ? { status: 'unavailable' } : { status: 'error', message: toApiError(err).message });
      });
    return () => {
      cancelled = true;
    };
  }, [athleteInsightsId, currentWeekStart, summaryWeekStart, weeklySummary, weekReloadKey]);

  useEffect(() => {
    if (!athleteInsightsId) {
      setTrainingProfile({ status: 'idle' });
      setTrainingLoad({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setTrainingProfile({ status: 'loading' });
    setTrainingLoad({ status: 'loading' });
    getCoachAthleteTrainingProfile(athleteInsightsId)
      .then((data) => {
        if (!cancelled) setTrainingProfile({ status: 'ready', data });
      })
      .catch((err) => {
        if (cancelled) return;
        setTrainingProfile(isEndpointUnavailable(err) ? { status: 'unavailable' } : { status: 'error', message: toApiError(err).message });
      });
    getCoachAthleteTrainingLoad(athleteInsightsId, 8)
      .then((data) => {
        if (!cancelled) setTrainingLoad({ status: 'ready', data });
      })
      .catch((err) => {
        if (cancelled) return;
        setTrainingLoad(isEndpointUnavailable(err) ? { status: 'unavailable' } : { status: 'error', message: toApiError(err).message });
      });
    return () => {
      cancelled = true;
    };
  }, [athleteInsightsId, profileReloadKey]);

  // B16: fitness, fatigue and form of the selected athlete, last 90 days.
  useEffect(() => {
    if (!athleteInsightsId) {
      setFitness({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setFitness({ status: 'loading' });
    getCoachAthleteFitness(athleteInsightsId, 90)
      .then((data) => {
        if (!cancelled) setFitness({ status: 'ready', data });
      })
      .catch((err) => {
        if (cancelled) return;
        setFitness(isEndpointUnavailable(err) ? { status: 'unavailable' } : { status: 'error', message: toApiError(err).message });
      });
    return () => {
      cancelled = true;
    };
  }, [athleteInsightsId, fitnessReloadKey]);

  // Unread messages from the athlete (one request per athlete); they feed the Conversations tab and its count.
  const selectedAthleteEmail = selectedAthlete?.email?.trim() || '';
  useEffect(() => {
    if (overviewMode !== 'athlete' || !selectedAthleteEmail) {
      setUnreadItems([]);
      return undefined;
    }
    let cancelled = false;
    fetchUnreadWorkoutThreads(selectedAthleteEmail)
      .then((result) => {
        if (cancelled) return;
        const items = result.items ?? [];
        setUnreadItems(items);
        // Opened from a "new message" alert: a single unread conversation opens at once.
        // Opened with a thread key, that thread opens even when others are unread too.
        if (focusConversation && focusThread) setAutoOpenKey(conversationKey(focusThread.kind, focusThread.id));
        else if (focusConversation && items.length === 1) setAutoOpenKey(conversationKey(items[0].kind, items[0].id));
      })
      .catch(() => { if (!cancelled) setUnreadItems([]); });
    return () => { cancelled = true; };
  }, [overviewMode, selectedAthleteEmail, focusConversation, focusThread, unreadReloadKey]);

  const saveWeeklyTarget = async () => {
    const value = Number(targetInput);
    if (!Number.isFinite(value) || value <= 0 || value > 300) {
      setTargetError(t('Enter a target greater than 0 and no more than 300 km.'));
      return;
    }
    try {
      setSavingTarget(true);
      setTargetError('');
      const result = await updateAthleteWeeklyRunningTarget(selectedAthleteId, value);
      setWeeklyTarget(result);
      setTargetInput(result.targetKm?.toString() ?? '');
      setWeekReloadKey((value) => value + 1);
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
      setError(t('Select an athlete before opening workout details.'));
      return;
    }

    const athleteOverviewRoute = `/planning/athlete-view?athleteId=${encodeURIComponent(selectedAthleteId)}`;

    if (row.status === 'completed' && row.activityId) {
      // A finished planned workout is tracked by its assignment; clear its dot on the training day.
      if (row.assignedWorkoutId) {
        markCoachWorkoutSeen({ athleteEmail, kind: 'assignment', id: row.assignedWorkoutId }).catch(() => undefined);
      }
      navigate(`/workout/${row.activityId}`, {
        state: withBackNavigation({
          workoutTitle: row.title,
          comparisonAvailable: row.comparisonAvailable,
          plannedWorkoutKey: row.plannedWorkoutKey,
          athleteEmail,
          clubId,
          source: 'coach-athlete-overview',
        }, { to: athleteOverviewRoute, label: t('Athlete') }),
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
        }, { to: athleteOverviewRoute, label: t('Athlete') }),
      });
      return;
    }

    setError(t('This workout cannot be opened yet because its details are not available.'));
  };

  // One conversation per workout: the planned workout when there is one, otherwise the run itself.
  const conversationRows = useMemo<ConversationRow[]>(() => overviewRows
    .filter((row) => row.status !== 'cancelled' && (row.status === 'completed' || (row.date || '').slice(0, 10) <= todayIso))
    .flatMap((row): ConversationRow[] => {
      const title = row.title || t('Unplanned');
      if (row.assignedWorkoutId) return [{ key: conversationKey('assignment', row.assignedWorkoutId), kind: 'assignment', id: row.assignedWorkoutId, title, date: row.date }];
      if (row.activityId) return [{ key: conversationKey('activity', row.activityId), kind: 'activity', id: row.activityId, title, date: row.date }];
      return [];
    }), [overviewRows, todayIso]);

  const openConversationWorkout = (row: ConversationRow) => {
    const match = overviewRows.find((entry) => (row.kind === 'assignment' ? entry.assignedWorkoutId === row.id : entry.activityId === row.id));
    if (match) openRow(match);
  };

  // Glass week view: the D3 weekly summary rows open through the same routes as the list rows.
  const openWeekRow = (row: WeekWorkoutRow) => {
    const assignment = assignments.find((item) => item.assignedWorkoutId === row.assignedWorkoutId) ?? null;
    const plannedWorkoutKey = assignment?.plannedWorkoutKey ?? null;
    openRow({
      id: row.assignedWorkoutId,
      title: row.name,
      date: row.date,
      status: row.activityId ? 'completed' : 'scheduled',
      distanceMeters: row.actualDistanceKm !== null ? Math.round(row.actualDistanceKm * 1000) : null,
      durationSeconds: null,
      avgPace: '',
      actualRunDistanceKm: row.actualDistanceKm,
      actualRunDurationSeconds: null,
      actualRunAvgPaceSecondsPerKm: null,
      activityId: row.activityId,
      assignedWorkoutId: row.assignedWorkoutId,
      plannedWorkoutKey,
      comparisonAvailable: Boolean(plannedWorkoutKey && row.activityId),
      origin: 'planned',
      plannedDetails: assignment,
      code: assignment?.code ?? '',
    });
  };

  const isAthleteMode = overviewMode === 'athlete' && Boolean(selectedAthlete);
  const garminConnected = trainingLoad.status === 'ready' ? trainingLoad.data.garminConnected : undefined;
  const selectedAthleteGroup = selectedAthlete
    ? sortedGroups.find((group) => group.status !== 'archived' && group.memberAthleteIds.includes(selectedAthlete.athleteId))
    : undefined;
  const headerSubtitle = isAthleteMode && selectedAthlete
    ? selectedAthlete.email
    : t('Completed and scheduled workouts by athlete or group.');
  // "Schedule workout": the one assign flow with this athlete chosen; its close (or the end) comes back to this page.
  const hereBack = `${location.pathname}${location.search}`;
  const assignWorkoutPath = buildAssignWorkoutPath(isAthleteMode ? selectedAthleteId : '', null, null, hereBack);
  const unreadRowTitle = unreadItems.length > 0
    ? conversationRows.find((row) => row.key === conversationKey(unreadItems[0].kind, unreadItems[0].id))?.title
    : undefined;
  const currentWeekData = currentWeekSummary.status === 'ready' ? currentWeekSummary.data : null;
  const visibleHistoryRows = filteredOverviewRows.slice(0, historyVisible);

  const backLink = (
    <PageBackNavigation
      fallback={{ to: '/planning/athletes', label: t('Athletes') }}
      allowedOrigins={[{ to: '/planning', label: t('Today') }]}
    />
  );

  const groupModeBody = overviewMode === 'group' ? (
    <section aria-labelledby="athlete-all-workouts" className="flex min-w-0 flex-col gap-3">
      <h2 className="g-label m-0" id="athlete-all-workouts">{t('Group workouts')}</h2>
      <GlassCard padding="sm" className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-end">
        <div className="g-field min-w-0 lg:w-96">
          <label htmlFor="athlete-view-target">{t('Group')}</label>
          <AppSelect
            id="athlete-view-target"
            value={selectedGroupId}
            onChange={(selectedValue) => setSelectedGroupId(selectedValue)}
            disabled={loadingTargets || sortedGroups.length === 0}
          >
            <option value="">{t('Select group')}</option>
            {sortedGroups.map((group) => (
              <option key={group.groupId} value={group.groupId}>
                {groupDisplay(group)} ({tn(group.memberCount, '{count} athlete', '{count} athletes')})
              </option>
            ))}
          </AppSelect>
        </div>
        <div className="g-field min-w-0 lg:flex-1">
          <label htmlFor="athlete-workout-search">{t('Filter workouts')}</label>
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-g-muted" aria-hidden="true" />
            <input
              id="athlete-workout-search"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={t('Search by workout name...')}
              className="ps-10"
            />
          </div>
        </div>
      </GlassCard>
      <GlassCard padding="sm" className="relative flex w-full min-w-0 max-w-full flex-col gap-3 overflow-visible">
        <DateRangeFields
          startDate={filters.dateFrom}
          endDate={filters.dateTo}
          onStartDateChange={(value) => setFilter('dateFrom', value)}
          onEndDateChange={(value) => setFilter('dateTo', value)}
          startLabel={t('Date from')}
          endLabel={t('Date to')}
          className="w-full min-w-0 max-w-full"
        />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="g-btn g-btn-sm" onClick={() => void loadWorkouts()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Refresh')}
          </button>
          <button type="button" className="g-btn g-btn-sm" onClick={resetFilters}>
            {t('Reset filters')}
          </button>
        </div>
      </GlassCard>

      {loadingTargets ? (
        <GlassLoadingState />
      ) : sortedGroups.length === 0 ? (
        <GlassEmptyState
          title={t('No groups found for this club.')}
          action={<Link to="/planning/groups" className="g-link g-small">{t('Go to Groups')}</Link>}
        />
      ) : !hasSelectableTarget ? (
        <GlassEmptyState title={t('Select a group to view workouts.')} />
      ) : loadingWorkouts ? (
        <GlassLoadingState />
      ) : activeRowsCount === 0 ? (
        <GlassEmptyState title={searchQuery.trim() ? t('No workouts match the current filters.') : t('No workouts yet.')} />
      ) : (
        <GlassCard padding="none" className="w-full min-w-0 max-w-full overflow-hidden">
          <div className="relative w-full min-w-0 max-w-full overflow-hidden">
            <div
              className="w-full max-w-full overflow-x-auto overflow-y-hidden overscroll-x-contain [touch-action:pan-x]"
              role="region"
              aria-label={t('Group workout table')}
              tabIndex={0}
            >
              <table className="g-table min-w-[360px]">
                <thead>
                  <tr>
                    <SortableColumnHeader sortKey="workout" sortState={groupSortState} onSort={setGroupSort}>{t('Workout')}</SortableColumnHeader>
                    <SortableColumnHeader sortKey="date" sortState={groupSortState} onSort={setGroupSort}>{t('Date')}</SortableColumnHeader>
                  </tr>
                </thead>
                <tbody>
                  {sortedGroupOverviewRows.map((row) => (
                    <tr
                      key={row.id}
                      className="cursor-pointer transition-colors hover:bg-white/5"
                      onClick={() => setGroupPreviewRow(row)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setGroupPreviewRow(row);
                        }
                      }}
                      tabIndex={0}
                    >
                      <td className="min-w-48 font-medium text-g-text">{row.title}</td>
                      <td className="whitespace-nowrap g-sub" dir="ltr">{formatAppDate(row.date) || EMPTY_METRIC}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </GlassCard>
      )}
    </section>
  ) : null;

  const boardPanel = selectedAthlete ? (
    <div className="g-page-stack flex min-w-0 flex-col">
      <AthletePainCard reports={painReports} onOpen={openRow} />

      <WeekWorkoutsCard
        weekly={weeklySummary}
        todayIso={todayIso}
        onOpen={openWeekRow}
        onChanged={() => {
          setWeekReloadKey((value) => value + 1);
          void loadWorkouts();
        }}
        dayList={{
          weekStart: summaryWeekStart,
          addHref: (date) => buildAssignWorkoutPath(selectedAthleteId, date, null, hereBack),
          events: selectedAthlete ? eventsForAthlete(athleteEvents.events, selectedAthlete.athleteId, groups) : [],
        }}
        navigator={(
          <WeekNavigator
            label={t('Athlete week')}
            weekStart={summaryWeekStart}
            currentWeekStart={currentWeekStart}
            onChange={setSummaryWeekStart}
          />
        )}
      />

      <section aria-labelledby="athlete-all-workouts" className="flex min-w-0 flex-col gap-3">
        <h2 className="g-label m-0" id="athlete-all-workouts">{t('Previous weeks')}</h2>

        {showAthleteSummary ? (
          <div className="grid grid-cols-3 gap-2 md:gap-3">
            <StatTile size="sm" variant="glass" label={t('Distance')} value={<span dir="ltr">{completedSummary.totalDistanceLabel}</span>} />
            <StatTile size="sm" variant="glass" label={t('Duration')} value={<span dir="ltr">{completedSummary.totalTimeLabel}</span>} />
            <StatTile size="sm" variant="glass" label={t('Runs')} value={<span dir="ltr">{completedSummary.runs}</span>} />
          </div>
        ) : null}

        <CollapsibleCard cardId="athlete-history-filters" title={t('Filter workouts')} className="relative overflow-visible">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
              <div className="g-field min-w-0">
                <label htmlFor="athlete-workout-source">{t('Source')}</label>
                <AppSelect
                  id="athlete-workout-source"
                  value={workoutSource}
                  onChange={(selectedValue) => setWorkoutSource(selectedValue as WorkoutSourceFilter)}
                >
                  <option value="coach">{t('Coach Workouts')}</option>
                  <option value="all">{t('All')}</option>
                  <option value="garmin">{t('Garmin Runs')}</option>
                </AppSelect>
              </div>
              <div className="g-field min-w-0">
                <label htmlFor="athlete-workout-search">{t('Search by workout name')}</label>
                <div className="relative min-w-0">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-g-muted" aria-hidden="true" />
                  <input
                    id="athlete-workout-search"
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder={t('Search by workout name...')}
                    className="ps-10"
                  />
                </div>
              </div>
            </div>
            <DateRangeFields
              startDate={filters.dateFrom}
              endDate={filters.dateTo}
              onStartDateChange={(value) => setFilter('dateFrom', value)}
              onEndDateChange={(value) => setFilter('dateTo', value)}
              startLabel={t('Date from')}
              endLabel={t('Date to')}
              className="w-full min-w-0 max-w-full"
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="g-btn g-btn-sm" onClick={() => void loadWorkouts()}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Refresh')}
              </button>
              <button type="button" className="g-btn g-btn-sm" onClick={resetFilters}>
                {t('Reset filters')}
              </button>
            </div>
          </div>
        </CollapsibleCard>

        {loadingTargets || loadingWorkouts ? (
          <GlassLoadingState />
        ) : activeRowsCount === 0 ? (
          <GlassEmptyState title={searchQuery.trim() ? t('No workouts match the current filters.') : t('No workouts yet.')} />
        ) : (
          <>
            <WorkoutOverviewList
              showRunAveragePace
              rows={visibleHistoryRows.map((row) => ({
                ...row,
                hasActualMetrics: isActualCompletedRow(row),
                origin: row.origin,
                showOrigin: false,
                statusLabel: row.origin === 'garmin' ? getRunOriginLabel(row.origin) : undefined,
              }))}
              onRowClick={openRow}
              isRowExpanded={(row) => expandedWorkoutIds.has(row.id)}
              renderExpandedRow={(row) => {
                const feedback = row.athleteFeedback ? (
                  <div className="mb-3 flex flex-col gap-1.5 border-b border-g-hair pb-3">
                    <p className="g-label m-0">{t('Athlete feedback')}</p>
                    <AthleteFeedbackDetails feedback={row.athleteFeedback} />
                  </div>
                ) : null;
                if (row.origin === 'garmin') {
                  return <>{feedback}<p className="text-sm text-g-text-2">{t('No planned workout details. This run was imported from Garmin.')}</p></>;
                }
                return (
                  <>
                    {feedback}
                    {row.plannedDetails
                      ? <AssignedWorkoutInlineDetails workout={row.plannedDetails} />
                      : <p className="text-sm text-red-300">{t('Could not load workout details. Please try again.')}</p>}
                  </>
                );
              }}
              renderRowActions={(row) => {
                const expanded = expandedWorkoutIds.has(row.id);
                return (
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    aria-label={expanded ? t('Collapse workout details') : t('Expand workout details')}
                    aria-expanded={expanded}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleWorkoutDetails(row.id);
                    }}
                    className="h-7 w-7 shrink-0 border-g-hair bg-white/[0.04] text-g-text hover:bg-white/[0.08]"
                  >
                    {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                  </Button>
                );
              }}
            />
            {visibleHistoryRows.length < filteredOverviewRows.length ? (
              <button type="button" className="g-btn w-fit self-center" onClick={() => setHistoryVisible((count) => count + HISTORY_STEP)}>{t('Show more')}</button>
            ) : null}
          </>
        )}
      </section>
    </div>
  ) : null;

  const performancePanel = selectedAthlete ? (
    <div className="g-page-stack flex min-w-0 flex-col">
      <PlannedVsDoneCard athleteId={selectedAthlete.athleteId} todayIso={todayIso} reloadKey={weekReloadKey} />

      <GlassCard padding="sm" className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="g-h3 m-0">{t('Weekly Running Target')}</p>
            <p className="g-small g-muted m-0">{t('Current week · Sunday-Saturday')}</p>
          </div>
          <div className="flex items-end gap-2">
            <div className="g-field">
              <label htmlFor="weekly-running-target">{t('Target (km)')}</label>
              <input id="weekly-running-target" type="number" min="0.01" max="300" step="0.1" value={targetInput} onChange={(event) => setTargetInput(event.target.value)} className="w-32" />
            </div>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void saveWeeklyTarget()} disabled={savingTarget}>{savingTarget ? t('Saving…') : t('Save target')}</button>
          </div>
        </div>
        {targetError ? <p className="g-small text-missed m-0">{targetError}</p> : null}
        <div className="grid grid-cols-3 gap-2">
          <StatTile size="sm" label={t('Target')} value={weeklyTarget?.hasTarget ? formatDistance(weeklyTarget.targetKm ?? 0) : t('Not set')} />
          <StatTile size="sm" label={t('Completed')} value={formatDistance(weeklyTarget?.completedKm ?? 0)} />
          <StatTile size="sm" label={t('Remaining')} value={weeklyTarget?.remainingKm == null ? '—' : formatDistance(weeklyTarget.remainingKm)} />
        </div>
      </GlassCard>

      <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 lg:gap-4">
        <WeekTargetCard weekly={currentWeekSummary} />
        <WeekComplianceCard weekly={currentWeekSummary} />
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
        <TrainingLoadCard load={trainingLoad} />
        <HrZonesCard
          athleteId={selectedAthlete.athleteId}
          profile={trainingProfile}
          onProfileChange={(data) => setTrainingProfile({ status: 'ready', data })}
        />
      </div>

      <FitnessCard
        load={fitness}
        audience="athlete"
        labelId="athlete-fitness"
        onRetry={() => setFitnessReloadKey((value) => value + 1)}
      />
    </div>
  ) : null;

  const conversationsPanel = selectedAthlete ? (
    <AthleteConversationsTab
      athleteEmail={selectedAthlete.email.trim()}
      rows={conversationRows}
      unread={unreadItems}
      autoOpenKey={autoOpenKey}
      onOpenWorkout={openConversationWorkout}
      onUnreadChange={() => setUnreadReloadKey((value) => value + 1)}
    />
  ) : null;

  const profilePanel = selectedAthlete ? (
    <div className="g-page-stack flex min-w-0 flex-col">
      <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 lg:gap-4">
        <AthleteGoalSummary athlete={selectedAthlete} />
        {/* The athlete's own "Me and running" card: threshold, Easy/Medium/Fast, every training pace and the bests. */}
        <MeRunnerCard
          profile={selectedAthlete}
          training={trainingProfile.status === 'ready' ? trainingProfile.data : null}
          trainingLoading={trainingProfile.status === 'loading' || trainingProfile.status === 'idle'}
          title={t('Paces and personal bests')}
        />
      </div>

      <GoalsTimelineCard
        source={{ role: 'coach', athleteId: selectedAthlete.athleteId }}
        reloadKey={athleteEvents.events.map((event) => `${event.eventId}|${event.date}|${event.racePriority ?? ''}|${event.goalTime ?? ''}|${event.distanceKm ?? ''}|${event.status}`).join(',')}
      />

      <AthleteEventsCard
        athlete={selectedAthlete}
        groups={groups}
        events={athleteEvents.events}
        today={todayIso}
        onSaved={athleteEvents.applySaved}
        onDeleted={athleteEvents.applyDeleted}
        openPendingRace={focusRace}
        onPendingRaceConfirmed={returnAfterRace}
      />

      <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 lg:gap-4">
        <AthleteBasicsCard athlete={selectedAthlete} />
        <VdotPacesCard profile={trainingProfile} athleteId={selectedAthlete.athleteId} />
      </div>

      <AthleteMetricsCard
        athleteId={selectedAthlete.athleteId}
        onApplied={() => setProfileReloadKey((value) => value + 1)}
      />

      <HealthDeclarationCard athleteId={selectedAthlete.athleteId} />
      <PaymentPlanCard athleteId={selectedAthlete.athleteId} />
      <AccountSwitchCard athleteId={selectedAthlete.athleteId} />
    </div>
  ) : null;

  const panels: Record<AthleteViewTab, ReactNode> = {
    board: boardPanel,
    performance: performancePanel,
    conversations: conversationsPanel,
    profile: profilePanel,
  };

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col overflow-x-hidden px-4 pb-24 pt-safe lg:px-0 lg:pb-4 lg:pt-0">
      <ShellTopbarActions>
        <Link className="g-btn g-btn-accent g-btn-sm" to={assignWorkoutPath}>{t('Schedule workout')}</Link>
      </ShellTopbarActions>

      {isAthleteMode && selectedAthlete ? (
        <>
          <div className="flex min-w-0 items-center justify-between gap-2">
            {backLink}
            <AthleteActionsMenu
              athlete={selectedAthlete}
              clubId={clubId}
              coachEmail={coachEmail}
              hasGarmin={garminConnected === true}
              onDeleted={() => navigate('/planning/athletes', { replace: true })}
              onGarminDisconnected={() => setTrainingLoad((prev) => (prev.status === 'ready' ? { ...prev, data: { ...prev.data, garminConnected: false } } : prev))}
            />
          </div>
          <div className="flex min-w-0 items-start gap-3">
            <GlassAvatar name={athleteDisplay(selectedAthlete)} email={selectedAthlete.email} imageUrl={selectedAthlete.profileImageUrl} size="lg" className="shrink-0" />
            <PageHeader
              className="min-w-0 flex-1"
              title={athleteDisplay(selectedAthlete)}
              subtitle={headerSubtitle}
              actions={(
                <>
                  {selectedAthleteGroup ? <ToneBadge tone="neutral">{groupDisplay(selectedAthleteGroup)}</ToneBadge> : null}
                  {typeof garminConnected === 'boolean' ? (
                    <ToneBadge tone={garminConnected ? 'actual' : 'neutral'}>{garminConnected ? t('Garmin connected') : t('No Garmin')}</ToneBadge>
                  ) : null}
                  {upcomingRace ? <ToneBadge tone="partial">{describeNextRace(upcomingRace)}</ToneBadge> : null}
                  <Link className="g-btn g-btn-accent lg:hidden" to={assignWorkoutPath}>{t('Schedule workout')}</Link>
                </>
              )}
            />
          </div>
        </>
      ) : (
        <PageHeader
          leading={backLink}
          eyebrow={overviewMode === 'group' && selectedGroup ? t('Group') : undefined}
          title={overviewMode === 'group' && selectedGroup ? groupDisplay(selectedGroup) : t('Athlete workouts')}
          subtitle={headerSubtitle}
        />
      )}

      {error ? (
        <GlassCard padding="sm" role="alert" className="g-small text-missed">{error}</GlassCard>
      ) : null}

      {overviewMode === 'group' ? groupModeBody : loadingTargets && !selectedAthlete ? (
        <GlassLoadingState />
      ) : !selectedAthlete ? (
        athletes.length === 0 ? (
          <GlassEmptyState
            title={t('No athletes found for this club.')}
            action={<Link to="/planning/athletes" className="g-link g-small">{t('Go to Athletes')}</Link>}
          />
        ) : (
          <GlassEmptyState title={t('Select an athlete to view workouts.')} />
        )
      ) : (
        <>
          <AthleteViewTabs value={tab} onChange={setTab} unreadCount={unreadItems.length} />
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_20rem]">
            <div role="tabpanel" id={athletePanelId(tab)} aria-labelledby={athleteTabId(tab)} className="min-w-0" data-testid={`athlete-panel-${tab}`}>
              {panels[tab]}
            </div>
            <AthleteSideColumn
              unreadTitle={unreadRowTitle}
              unreadCount={unreadItems.length}
              onOpenConversations={() => setTab('conversations')}
              goalText={upcomingRace ? describeNextRace(upcomingRace) : undefined}
              weekDistanceText={currentWeekData ? `${(currentWeekData.distanceKm ?? 0).toFixed(1)} ${t('km')}` : '—'}
              weekTargetText={currentWeekData?.targetKm ? t('of {target} km', { target: currentWeekData.targetKm.toFixed(0) }) : undefined}
            />
          </div>
        </>
      )}

      <Dialog open={Boolean(groupPreviewRow)} onOpenChange={(open) => (!open ? setGroupPreviewRow(null) : null)}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('Workout Preview')}</DialogTitle>
            <DialogDescription className="sr-only">{t('Steps and notes of the selected group workout.')}</DialogDescription>
          </DialogHeader>

          {groupPreviewRow ? (
            <div className="g-tile flex flex-col gap-3 p-3.5">
              <div>
                <p className="g-h3 m-0">{groupPreviewRow.title}</p>
                <p className="g-small g-muted m-0 mt-1">{t('Date: {date}', { date: formatAppDate(groupPreviewRow.date) || EMPTY_METRIC })}</p>
                {groupPreviewRow.notes.trim() ? (
                  <p className="g-small g-sub m-0 mt-2 whitespace-pre-wrap">{groupPreviewRow.notes.trim()}</p>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5 border-t border-g-hair pt-2">
                {groupPreviewItems.length === 0 ? (
                  <p className="g-small g-muted m-0">{t('No workout steps available.')}</p>
                ) : (
                  groupPreviewItems.map((item, index) => (
                    <div key={`${item.label}-${index}`} className={item.nested ? 'ps-4' : ''}>
                      <p className="m-0 text-sm font-medium leading-5 text-g-text">{item.label}</p>
                      {item.details ? <p className="m-0 ps-3 text-sm leading-5 g-sub">{item.details}</p> : null}
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}
          {groupPreviewRow?.date ? (
            /* Group rows merge several athletes, so each athlete's copy is edited on the board for that day. */
            <Link
              to={`/planning/assignments?week=${getWeekStart(groupPreviewRow.date.slice(0, 10))}&date=${groupPreviewRow.date.slice(0, 10)}`}
              className="g-btn g-btn-sm self-start"
              data-testid="group-preview-edit"
            >
              <Pencil aria-hidden="true" className="h-4 w-4" />
              {t('Edit on the board')}
            </Link>
          ) : null}
        </DialogContent>
      </Dialog>

    </div>
  );
}
