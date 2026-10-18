import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CalendarClock, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, CopyPlus, Flag, MoreHorizontal, Plus, RefreshCw, Undo2, X } from 'lucide-react';
import { DateRangeFields } from '../components/DateRangeFields';
import { DayPicker } from '../components/planning/DayPicker';
import { formatAssignmentStatusLabel } from '../components/planning/AssignedWorkoutPresentation';
import {
  GlassEmptyState,
  GlassLoadingState,
  PageHeader,
  SegmentedControl,
  StatusBadge,
  ToneBadge,
  type SegmentOption,
} from '../components/glass';
import { ShellTopbarActions, useIsDesktopShell } from '../components/shell/ShellSlots';
import { PlanningNotice } from '../components/planning/WorkoutStructureBar';
import { ScheduleWorkoutDialog } from '../components/planning/ScheduleWorkoutDialog';
import { scheduleSourceFromTemplate } from '../components/planning/schedule-dialog-state';
import {
  addDaysIso,
  assignmentBoardKey,
  buildAssignmentBoard,
  describeBoardDay,
  findUniformBatchIds,
  formatWeekRange,
  resolveBoardCardMove,
  summarizeAssignmentExecution,
  todayIsoDate,
  type BoardCardMove,
  type BoardGroup,
} from '../components/planning/assignment-board';
import { formatDayLabel, shiftWeeks, startOfWeek, weeksBetween } from '../components/planning/schedule-weeks';
import {
  buildCopyWeekRequest,
  canUndoCopyWeek,
  defaultCopyTarget,
  describeCopyTarget,
  describeCopyUndo,
  describeCopyWeekResult,
  resolveCopyWeekFilterScope,
  validateCopyWeek,
  type CopyWeekScope,
} from '../components/planning/copy-week';
import { resolveAssignmentRowLink } from '../components/planning/assignment-row-link';
import { CoachBoard } from '../components/coach-board/CoachBoard';
import { BoardToast, type BoardToastState } from '../components/coach-board/BoardToast';
import { RangeOpsDialog, type RangeOpsOutcome } from '../components/planning/RangeOpsDialog';
import {
  buildUndoRequest,
  describeRangeResult,
  describeRangeSpan,
  describeRangeUndo,
  isDayInSelection,
  toggleRangeDay,
  type RangeSelection,
} from '../components/planning/range-ops';
import { undoAssignmentRange } from '../api/range-events';
import type { CalendarEvent } from '../api/range-events-contracts';
import { CalendarEventChip } from '../components/calendar-events/CalendarEventChip';
import { CalendarEventDialog } from '../components/calendar-events/CalendarEventDialog';
import { useCalendarEvents } from '../components/calendar-events/useCalendarEvents';
import { eventsOnDate } from '../components/calendar-events/calendar-events';
import { buildAssignmentsQuery, filterBoardAthletes, type AssignmentsView } from '../components/coach-board/board-grid';
import { KeySessionBadge } from '../components/planning/KeySessionBadge';
import { CustomizedBadge, TargetsRefreshedBadge, WorkoutCodeChip } from '../components/planning/WorkoutCodeChip';
import { AssignmentContentEditor, type AssignmentContentSaved } from '../components/planning/AssignmentContentEditor';
import { canEditAssignmentContent, replaceAssignment } from '../components/planning/assignment-edit';
import {
  applyKeySession,
  canToggleKeySession,
  describeKeySessionChange,
  getKeySessionMenuLabel,
  isKeySession,
} from '../components/planning/key-session';
import { EXECUTION_STATUS_LABELS, readExecutionStatus } from '../api/execution-status';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  calculateSmartWorkoutTotals,
  formatDistance,
  formatDuration,
  formatPace,
} from '../components/planning/workout-step-utils';
import { formatAppDate } from '../utils/formatters';
import { describeCoachDeliveryFailure, formatCoachDeliveryFailure, resolveCoachDeliveryBadge } from '../utils/garminDelivery';
import {
  cancelAssignment,
  cancelAssignmentBatch,
  copyAssignmentWeek,
  getPlannedWorkouts,
  getPlanningAthletes,
  getPlanningGroups,
  getWorkoutTemplates,
  listCoachAssignments,
  rescheduleAssignment,
  rescheduleAssignmentBatch,
  sendAssignmentToGarmin,
  setKeySession,
} from '../api/coach';
import type {
  AssignedWorkout,
  Athlete,
  AthleteGroup,
  PlannedWorkout,
  WorkoutTemplate,
} from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { t, tn, tk } from '../i18n/i18n.ts';
import { toApiError } from '../api/client';
import { GLOSSARY } from '../copy/glossary';
import { AppSelect } from '../components/glass';
import { UnplannedRunsList } from '../components/planning/UnplannedRunsList';
import { effectiveView, resolveInitialView, viewOptionsFor } from '../components/planning/scheduling-views';

type FilterState = {
  status: string;
  athleteId: string;
  /** Workouts scheduled to this group. */
  groupId: string;
  dateFrom: string;
  dateTo: string;
};

type CopyWeekResultState = {
  message: string;
  assignmentBatchId: string | null;
  canUndo: boolean;
  targetWeekStart: string;
  undone: boolean;
};

const ASSIGNMENT_STATUS_OPTIONS = [
  { value: '', label: tk('All visible') },
  { value: 'assigned', label: tk('Scheduled') },
  { value: 'completed', label: tk('Completed') },
  { value: 'cancelled', label: tk('Cancelled') },
  // S7-08: runs nobody scheduled; they are not assignments, so the list loads them from the day reports.
  { value: 'unplanned', label: tk('Unplanned') },
] as const;

function emptyFilters(): FilterState {
  return {
    status: '',
    athleteId: '',
    groupId: '',
    dateFrom: '',
    dateTo: '',
  };
}

type AssignmentView = AssignmentsView;


const VIEW_OPTIONS_ALL: ReadonlyArray<SegmentOption<AssignmentView>> = [
  { value: 'board', label: tk('Week') },
  { value: 'athletes', label: tk('Board') },
  { value: 'list', label: tk('List') },
];

function athleteDisplay(athlete: Athlete) {
  return athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim() || athlete.email;
}

function getAssignmentActionKey(assignment: AssignedWorkout, index: number) {
  return [
    assignment.assignedWorkoutId,
    assignment.assignmentBatchId,
    assignment.athleteId,
    assignment.athleteEmail,
    assignment.scheduledDate,
    index,
  ].filter(Boolean).join(':');
}

export function PlanningAssignments() {
  const { clubId, coachEmail } = getPlanningSession();
  const [assignments, setAssignments] = useState<AssignedWorkout[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [plannedWorkouts, setPlannedWorkouts] = useState<PlannedWorkout[]>([]);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  // `?athleteId=…&view=list` (Needs attention "Resend") opens one athlete's workouts as a list.
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState<FilterState>(() => ({ ...emptyFilters(), athleteId: searchParams.get('athleteId')?.trim() || '' }));

  // "Schedule workout": the one schedule dialog, picking from the Library.
  const [createOpen, setCreateOpen] = useState(false);

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<AssignedWorkout | null>(null);
  const [rescheduleBatchTarget, setRescheduleBatchTarget] = useState<AssignedWorkout | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleError, setRescheduleError] = useState('');
  const [rescheduling, setRescheduling] = useState(false);
  const [cancelSingleOpen, setCancelSingleOpen] = useState(false);
  const [cancelSingleTarget, setCancelSingleTarget] = useState<AssignedWorkout | null>(null);
  const [cancelSingleLoading, setCancelSingleLoading] = useState(false);
  const [cancelBatchOpen, setCancelBatchOpen] = useState(false);
  const [cancelBatchTarget, setCancelBatchTarget] = useState<AssignedWorkout | null>(null);
  const [cancelBatchLoading, setCancelBatchLoading] = useState(false);
  const [sendingBatchId, setSendingBatchId] = useState<string | null>(null);
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
  // "Edit for this workout": the builder opened on one athlete's copy.
  const [editTarget, setEditTarget] = useState<AssignedWorkout | null>(null);
  // `?view=athletes` opens the coach board (athletes by day); `?view=list` the list.
  const isDesktop = useIsDesktopShell();
  const [storedView, setView] = useState<AssignmentView>(() => resolveInitialView(searchParams.get('view'), isDesktop));
  // Desktop has the board and the list only (S7-04); a week choice made on a narrower screen shows as the board.
  const view = effectiveView(storedView, isDesktop);
  // The cell "+" on the board opens the schedule dialog on that athlete and day.
  const [cellPreset, setCellPreset] = useState<{ athleteId: string; date: string } | null>(null);
  const assignmentsRequest = useRef(0);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  // Sunday-first weeks, like the coach hub and the copy-week endpoint.
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayIsoDate()));
  const [selectedDate, setSelectedDate] = useState(() => todayIsoDate());

  // "Copy this week to…"
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyTargetWeek, setCopyTargetWeek] = useState('');
  const [copyScope, setCopyScope] = useState<CopyWeekScope>('club');
  const [copyError, setCopyError] = useState('');
  const [copying, setCopying] = useState(false);
  const [copyResult, setCopyResult] = useState<CopyWeekResultState | null>(null);
  const [undoingCopy, setUndoingCopy] = useState(false);

  // "Select days": pick a range on the week views, then move or delete it. Events: races, notes, unavailable spans.
  const [selectMode, setSelectMode] = useState(false);
  const [selection, setSelection] = useState<RangeSelection>(null);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [rangeToast, setRangeToast] = useState<BoardToastState | null>(null);
  const rangeToastId = useRef(0);
  const [eventDialog, setEventDialog] = useState<{ event: CalendarEvent | null; date: string; athleteId?: string } | null>(null);

  const loadBaseData = useCallback(async () => {
    const [athleteResponse, groupResponse, templateResponse, plannedResponse] = await Promise.all([
      getPlanningAthletes(clubId),
      getPlanningGroups(clubId),
      getWorkoutTemplates(clubId),
      // Hidden Library snapshots too: older rows fall back to their steps for an estimate.
      getPlannedWorkouts(clubId, { includeHidden: true }),
    ]);

    setAthletes(athleteResponse.items);
    setGroups(groupResponse.items);
    setTemplates(templateResponse.items);
    setPlannedWorkouts(plannedResponse.items);
  }, [clubId]);

  // The week views load only the visible week (dateFrom/dateTo); the list keeps its filters.
  // Only the latest request lands, so quick week clicks never show an older week.
  const loadAssignments = useCallback(async (nextFilters: FilterState) => {
    const request = ++assignmentsRequest.current;
    if (nextFilters.status === 'unplanned') {
      // Unplanned runs are not assignments: UnplannedRunsList loads them.
      setAssignments([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError('');
      const response = await listCoachAssignments(buildAssignmentsQuery(clubId, view, nextFilters, weekStart));
      if (request === assignmentsRequest.current) setAssignments(response.items);
    } catch (err) {
      if (request !== assignmentsRequest.current) return;
      setAssignments([]);
      setError(toApiError(err).message);
    } finally {
      if (request === assignmentsRequest.current) setLoading(false);
    }
  }, [clubId, view, weekStart]);

  const loadBase = useCallback(async () => {
    try {
      await loadBaseData();
    } catch (err) {
      setError(toApiError(err).message);
    }
  }, [loadBaseData]);

  const reloadAll = useCallback(async () => {
    await loadBase();
    await loadAssignments(filters);
  }, [filters, loadAssignments, loadBase]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    void loadAssignments(filters);
  }, [filters, loadAssignments]);

  const athleteMap = useMemo(() => {
    const map = new Map<string, Athlete>();
    athletes.forEach((athlete) => map.set(athlete.athleteId, athlete));
    return map;
  }, [athletes]);

  const groupMap = useMemo(() => {
    const map = new Map<string, AthleteGroup>();
    groups.forEach((group) => map.set(group.groupId, group));
    return map;
  }, [groups]);

  const sortedAssignments = useMemo(
    () => [...assignments].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [assignments],
  );
  const assignmentsByBatch = useMemo(() => {
    const map = new Map<string, AssignedWorkout[]>();
    sortedAssignments.forEach((assignment) => {
      if (!assignment.isMultiAthleteBatch || !assignment.assignmentBatchId) return;
      const current = map.get(assignment.assignmentBatchId) ?? [];
      current.push(assignment);
      map.set(assignment.assignmentBatchId, current);
    });
    return map;
  }, [sortedAssignments]);
  // "For all athletes" moves and cancels only where the batch is one workout on one day.
  const uniformBatchIds = useMemo(() => findUniformBatchIds(sortedAssignments), [sortedAssignments]);
  const firstAssignmentIdByBatch = useMemo(() => {
    const map = new Map<string, string>();
    sortedAssignments.forEach((assignment) => {
      if (assignment.isMultiAthleteBatch && assignment.assignmentBatchId && !map.has(assignment.assignmentBatchId)) {
        map.set(assignment.assignmentBatchId, assignment.assignedWorkoutId);
      }
    });
    return map;
  }, [sortedAssignments]);

  const sortedAthletes = useMemo(
    () => [...athletes].sort((a, b) => athleteDisplay(a).localeCompare(athleteDisplay(b))),
    [athletes],
  );

  const sortedGroups = useMemo(
    () => [...groups].sort((a, b) => a.name.localeCompare(b.name)),
    [groups],
  );

  const libraryOptions = useMemo(
    () => templates
      .filter((template) => template.status !== 'archived')
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(scheduleSourceFromTemplate),
    [templates],
  );
  const plannedWorkoutMap = useMemo(() => {
    const map = new Map<string, PlannedWorkout>();
    plannedWorkouts.forEach((plannedWorkout) => map.set(plannedWorkout.plannedWorkoutId, plannedWorkout));
    return map;
  }, [plannedWorkouts]);

  const setFilter = (key: keyof FilterState, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const resetFilters = async () => {
    const next = emptyFilters();
    setFilters(next);
    await loadAssignments(next);
  };

  const openCreateDialog = () => {
    setError('');
    setSuccess('');
    setCellPreset(null);
    setCreateOpen(true);
  };

  const openCellSchedule = (athleteId: string, date: string) => {
    setError('');
    setSuccess('');
    setCellPreset({ athleteId, date });
    setCreateOpen(true);
  };

  // Copy week: the scope follows the board's filter (one athlete or a group) unless the coach picks the whole club.
  const copyFilterScope = resolveCopyWeekFilterScope({ athleteId: filters.athleteId, groupId: filters.groupId });
  const copyFilterLabel = copyFilterScope?.kind === 'athlete'
    ? t('Only {name}', { name: athleteMap.get(copyFilterScope.id) ? athleteDisplay(athleteMap.get(copyFilterScope.id)!) : t('this athlete') })
    : copyFilterScope?.kind === 'group'
      ? t('Only {name}', { name: groupMap.get(copyFilterScope.id)?.name ?? t('this group') })
      : '';

  const openCopyDialog = () => {
    setCopyTargetWeek(defaultCopyTarget(weekStart));
    setCopyScope(copyFilterScope ? 'filter' : 'club');
    setCopyError('');
    setCopyOpen(true);
  };

  const submitCopyWeek = async () => {
    const problem = validateCopyWeek(weekStart, copyTargetWeek);
    if (problem) {
      setCopyError(problem);
      return;
    }
    try {
      setCopying(true);
      setCopyError('');
      setError('');
      setSuccess('');
      const response = await copyAssignmentWeek(buildCopyWeekRequest({
        owner: { clubId, coachEmail },
        sourceWeekStart: weekStart,
        targetWeekStart: copyTargetWeek,
        scope: copyScope,
        filter: { athleteId: filters.athleteId, groupId: filters.groupId },
      }));
      setCopyOpen(false);
      setCopyResult({
        message: describeCopyWeekResult(response),
        assignmentBatchId: response.assignmentBatchId,
        canUndo: canUndoCopyWeek(response),
        targetWeekStart: copyTargetWeek,
        undone: false,
      });
      await loadAssignments(filters);
    } catch (err) {
      // 400s carry the reason (not a Sunday, same week, more than 500 copies).
      setCopyError(toApiError(err).message);
    } finally {
      setCopying(false);
    }
  };

  const undoCopyWeek = async () => {
    if (!copyResult?.assignmentBatchId || !copyResult.canUndo) return;
    try {
      setUndoingCopy(true);
      setError('');
      const response = await cancelAssignmentBatch({ clubId, coachEmail, assignmentBatchId: copyResult.assignmentBatchId });
      setCopyResult({ ...copyResult, message: describeCopyUndo(response), canUndo: false, undone: true });
      await loadAssignments(filters);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setUndoingCopy(false);
    }
  };

  const showRangeToast = (next: Omit<BoardToastState, 'id'>) => {
    rangeToastId.current += 1;
    setRangeToast({ ...next, id: rangeToastId.current });
  };

  const toggleSelectMode = () => {
    setSelectMode((current) => !current);
    setSelection(null);
  };

  const filterScopeLabel = copyFilterScope?.kind === 'athlete'
    ? (athleteMap.get(copyFilterScope.id) ? athleteDisplay(athleteMap.get(copyFilterScope.id)!) : t('this athlete'))
    : copyFilterScope?.kind === 'group'
      ? (groupMap.get(copyFilterScope.id)?.name ?? t('this group'))
      : '';

  // The server answers with an "undo" body; Undo sends it back and reloads the week.
  const handleRangeDone = ({ operation, days, response }: RangeOpsOutcome) => {
    setSelection(null);
    setSelectMode(false);
    const undoBody = buildUndoRequest({ clubId, coachEmail }, response);
    showRangeToast({
      message: describeRangeResult(operation, days, response),
      tone: response.failedCount > 0 && response.affectedCount === 0 ? 'error' : 'success',
      onUndo: undoBody
        ? () => {
          setRangeToast((current) => (current ? { ...current, busy: true } : current));
          undoAssignmentRange(undoBody)
            .then((undone) => showRangeToast({ message: describeRangeUndo(undone), tone: undone.failedCount > 0 && undone.restoredCount === 0 ? 'error' : 'success' }))
            .catch((err) => showRangeToast({ message: t('Could not undo: {message}', { message: toApiError(err).message }), tone: 'error' }))
            .finally(() => void loadAssignments(filters));
        }
        : undefined,
    });
    void loadAssignments(filters);
  };

  const weekEnd = addDaysIso(weekStart, 6);
  const { events: calendarEvents, applySaved: applyEventSaved, applyDeleted: applyEventDeleted } = useCalendarEvents(
    { role: 'coach', clubId },
    view !== 'list' ? weekStart : '',
    weekEnd,
  );
  const openEventDialog = (event: CalendarEvent | null, date: string, athleteId?: string) => setEventDialog({ event, date, athleteId });
  // Whose event it is, for the week view where every athlete's events share a day.
  const eventAudienceLabel = (event: CalendarEvent) => {
    if (event.athleteId) {
      const athlete = athleteMap.get(event.athleteId);
      return athlete ? athleteDisplay(athlete) : undefined;
    }
    return event.groupId ? groupMap.get(event.groupId)?.name : undefined;
  };

  const showWeek = (nextWeekStart: string) => {
    const days = (weeksBetween(weekStart, nextWeekStart) ?? 0) * 7;
    setWeekStart(shiftWeeks(weekStart, days / 7));
    setSelectedDate((current) => addDaysIso(current, days));
    setView('board');
    setFocusKey(null);
  };

  // "Move to…": pick another day from a week of day buttons (replaces drag-and-drop on the board).
  const openRescheduleDialog = (assignment: AssignedWorkout) => {
    setRescheduleTarget(assignment);
    setRescheduleBatchTarget(null);
    setRescheduleDate('');
    setRescheduleError('');
    setRescheduleOpen(true);
  };

  const openRescheduleBatchDialog = (assignment: AssignedWorkout) => {
    setRescheduleBatchTarget(assignment);
    setRescheduleTarget(null);
    setRescheduleDate('');
    setRescheduleError('');
    setRescheduleOpen(true);
  };

  // The day the workout is on now: the picker opens on its week and cannot pick it again.
  const moveFromDate = ((rescheduleBatchTarget ?? rescheduleTarget)?.scheduledDate ?? '').slice(0, 10);

  const openBoardCardMove = (move: BoardCardMove<AssignedWorkout>) => {
    if (move.kind === 'batch') openRescheduleBatchDialog(move.assignment);
    else openRescheduleDialog(move.assignment);
  };

  const openCancelSingleDialog = (assignment: AssignedWorkout) => {
    setCancelSingleTarget(assignment);
    setCancelSingleOpen(true);
  };

  const openCancelBatchDialog = (assignment: AssignedWorkout) => {
    setCancelBatchTarget(assignment);
    setCancelBatchOpen(true);
  };

  const submitReschedule = async () => {
    if (!rescheduleTarget && !rescheduleBatchTarget) return;
    try {
      setRescheduleError('');
      setRescheduling(true);
      setError('');
      setSuccess('');
      if (!rescheduleDate.trim()) throw new Error(t('Pick a day to move it to.'));

      if (rescheduleBatchTarget?.assignmentBatchId && rescheduleBatchTarget.isMultiAthleteBatch) {
        const response = await rescheduleAssignmentBatch(rescheduleBatchTarget.assignmentBatchId, {
          clubId,
          coachEmail,
          scheduledDate: rescheduleDate,
        });
        if (response.failedCount > 0) {
          setError(t('Some athletes were updated, but Garmin update failed for others.'));
        }
        setSuccess(tn(response.rescheduledCount, 'Moved {count} workout to {day}.', 'Moved {count} workouts to {day}.', { day: formatDayLabel(rescheduleDate) }));
      } else if (rescheduleTarget) {
        await rescheduleAssignment(rescheduleTarget.assignedWorkoutId, { clubId, coachEmail, scheduledDate: rescheduleDate });
        setSuccess(t('Moved to {day}.', { day: formatDayLabel(rescheduleDate) }));
      }

      setRescheduleOpen(false);
      setRescheduleTarget(null);
      setRescheduleBatchTarget(null);
      await loadAssignments(filters);
    } catch (err) {
      setRescheduleError(toApiError(err).message);
    } finally {
      setRescheduling(false);
    }
  };

  const handleCancelSingle = async (assignment: AssignedWorkout) => {
    try {
      setCancelSingleLoading(true);
      setError('');
      setSuccess('');
      await cancelAssignment(assignment.assignedWorkoutId, { clubId, coachEmail });
      setCancelSingleOpen(false);
      setCancelSingleTarget(null);
      setSuccess(t('Scheduled workout cancelled.'));
      await loadAssignments(filters);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setCancelSingleLoading(false);
    }
  };

  const handleCancelBatch = async (assignmentBatchId: string) => {
    try {
      setCancelBatchLoading(true);
      setError('');
      setSuccess('');
      const response = await cancelAssignmentBatch({ clubId, coachEmail, assignmentBatchId });
      if (response.failedCount > 0) {
        setError(t('Some athletes were updated, but Garmin update failed for others.'));
      }
      setCancelBatchOpen(false);
      setCancelBatchTarget(null);
      setSuccess(tn(response.cancelledCount, 'Cancelled for all athletes ({count} workout).', 'Cancelled for all athletes ({count} workouts).'));
      await loadAssignments(filters);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setCancelBatchLoading(false);
    }
  };

  // B5: a key session raises "Missed a key session" in Needs attention when it is missed.
  const handleToggleKeySession = async (assignment: AssignedWorkout) => {
    const next = !isKeySession(assignment);
    try {
      setError('');
      setSuccess('');
      const updated = await setKeySession(assignment.assignedWorkoutId, { clubId, coachEmail, isKeySession: next });
      const saved = typeof updated?.isKeySession === 'boolean' ? updated.isKeySession : next;
      setAssignments((current) => applyKeySession(current, assignment.assignedWorkoutId, saved));
      setSuccess(describeKeySessionChange(assignment.name, saved));
    } catch (err) {
      setError(toApiError(err).message);
    }
  };

  const handleContentSaved = (result: AssignmentContentSaved) => {
    setAssignments((current) => replaceAssignment(current, result.assignment));
    setSuccess(result.message);
    setError(result.garminWarning);
    if (result.libraryTemplate) void loadBase();
  };

  const handleSendToGarmin = async (assignment: AssignedWorkout) => {
    try {
      setError('');
      setSuccess('');
      const response = await sendAssignmentToGarmin(assignment.assignedWorkoutId);
      if (response.deliveryStatus === 'failed') {
        // Coach wording from the error code; the raw text stays in the row's technical detail.
        setError(formatCoachDeliveryFailure(response.lastDeliveryErrorCode));
      } else {
        setSuccess(response.message || t('Garmin delivery updated.'));
      }
      await loadAssignments(filters);
    } catch (err) {
      setError(toApiError(err).message);
    }
  };

  const handleSendBatchToGarmin = async (assignment: AssignedWorkout) => {
    if (!assignment.assignmentBatchId) return;
    const batchAssignments = assignmentsByBatch.get(assignment.assignmentBatchId) ?? [assignment];
    const sendable = batchAssignments.filter(
      (item) => item.status === 'assigned' && (item.deliveryStatus === 'not_sent' || item.deliveryStatus === 'failed'),
    );

    if (sendable.length === 0) {
      setSuccess(t('No workouts in this group need Garmin delivery.'));
      return;
    }

    try {
      setSendingBatchId(assignment.assignmentBatchId);
      setError('');
      setSuccess('');
      const results = await Promise.all(sendable.map(async (item) => {
        try {
          const response = await sendAssignmentToGarmin(item.assignedWorkoutId);
          return {
            assignment: item,
            ok: response.deliveryStatus !== 'failed',
            message: describeCoachDeliveryFailure(response.lastDeliveryErrorCode).label,
          };
        } catch (err) {
          return {
            assignment: item,
            ok: false,
            message: toApiError(err).message,
          };
        }
      }));

      const sentCount = results.filter((result) => result.ok).length;
      const failed = results.filter((result) => !result.ok);
      const alreadySentCount = batchAssignments.filter(
        (item) => item.deliveryStatus === 'sent' || item.deliveryStatus === 'completed',
      ).length;
      if (failed.length > 0) {
        const firstFailure = failed[0];
        setError(
          t('{sent} sent, {already} already sent, {failed} failed. {email}: {message}', {
            sent: sentCount,
            already: alreadySentCount,
            failed: failed.length,
            email: firstFailure.assignment.athleteEmail,
            message: firstFailure.message,
          }),
        );
      }
      if (sentCount > 0) {
        setSuccess(tn(sentCount, 'Sent {count} workout to Garmin for this group.', 'Sent {count} workouts to Garmin for this group.'));
      }
      await loadAssignments(filters);
    } finally {
      setSendingBatchId(null);
    }
  };

  const getAssignmentEstimate = useCallback((assignment: AssignedWorkout) => {
    if (assignment.estimatedDurationSeconds != null || assignment.estimatedDistanceMeters != null || assignment.estimateStatus) {
      if (assignment.estimateStatus === 'unavailable') {
        return {
          text: t('Estimate unavailable'),
          warning: assignment.estimateWarnings?.[0] || '',
        };
      }

      if (assignment.estimateStatus === 'partial') {
        const distanceText =
          assignment.estimatedDistanceMeters && assignment.estimatedDistanceMeters > 0
            ? t('at least {distance}', { distance: formatDistance(assignment.estimatedDistanceMeters) })
            : t('distance —');
        return {
          text: `${formatDuration(assignment.estimatedDurationSeconds ?? 0)} · ${distanceText} · ${t('avg pace —')}`,
          warning: assignment.estimateWarnings?.[0] || t('Partial estimate: some HR/Easy targets cannot infer distance.'),
        };
      }

      const avg =
        assignment.estimatedAvgPaceSecondsPerKm && assignment.estimatedAvgPaceSecondsPerKm > 0
          ? formatPace(assignment.estimatedAvgPaceSecondsPerKm)
          : '—';
      return {
        text: `${formatDuration(assignment.estimatedDurationSeconds ?? 0)} · ${formatDistance(assignment.estimatedDistanceMeters ?? 0)} · ${avg}`,
        warning: '',
      };
    }

    const athlete = athleteMap.get(assignment.athleteId);
    const plannedWorkout = plannedWorkoutMap.get(assignment.plannedWorkoutId);
    if (!athlete || !plannedWorkout) return null;

    const base10kPaceSeconds = athlete.base10kPaceSeconds ?? null;
    if (!base10kPaceSeconds || base10kPaceSeconds <= 0) {
      return {
        text: t('Missing threshold pace — estimate unavailable'),
        warning: '',
      };
    }

    const totals = calculateSmartWorkoutTotals(plannedWorkout.steps, { base10kPaceSeconds });
    if (totals.totalSeconds <= 0 && totals.totalMeters <= 0) {
      return {
        text: t('Estimate unavailable'),
        warning: '',
      };
    }
    const avg = totals.canComputeReliableAveragePace ? formatPace((totals.totalSeconds / totals.totalMeters) * 1000) : '—';
    return {
      text: `${formatDuration(totals.totalSeconds)} · ${formatDistance(totals.totalMeters)} · ${avg}`,
      warning: '',
    };
  }, [athleteMap, plannedWorkoutMap]);

  // Week board: client-side grouping of the list the current filters returned (no extra API calls).
  const activeView = view;
  const board = useMemo(
    () => buildAssignmentBoard([...sortedAssignments].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')), weekStart),
    [sortedAssignments, weekStart],
  );
  const listAssignments = useMemo(
    () => (focusKey ? sortedAssignments.filter((assignment) => assignmentBoardKey(assignment) === focusKey) : sortedAssignments),
    [focusKey, sortedAssignments],
  );
  const shiftWeek = (days: number) => {
    const nextWeekStart = addDaysIso(weekStart, days);
    setWeekStart(nextWeekStart);
    setSelectedDate((current) => addDaysIso(current, days));
  };

  const recipientLabel = (group: BoardGroup<AssignedWorkout>) => {
    if (group.items.length === 1) {
      const athlete = athleteMap.get(group.items[0].athleteId);
      return athlete ? athleteDisplay(athlete) : group.items[0].athleteEmail || t('Athlete');
    }
    const groupName = group.groupId ? groupMap.get(group.groupId)?.name : '';
    return `${groupName || t('Athletes')} · ${group.items.length}`;
  };

  const openBoardGroup = (group: BoardGroup<AssignedWorkout>) => {
    setFocusKey(group.key);
    setView('list');
  };

  // A card opens its rows in the list; its "Move to…" button sits above that link (z-10).
  const renderBoardCard = (group: BoardGroup<AssignedWorkout>, compact: boolean) => {
    const summary = summarizeAssignmentExecution(group.items);
    const singleStatus = group.items.length === 1 ? readExecutionStatus(group.items[0]) : null;
    const move = resolveBoardCardMove(group, uniformBatchIds);
    return (
      <div
        key={group.key}
        className={`g-tile relative flex w-full min-w-0 flex-col items-start gap-1.5 overflow-hidden transition-colors hover:border-g-hair-strong ${compact ? 'p-2.5' : ''}`}
      >
        <button
          type="button"
          onClick={() => openBoardGroup(group)}
          className="flex w-full min-w-0 flex-col items-start gap-1.5 text-start after:absolute after:inset-0 after:rounded-g-md focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-g-accent"
          aria-label={t('{name}, {recipient}, {status}. Show in list', { name: group.name, recipient: recipientLabel(group), status: singleStatus ? t(EXECUTION_STATUS_LABELS[singleStatus]) : summary.label })}
        >
          <span className={`w-full break-words font-semibold leading-tight text-g-text ${compact ? 'text-[13px]' : 'text-sm'}`}>{group.name}</span>
          {group.items[0]?.code || group.items.some((item) => item.isCustomized) ? (
            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
              <WorkoutCodeChip code={group.items[0]?.code} />
              {group.items.some((item) => item.isCustomized) ? <CustomizedBadge /> : null}
            </span>
          ) : null}
          <span className="g-small g-muted w-full truncate">{recipientLabel(group)}</span>
          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
            {singleStatus ? (
              <StatusBadge status={singleStatus} />
            ) : (
              <ToneBadge tone={summary.tone} className="max-w-full whitespace-normal text-start">{summary.label}</ToneBadge>
            )}
            {summary.averageCompliancePercent != null ? (
              <span className="g-small g-num text-g-text-2" title={t('Average compliance')}>{summary.averageCompliancePercent}%</span>
            ) : null}
          </span>
        </button>
        {move ? (
          <button
            type="button"
            className="g-icon-btn relative z-10 self-end"
            title={t('Move to…')}
            aria-label={t('Move {name} ({recipient}) to another day', { name: group.name, recipient: recipientLabel(group) })}
            onClick={() => openBoardCardMove(move)}
          >
            <CalendarClock aria-hidden="true" />
          </button>
        ) : null}
      </div>
    );
  };

  const headerActions = (
    <>
      <button type="button" className="g-btn" onClick={() => void reloadAll()}>
        <RefreshCw aria-hidden="true" />
        {t('Refresh')}
      </button>
      <button type="button" className="g-btn g-btn-accent" onClick={openCreateDialog}>
        <Plus aria-hidden="true" />
        {t('Schedule workout')}
      </button>
    </>
  );

  const today = todayIsoDate();
  const boardAthletes = useMemo(
    () => filterBoardAthletes(
      athletes.filter((athlete) => athlete.status !== 'archived').map((athlete) => ({ athleteId: athlete.athleteId, name: athleteDisplay(athlete) })),
      { groupId: filters.groupId, athleteId: filters.athleteId },
      groups,
    ),
    [athletes, filters.athleteId, filters.groupId, groups],
  );
  const showAssignmentInList = (assignment: AssignedWorkout) => {
    setFocusKey(assignmentBoardKey(assignment));
    setView('list');
  };
  const selectedDay = board.find((day) => day.date === selectedDate) ?? board[0];

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pb-8 pt-4 text-g-text lg:p-0">
      <ShellTopbarActions>{headerActions}</ShellTopbarActions>
      <PageHeader
        title={t(GLOSSARY.scheduledWorkouts)}
        subtitle={filters.status === 'unplanned' ? t('Runs nobody scheduled.') : activeView !== 'list' ? t('Week of {range}', { range: formatWeekRange(weekStart) }) : t('Latest changes first.')}
        actions={<div className="flex flex-wrap gap-2.5 lg:hidden">{headerActions}</div>}
      />

      {copyResult ? (
        <div
          className="flex min-w-0 flex-col gap-3 rounded-g-md border border-actual/35 bg-actual/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          role="status"
          data-testid="copy-week-result"
        >
          <span className="min-w-0 break-words text-sm text-g-text">{copyResult.message}</span>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {copyResult.canUndo ? (
              <button type="button" className="g-btn" onClick={() => void undoCopyWeek()} disabled={undoingCopy}>
                <Undo2 aria-hidden="true" />
                {undoingCopy ? t('Undoing...') : t('Undo')}
              </button>
            ) : null}
            {!copyResult.undone && copyResult.targetWeekStart !== weekStart ? (
              <button type="button" className="g-btn" onClick={() => showWeek(copyResult.targetWeekStart)}>
                {t('Show that week')}
              </button>
            ) : null}
            <button type="button" className="g-icon-btn" aria-label={t('Dismiss')} onClick={() => setCopyResult(null)}>
              <X aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
      {selectMode && activeView !== 'list' ? (
        <div
          className="sticky top-2 z-30 flex min-w-0 flex-col gap-2 rounded-g-md border border-g-accent/40 bg-g-bg/95 px-4 py-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between"
          role="region"
          aria-label={t('Selected days')}
          data-testid="range-select-bar"
        >
          <span className="min-w-0 break-words text-sm text-g-text" aria-live="polite">
            {selection
              ? t('Selected: {span}', { span: describeRangeSpan(selection.start, selection.end) })
              : t('Tap a day, then tap the last day of the range.')}
          </span>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button type="button" className="g-btn g-btn-accent" disabled={!selection} onClick={() => setRangeOpen(true)}>
              {t('Move or delete…')}
            </button>
            <button type="button" className="g-btn" onClick={toggleSelectMode}>{t('Done')}</button>
          </div>
        </div>
      ) : null}
      {success ? <PlanningNotice tone="success">{success}</PlanningNotice> : null}
      {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}

      <section className="g-card g-glass flex w-full min-w-0 max-w-full flex-col gap-3 p-[18px] lg:p-5" aria-label={t('Filters')}>
        <div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="g-field">
            <span className="g-field-label">{t('Status')}</span>
            <AppSelect value={filters.status} onChange={(selectedValue) => { setFilter('status', selectedValue); if (selectedValue === 'unplanned') { setView('list'); setFocusKey(null); } }}>
              {ASSIGNMENT_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(option.label)}
                </option>
              ))}
            </AppSelect>
          </label>
          <label className="g-field">
            <span className="g-field-label">{t('Athlete')}</span>
            <AppSelect value={filters.athleteId} onChange={(selectedValue) => setFilter('athleteId', selectedValue)}>
              <option value="">{t('All athletes')}</option>
              {sortedAthletes.map((athlete) => (
                <option key={athlete.athleteId} value={athlete.athleteId}>
                  {athleteDisplay(athlete)}
                </option>
              ))}
            </AppSelect>
          </label>
          <label className="g-field">
            <span className="g-field-label">{t('Group')}</span>
            <AppSelect value={filters.groupId} onChange={(selectedValue) => setFilter('groupId', selectedValue)}>
              <option value="">{t('All groups')}</option>
              {sortedGroups.map((group) => (
                <option key={group.groupId} value={group.groupId}>
                  {group.name}
                </option>
              ))}
            </AppSelect>
          </label>
          {activeView === 'list' ? (
          <div className="w-full min-w-0 max-w-full sm:col-span-2 lg:col-span-2">
            <DateRangeFields
              startDate={filters.dateFrom}
              endDate={filters.dateTo}
              onStartDateChange={(value) => setFilter('dateFrom', value)}
              onEndDateChange={(value) => setFilter('dateTo', value)}
              startLabel={t('Date from')}
              endLabel={t('Date to')}
              className="w-full min-w-0 max-w-full"
            />
          </div>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          {filters.status === 'unplanned' ? <span /> : <SegmentedControl ariaLabel={t('View')} value={activeView} onChange={(next) => { setView(next); if (next === 'board') setFocusKey(null); }} options={VIEW_OPTIONS_ALL.filter((option) => viewOptionsFor(isDesktop).includes(option.value)).map((option) => ({ ...option, label: t(option.label) }))} />}
          <button type="button" className="g-btn" onClick={() => void resetFilters()}>
            {t('Reset filters')}
          </button>
        </div>
      </section>

      {filters.status === 'unplanned' ? (
        <UnplannedRunsList clubId={clubId} today={today} dateFrom={filters.dateFrom} dateTo={filters.dateTo} athleteId={filters.athleteId} groupId={filters.groupId} />
      ) : activeView === 'athletes' ? (
        <CoachBoard
          clubId={clubId}
          coachEmail={coachEmail}
          weekStart={weekStart}
          today={today}
          onWeekChange={(next) => { setWeekStart(next); setSelectedDate(next); }}
          athletes={boardAthletes}
          assignments={assignments}
          onAssignmentsChange={setAssignments}
          templates={templates}
          loading={loading}
          onMoveTo={openRescheduleDialog}
          onShowInList={showAssignmentInList}
          onToggleKey={(assignment) => void handleToggleKeySession(assignment)}
          onScheduleCell={openCellSchedule}
          onReload={() => void loadAssignments(filters)}
          events={calendarEvents}
          onEventClick={(event) => openEventDialog(event, event.date)}
          rangeSelection={selectMode ? selection : null}
          onToggleRangeDay={selectMode ? (date) => setSelection((current) => toggleRangeDay(current, date)) : undefined}
          actions={(
            <>
              <button type="button" className={`g-btn ${selectMode ? 'g-btn-accent' : ''}`} onClick={toggleSelectMode} aria-pressed={selectMode}>
                <CalendarRange aria-hidden="true" />
                {t('Select days')}
              </button>
              <button type="button" className="g-btn" onClick={() => openEventDialog(null, selectedDate)}>
                <Flag aria-hidden="true" />
                {t('Add event')}
              </button>
              <button type="button" className="g-btn" onClick={openCopyDialog} aria-label={t('Copy this week to another week')}>
                <CopyPlus aria-hidden="true" />
                {t('Copy week')}
              </button>
            </>
          )}
        />
      ) : loading ? (
        <GlassLoadingState label={t('Loading scheduled workouts...')} />
      ) : activeView === 'board' ? (
        <section className="flex min-w-0 flex-col gap-3" aria-label={t('Week board')}>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button type="button" className="g-icon-btn" aria-label={t('Previous week')} onClick={() => shiftWeek(-7)}>
                <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
              </button>
              <button type="button" className="g-icon-btn" aria-label={t('Next week')} onClick={() => shiftWeek(7)}>
                <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
              </button>
              <span className="g-h3 g-num">{formatWeekRange(weekStart)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={`g-btn ${selectMode ? 'g-btn-accent' : ''}`} onClick={toggleSelectMode} aria-pressed={selectMode}>
                <CalendarRange aria-hidden="true" />
                {t('Select days')}
              </button>
              <button type="button" className="g-btn" onClick={() => openEventDialog(null, selectedDate)}>
                <Flag aria-hidden="true" />
                {t('Add event')}
              </button>
              <button type="button" className="g-btn" onClick={openCopyDialog}>
                <CopyPlus aria-hidden="true" />
                {t('Copy this week to…')}
              </button>
              <button type="button" className="g-btn" onClick={() => { setWeekStart(startOfWeek(today)); setSelectedDate(today); }}>
                {t('This week')}
              </button>
            </div>
          </div>

          {sortedAssignments.length === 0 ? (
            <GlassEmptyState
              icon={<CalendarDays />}
              title={t('No scheduled workouts found for current filters.')}
              action={<button type="button" className="g-btn g-btn-accent" onClick={openCreateDialog}>{t('Schedule workout')}</button>}
            />
          ) : (
            <>
              {/* Mobile / tablet: day strip + the selected day's cards */}
              <div className="flex min-w-0 flex-col gap-3 lg:hidden">
                <div className="g-glass grid grid-cols-7 gap-1 rounded-g-lg p-1.5" role="radiogroup" aria-label={t('Day')}>
                  {board.map((day) => {
                    const info = describeBoardDay(day.date);
                    const checked = day.date === selectedDay?.date;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        aria-label={tn(day.groups.length, '{weekday} {day}, {count} workout', '{weekday} {day}, {count} workouts', { weekday: info?.weekday ?? '', day: info?.day ?? '' })}
                        onClick={() => {
                          setSelectedDate(day.date);
                          if (selectMode) setSelection((current) => toggleRangeDay(current, day.date));
                        }}
                        className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-g-md text-center ${checked ? 'bg-[image:var(--g-grad)] text-g-on-accent' : selectMode && isDayInSelection(selection, day.date) ? 'bg-g-accent/20 text-g-text' : 'text-g-text-2 hover:bg-white/5'}`}
                      >
                        <span className="text-[12px] font-semibold uppercase">{info?.weekday.charAt(0)}</span>
                        <span className={`g-num text-lg leading-none ${day.date === today && !checked ? 'text-g-accent' : ''}`}>{info?.day}</span>
                        <span className={`h-1 w-1 rounded-full ${day.groups.length > 0 || eventsOnDate(calendarEvents, day.date).length > 0 ? (checked ? 'bg-g-on-accent' : 'bg-g-accent') : 'bg-transparent'}`} aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
                {selectedDay ? (
                  <div className="flex min-w-0 flex-col gap-1.5">
                    {eventsOnDate(calendarEvents, selectedDay.date).map((event) => (
                      <CalendarEventChip key={event.eventId} event={event} today={today} prefix={eventAudienceLabel(event)} onClick={(clicked) => openEventDialog(clicked, clicked.date)} />
                    ))}
                  </div>
                ) : null}
                {selectedDay && selectedDay.groups.length > 0 ? (
                  <div className="flex min-w-0 flex-col gap-2">
                    {selectedDay.groups.map((group) => renderBoardCard(group, false))}
                  </div>
                ) : (
                  <p className="g-hint m-0 text-sm">{t('Nothing scheduled on this day.')}</p>
                )}
              </div>

              {/* Desktop: seven day columns */}
              <div className="hidden min-w-0 grid-cols-7 gap-2 lg:grid">
                {board.map((day) => {
                  const info = describeBoardDay(day.date);
                  const isToday = day.date === today;
                  return (
                    <div key={day.date} className="flex min-w-0 flex-col gap-2">
                      {selectMode ? (
                        <button
                          type="button"
                          className={`g-label inline-flex min-h-11 items-center rounded-g-sm px-1 text-start hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent ${isToday ? 'text-g-accent' : ''} ${isDayInSelection(selection, day.date) ? 'bg-g-accent/20' : ''}`}
                          aria-pressed={isDayInSelection(selection, day.date)}
                          aria-label={t('{day}, select for range', { day: `${info?.weekday ?? ''} ${info?.day ?? ''}`.trim() })}
                          onClick={() => setSelection((current) => toggleRangeDay(current, day.date))}
                        >
                          {info?.weekday} {info?.day}
                        </button>
                      ) : (
                        <span className={`g-label ${isToday ? 'text-g-accent' : ''}`}>{info?.weekday} {info?.day}</span>
                      )}
                      <div className={`flex min-h-40 min-w-0 flex-col gap-2 rounded-g-md border p-1.5 ${isToday ? 'border-g-accent/40' : 'border-g-hair-soft'} ${selectMode && isDayInSelection(selection, day.date) ? 'bg-g-accent/10' : ''}`}>
                        {eventsOnDate(calendarEvents, day.date).map((event) => (
                          <CalendarEventChip key={event.eventId} event={event} today={today} prefix={eventAudienceLabel(event)} onClick={(clicked) => openEventDialog(clicked, clicked.date)} />
                        ))}
                        {day.groups.length === 0 ? (
                          <span className="g-small g-muted px-1.5 py-2 text-center">—</span>
                        ) : (
                          day.groups.map((group) => renderBoardCard(group, true))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="g-small g-muted m-0">{t('Select a card to manage it in the list (send to Garmin, cancel). Its calendar button moves it to another day.')}</p>
            </>
          )}
        </section>
      ) : listAssignments.length === 0 ? (
        <GlassEmptyState
          icon={<CalendarDays />}
          title={t('No scheduled workouts found for current filters.')}
          action={<button type="button" className="g-btn g-btn-accent" onClick={openCreateDialog}>{t('Schedule workout')}</button>}
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-3">
          {focusKey ? (
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="g-small g-sub">{tn(listAssignments.length, 'Showing one board card ({count} athlete)', 'Showing one board card ({count} athletes)')}</span>
              <button type="button" className="g-btn" onClick={() => setFocusKey(null)}>{t('Show all')}</button>
            </div>
          ) : null}
          <ul className="m-0 flex min-w-0 list-none flex-col gap-2.5 p-0">
            {listAssignments.map((assignment, assignmentIndex) => {
              const actionMenuId = getAssignmentActionKey(assignment, assignmentIndex);
              const athlete = athleteMap.get(assignment.athleteId);
              const isAssigned = assignment.status === 'assigned';
              const canCancelSingle = assignment.status === 'assigned' || assignment.status === 'completed';
              const isMultiAthleteBatch = assignment.isMultiAthleteBatch === true;
              // A copied week is one batch of many workouts and days: no "for all athletes" move or cancel there.
              const isUniformBatch = isMultiAthleteBatch && uniformBatchIds.has(assignment.assignmentBatchId);
              const canRescheduleBatch = isAssigned && isUniformBatch;
              const canCancelBatch = canCancelSingle && isUniformBatch;
              const canSendToGarmin = !isMultiAthleteBatch && isAssigned && (assignment.deliveryStatus === 'not_sent' || assignment.deliveryStatus === 'failed');
              const canToggleKey = canToggleKeySession(assignment);
              const hasMoreActions = isAssigned || canCancelSingle || canRescheduleBatch || canCancelBatch || canToggleKey;
              const batchAssignments = assignment.assignmentBatchId
                ? assignmentsByBatch.get(assignment.assignmentBatchId) ?? []
                : [];
              const isFirstBatchAssignment = assignment.assignmentBatchId
                ? firstAssignmentIdByBatch.get(assignment.assignmentBatchId) === assignment.assignedWorkoutId
                : false;
              const batchReadyCount = batchAssignments.filter(
                (item) => item.status === 'assigned' && (item.deliveryStatus === 'not_sent' || item.deliveryStatus === 'failed'),
              ).length;
              const batchAlreadySentCount = batchAssignments.filter(
                (item) => item.deliveryStatus === 'sent' || item.deliveryStatus === 'completed',
              ).length;
              const batchFailedCount = batchAssignments.filter((item) => item.deliveryStatus === 'failed').length;
              const canSendBatchToGarmin = isMultiAthleteBatch && isFirstBatchAssignment && batchReadyCount > 0;
              const executionStatus = readExecutionStatus(assignment);
              const compliancePercent = assignment.compliance?.scorePercent;
              const deliveryBadge = resolveCoachDeliveryBadge(assignment);
              // The whole card opens the run (planned vs actual) or the planned workout; buttons sit above it.
              const rowLink = resolveAssignmentRowLink(assignment, clubId, undefined, athlete ? athleteDisplay(athlete) : undefined);

              return (
                <li key={actionMenuId} className="g-card g-glass relative min-w-0 p-[18px] transition-colors hover:border-g-hair-strong lg:p-5">
                  <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {executionStatus ? (
                          <StatusBadge status={executionStatus} />
                        ) : (
                          <ToneBadge tone={assignment.status === 'cancelled' ? 'neutral' : assignment.status === 'completed' ? 'actual' : 'planned'}>
                            {formatAssignmentStatusLabel(assignment.status)}
                          </ToneBadge>
                        )}
                        {isKeySession(assignment) ? <KeySessionBadge /> : null}
                        {assignment.isCustomized ? <CustomizedBadge /> : null}
                        <TargetsRefreshedBadge refreshedAt={assignment.targetsRefreshedAt} />
                        <WorkoutCodeChip code={assignment.code} />
                        <ToneBadge tone={deliveryBadge.tone} plain className="h-auto min-h-6 max-w-full whitespace-normal py-1 text-start">
                          {deliveryBadge.label}
                        </ToneBadge>
                        {typeof compliancePercent === 'number' ? (
                          <span className="g-small g-num text-g-text-2" title={t('Compliance score')}>{t('{percent}% compliance', { percent: compliancePercent })}</span>
                        ) : null}
                      </div>
                      {rowLink ? (
                        <Link
                          to={rowLink.to}
                          state={rowLink.state}
                          data-row-link={rowLink.kind}
                          className="g-h3 m-0 inline-flex min-w-0 items-center gap-1 break-words text-g-text after:absolute after:inset-0 after:rounded-g-lg hover:underline focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-g-accent"
                        >
                          <span className="min-w-0 break-words">{assignment.name}</span>
                          <span className="sr-only">, {t(rowLink.label).toLowerCase()}</span>
                          <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" />
                        </Link>
                      ) : (
                        <p className="g-h3 m-0 break-words">{assignment.name}</p>
                      )}
                      <p className="g-small g-sub m-0 break-words">
                        {athlete ? `${athleteDisplay(athlete)} (${assignment.athleteEmail})` : assignment.athleteEmail || assignment.athleteId}
                      </p>
                      <p className="g-small g-muted m-0">{t('Scheduled date: {date}', { date: formatAppDate(assignment.scheduledDate) })}</p>
                      {deliveryBadge.detail ? (
                        <div className="flex min-w-0 flex-col" data-testid="garmin-delivery-failure">
                          <p className="g-small g-sub m-0 break-words">{deliveryBadge.detail}</p>
                          {deliveryBadge.technicalDetail ? (
                            <details className="g-small g-muted relative z-10 min-w-0">
                              <summary className="inline-flex min-h-11 cursor-pointer items-center">{t('Technical detail')}</summary>
                              <p className="m-0 break-words">{deliveryBadge.technicalDetail}</p>
                            </details>
                          ) : null}
                        </div>
                      ) : null}
                      {isMultiAthleteBatch && isFirstBatchAssignment ? (
                        <p className="g-small g-muted m-0">
                          {t('Group Garmin: {ready} ready · {sent} already sent · {failed} failed', { ready: batchReadyCount, sent: batchAlreadySentCount, failed: batchFailedCount })}
                        </p>
                      ) : null}
                    </div>

                    <div className="relative z-10 flex w-full flex-wrap items-center justify-start gap-2 sm:w-auto sm:justify-end">
                      {canSendBatchToGarmin ? (
                        <button
                          type="button"
                          className="g-btn"
                          onClick={() => void handleSendBatchToGarmin(assignment)}
                          disabled={sendingBatchId === assignment.assignmentBatchId}
                        >
                          {sendingBatchId === assignment.assignmentBatchId ? t('Sending...') : t('Send all to Garmin')}
                        </button>
                      ) : null}
                      {canSendToGarmin ? (
                        <button
                          type="button"
                          className="g-btn"
                          onClick={() => void handleSendToGarmin(assignment)}
                        >
                          {t('Send to Garmin')}
                        </button>
                      ) : null}
                      {hasMoreActions ? (
                        <DropdownMenu
                          open={openActionMenuId === actionMenuId}
                          onOpenChange={(open) => setOpenActionMenuId(open ? actionMenuId : null)}
                        >
                          <DropdownMenuTrigger asChild>
                            <button
                              id={`assignment-actions-${actionMenuId}`}
                              type="button"
                              className="g-icon-btn shrink-0"
                              title={t('More actions')}
                              aria-label={t('More actions for {name}', { name: assignment.name })}
                            >
                              <MoreHorizontal aria-hidden="true" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" sideOffset={8} className="z-[60] w-52">
                            {canToggleKey ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); void handleToggleKeySession(assignment); }}>
                                {getKeySessionMenuLabel(isKeySession(assignment))}
                              </DropdownMenuItem>
                            ) : null}
                            {canEditAssignmentContent(assignment) ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); setEditTarget(assignment); }}>
                                {t('Edit for this workout')}
                              </DropdownMenuItem>
                            ) : null}
                            {isAssigned && !isUniformBatch ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); openRescheduleDialog(assignment); }}>
                                {t('Move to…')}
                              </DropdownMenuItem>
                            ) : null}
                            {canRescheduleBatch ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); openRescheduleDialog(assignment); }}>
                                {t('Move this athlete to…')}
                              </DropdownMenuItem>
                            ) : null}
                            {canRescheduleBatch ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); openRescheduleBatchDialog(assignment); }}>
                                {t('Move all athletes to…')}
                              </DropdownMenuItem>
                            ) : null}
                            {canCancelSingle && !isUniformBatch ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); openCancelSingleDialog(assignment); }}>
                                {t('Cancel workout')}
                              </DropdownMenuItem>
                            ) : null}
                            {canCancelSingle && isUniformBatch ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); openCancelSingleDialog(assignment); }}>
                                {t('Cancel for this athlete')}
                              </DropdownMenuItem>
                            ) : null}
                            {canCancelBatch ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); openCancelBatchDialog(assignment); }}>
                                {t('Cancel for all athletes')}
                              </DropdownMenuItem>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <AssignmentContentEditor
        assignment={editTarget}
        athleteName={editTarget ? (athleteMap.get(editTarget.athleteId) ? athleteDisplay(athleteMap.get(editTarget.athleteId) as Athlete) : editTarget.athleteEmail || editTarget.athleteId) : ''}
        clubId={clubId}
        coachEmail={coachEmail}
        onClose={() => setEditTarget(null)}
        onSaved={handleContentSaved}
      />

      <ScheduleWorkoutDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        source={null}
        workoutOptions={libraryOptions}
        athletes={athletes}
        groups={groups}
        initialAthleteId={cellPreset?.athleteId ?? (filters.athleteId && athleteMap.has(filters.athleteId) ? filters.athleteId : undefined)}
        initialDate={cellPreset?.date ?? (activeView === 'board' ? selectedDate : undefined)}
        onScheduled={() => {
          setSuccess(t('Workout scheduled.'));
          void loadAssignments(filters);
        }}
        onDelivered={() => void loadAssignments(filters)}
      />

      <RangeOpsDialog
        open={rangeOpen}
        onOpenChange={setRangeOpen}
        owner={{ clubId, coachEmail }}
        initialFrom={selection?.start ?? weekStart}
        initialTo={selection?.end ?? weekEnd}
        filter={{ athleteId: filters.athleteId, groupId: filters.groupId }}
        filterLabel={filterScopeLabel}
        onDone={handleRangeDone}
      />

      <CalendarEventDialog
        open={eventDialog !== null}
        onOpenChange={(open) => { if (!open) setEventDialog(null); }}
        mode="coach"
        event={eventDialog?.event ?? null}
        initialDate={eventDialog?.date ?? selectedDate}
        initialAthleteId={eventDialog?.athleteId ?? (filters.athleteId || undefined)}
        athletes={athletes}
        groups={groups}
        onSaved={(saved) => applyEventSaved(saved)}
        onDeleted={applyEventDeleted}
      />

      <BoardToast key={rangeToast?.id ?? 0} toast={rangeToast} onDismiss={() => setRangeToast(null)} />

      <Dialog open={copyOpen} onOpenChange={setCopyOpen}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Copy this week')}</DialogTitle>
            <DialogDescription className="text-g-muted">
              {t('Copies {range} to another week. Copies are not sent to Garmin.', { range: formatWeekRange(weekStart) })}
            </DialogDescription>
          </DialogHeader>

          <div className="flex min-w-0 flex-col gap-4" data-testid="copy-week-dialog">
            <div className="flex min-w-0 flex-col gap-2">
              <span className="g-field-label">{t('Copy to')}</span>
              <div className="flex min-w-0 items-center justify-between gap-2">
                <button
                  type="button"
                  className="g-icon-btn"
                  aria-label={t('Earlier week')}
                  onClick={() => setCopyTargetWeek((current) => shiftWeeks(current, -1))}
                >
                  <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
                </button>
                <span className="g-h3 g-num min-w-0 truncate text-center" aria-live="polite">
                  {describeCopyTarget(weekStart, copyTargetWeek)}
                </span>
                <button
                  type="button"
                  className="g-icon-btn"
                  aria-label={t('Later week')}
                  onClick={() => setCopyTargetWeek((current) => shiftWeeks(current, 1))}
                >
                  <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
                </button>
              </div>
            </div>

            {copyFilterScope ? (
              <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
                <legend className="g-field-label mb-2">{t('Whose workouts')}</legend>
                {([
                  { value: 'filter', label: copyFilterLabel },
                  { value: 'club', label: t('Whole club') },
                ] as const).map((option) => (
                  <label
                    key={option.value}
                    className={`flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-g-md border px-3.5 py-2 ${copyScope === option.value ? 'border-g-accent/50 bg-actual/10' : 'border-g-hair bg-white/[0.03] hover:bg-white/5'}`}
                  >
                    <input
                      type="radio"
                      name="copy-week-scope"
                      value={option.value}
                      checked={copyScope === option.value}
                      onChange={() => setCopyScope(option.value)}
                      className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
                    />
                    <span className="min-w-0 flex-1 break-words text-sm text-g-text">{option.label}</span>
                  </label>
                ))}
              </fieldset>
            ) : (
              <div className="flex min-w-0 flex-col gap-2">
                <span className="g-field-label">{t('Whose workouts')}</span>
                <p className="g-small g-sub m-0">{t('Everyone in the club. Filter by an athlete or a group to copy only theirs.')}</p>
              </div>
            )}
          </div>

          {copyError ? <PlanningNotice tone="error">{copyError}</PlanningNotice> : null}

          <DialogFooter className="gap-2">
            <button type="button" className="g-btn" onClick={() => setCopyOpen(false)}>
              {t('Cancel')}
            </button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void submitCopyWeek()} disabled={copying}>
              {copying ? t('Copying...') : t('Copy week')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={rescheduleOpen}
        onOpenChange={(open) => {
          setRescheduleOpen(open);
          if (!open) {
            setRescheduleTarget(null);
            setRescheduleBatchTarget(null);
          }
        }}
      >
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="break-words">
              {rescheduleBatchTarget ? t('Move {name} for all athletes', { name: rescheduleBatchTarget.name }) : t('Move {name}', { name: rescheduleTarget?.name ?? t('workout') })}
            </DialogTitle>
            <DialogDescription className="text-g-muted">
              {rescheduleBatchTarget
                ? t('Pick the day it moves to, for everyone it was scheduled for together.')
                : t('Pick the day it moves to.')}
            </DialogDescription>
          </DialogHeader>

          {moveFromDate ? (
            <DayPicker
              key={moveFromDate}
              label={t('Move to')}
              value={rescheduleDate}
              onChange={(date) => {
                setRescheduleDate(date);
                setRescheduleError('');
              }}
              today={today}
              initialWeekStart={moveFromDate}
              isDisabled={(date) => date === moveFromDate}
              hint={t('Now on {day}', { day: formatDayLabel(moveFromDate) })}
            />
          ) : null}

          {rescheduleError ? <PlanningNotice tone="error">{rescheduleError}</PlanningNotice> : null}

          <DialogFooter className="gap-2">
            <button
              type="button"
              className="g-btn"
              onClick={() => {
                setRescheduleOpen(false);
                setRescheduleTarget(null);
                setRescheduleBatchTarget(null);
              }}
            >
              {t('Cancel')}
            </button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void submitReschedule()} disabled={rescheduling || !rescheduleDate}>
              {rescheduling ? t('Moving...') : rescheduleDate ? t('Move to {day}', { day: formatDayLabel(rescheduleDate) }) : t('Pick a day')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelSingleOpen} onOpenChange={setCancelSingleOpen}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Cancel workout for this athlete?')}</DialogTitle>
            <DialogDescription className="text-g-muted">
              {t('This will cancel the scheduled workout for this athlete.')}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2">
            <button
              type="button"
              className="g-btn"
              onClick={() => {
                setCancelSingleOpen(false);
                setCancelSingleTarget(null);
              }}
            >
              {t('Keep workout')}
            </button>
            <button
              type="button"
              className="g-btn border-missed/45 text-missed"
              onClick={() => cancelSingleTarget ? void handleCancelSingle(cancelSingleTarget) : undefined}
              disabled={cancelSingleLoading || !cancelSingleTarget}
            >
              {cancelSingleLoading ? t('Cancelling...') : t('Cancel workout')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelBatchOpen} onOpenChange={setCancelBatchOpen}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Cancel workout for all athletes?')}</DialogTitle>
            <DialogDescription className="text-g-muted">
              {t('This will cancel the scheduled workout for all athletes in the group.')}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2">
            <button
              type="button"
              className="g-btn"
              onClick={() => {
                setCancelBatchOpen(false);
                setCancelBatchTarget(null);
              }}
            >
              {t('Keep workouts')}
            </button>
            <button
              type="button"
              className="g-btn border-missed/45 text-missed"
              onClick={() => cancelBatchTarget?.assignmentBatchId ? void handleCancelBatch(cancelBatchTarget.assignmentBatchId) : undefined}
              disabled={cancelBatchLoading || !cancelBatchTarget?.assignmentBatchId}
            >
              {cancelBatchLoading ? t('Cancelling...') : t('Cancel for all athletes')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
