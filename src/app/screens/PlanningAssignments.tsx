import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CalendarDays, ChevronLeft, ChevronRight, MoreHorizontal, Plus, RefreshCw } from 'lucide-react';
import { DateInputField, DateRangeFields } from '../components/DateRangeFields';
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
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import { PlanningNotice } from '../components/planning/WorkoutStructureBar';
import { ScheduleWorkoutDialog } from '../components/planning/ScheduleWorkoutDialog';
import { scheduleSourceFromTemplate } from '../components/planning/schedule-dialog-state';
import {
  addDaysIso,
  assignmentBoardKey,
  buildAssignmentBoard,
  describeBoardDay,
  formatWeekRange,
  startOfIsoWeek,
  summarizeAssignmentExecution,
  todayIsoDate,
  type BoardGroup,
} from '../components/planning/assignment-board';
import { resolveAssignmentRowLink } from '../components/planning/assignment-row-link';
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
  getPlannedWorkouts,
  getPlanningAthletes,
  getPlanningGroups,
  getWorkoutTemplates,
  listCoachAssignments,
  rescheduleAssignment,
  rescheduleAssignmentBatch,
  sendAssignmentToGarmin,
} from '../api/coach';
import type {
  AssignedWorkout,
  Athlete,
  AthleteGroup,
  CoachAssignmentsQuery,
  PlannedWorkout,
  WorkoutTemplate,
} from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { toApiError } from '../api/client';

type FilterState = {
  status: string;
  athleteId: string;
  dateFrom: string;
  dateTo: string;
};

const ASSIGNMENT_STATUS_OPTIONS = [
  { value: '', label: 'All visible' },
  { value: 'assigned', label: 'Scheduled' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
] as const;

function emptyFilters(): FilterState {
  return {
    status: '',
    athleteId: '',
    dateFrom: '',
    dateTo: '',
  };
}

type AssignmentView = 'board' | 'list';

const SELECT_CLASS = 'g-input h-11 text-base md:text-[13.5px]';

const VIEW_OPTIONS: ReadonlyArray<SegmentOption<AssignmentView>> = [
  { value: 'board', label: 'Week board' },
  { value: 'list', label: 'List' },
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
  const [view, setView] = useState<AssignmentView>(() => (searchParams.get('view') === 'list' ? 'list' : 'board'));
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState(() => startOfIsoWeek(todayIsoDate()));
  const [selectedDate, setSelectedDate] = useState(() => todayIsoDate());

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

  const loadAssignments = useCallback(async (nextFilters: FilterState) => {
    try {
      setLoading(true);
      setError('');

      const query: CoachAssignmentsQuery = { clubId };
      if (nextFilters.athleteId) query.athleteId = nextFilters.athleteId;
      if (nextFilters.dateFrom) query.dateFrom = nextFilters.dateFrom;
      if (nextFilters.dateTo) query.dateTo = nextFilters.dateTo;
      if (nextFilters.status) query.status = nextFilters.status;

      const response = await listCoachAssignments(query);
      setAssignments(response.items);
    } catch (err) {
      setAssignments([]);
      setError(toApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  const reloadAll = useCallback(async () => {
    try {
      await loadBaseData();
      await loadAssignments(filters);
    } catch (err) {
      setError(toApiError(err).message);
    }
  }, [filters, loadAssignments, loadBaseData]);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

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
    setCreateOpen(true);
  };

  const openRescheduleDialog = (assignment: AssignedWorkout) => {
    setRescheduleTarget(assignment);
    setRescheduleBatchTarget(null);
    setRescheduleDate(assignment.scheduledDate);
    setRescheduleError('');
    setRescheduleOpen(true);
  };

  const openRescheduleBatchDialog = (assignment: AssignedWorkout) => {
    setRescheduleBatchTarget(assignment);
    setRescheduleTarget(null);
    setRescheduleDate(assignment.scheduledDate);
    setRescheduleError('');
    setRescheduleOpen(true);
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
      if (!rescheduleDate.trim()) throw new Error('Scheduled date is required.');

      if (rescheduleBatchTarget?.assignmentBatchId && rescheduleBatchTarget.isMultiAthleteBatch) {
        const response = await rescheduleAssignmentBatch(rescheduleBatchTarget.assignmentBatchId, {
          clubId,
          coachEmail,
          scheduledDate: rescheduleDate,
        });
        if (response.failedCount > 0) {
          setError('Some athletes were updated, but Garmin update failed for others.');
        }
        setSuccess(`Rescheduled ${response.rescheduledCount} workout${response.rescheduledCount === 1 ? '' : 's'}.`);
      } else if (rescheduleTarget) {
        await rescheduleAssignment(rescheduleTarget.assignedWorkoutId, { clubId, coachEmail, scheduledDate: rescheduleDate });
        setSuccess('Scheduled workout updated.');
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
      setSuccess('Scheduled workout cancelled.');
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
        setError('Some athletes were updated, but Garmin update failed for others.');
      }
      setCancelBatchOpen(false);
      setCancelBatchTarget(null);
      setSuccess(`Cancelled for all athletes (${response.cancelledCount} workouts).`);
      await loadAssignments(filters);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setCancelBatchLoading(false);
    }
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
        setSuccess(response.message || 'Garmin delivery updated.');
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
      setSuccess('No workouts in this group need Garmin delivery.');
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
          `${sentCount} sent, ${alreadySentCount} already sent, ${failed.length} failed. `
          + `${firstFailure.assignment.athleteEmail}: ${firstFailure.message}`,
        );
      }
      if (sentCount > 0) {
        setSuccess(`Sent ${sentCount} workout${sentCount === 1 ? '' : 's'} to Garmin for this group.`);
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
          text: 'Estimate unavailable',
          warning: assignment.estimateWarnings?.[0] || '',
        };
      }

      if (assignment.estimateStatus === 'partial') {
        const distanceText =
          assignment.estimatedDistanceMeters && assignment.estimatedDistanceMeters > 0
            ? `at least ${formatDistance(assignment.estimatedDistanceMeters)}`
            : 'distance —';
        return {
          text: `${formatDuration(assignment.estimatedDurationSeconds ?? 0)} · ${distanceText} · avg pace —`,
          warning: assignment.estimateWarnings?.[0] || 'Partial estimate: some HR/Easy targets cannot infer distance.',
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
        text: 'Missing base pace — estimate unavailable',
        warning: '',
      };
    }

    const totals = calculateSmartWorkoutTotals(plannedWorkout.steps, { base10kPaceSeconds });
    if (totals.totalSeconds <= 0 && totals.totalMeters <= 0) {
      return {
        text: 'Estimate unavailable',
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
      return athlete ? athleteDisplay(athlete) : group.items[0].athleteEmail || 'Athlete';
    }
    const groupName = group.groupId ? groupMap.get(group.groupId)?.name : '';
    return `${groupName || 'Athletes'} · ${group.items.length}`;
  };

  const openBoardGroup = (group: BoardGroup<AssignedWorkout>) => {
    setFocusKey(group.key);
    setView('list');
  };

  const renderBoardCard = (group: BoardGroup<AssignedWorkout>, compact: boolean) => {
    const summary = summarizeAssignmentExecution(group.items);
    const singleStatus = group.items.length === 1 ? readExecutionStatus(group.items[0]) : null;
    return (
      <button
        key={group.key}
        type="button"
        onClick={() => openBoardGroup(group)}
        className={`g-tile flex w-full min-w-0 flex-col items-start gap-1.5 overflow-hidden text-left transition-colors hover:border-g-hair-strong ${compact ? 'p-2.5' : ''}`}
        aria-label={`${group.name}, ${recipientLabel(group)}, ${singleStatus ? EXECUTION_STATUS_LABELS[singleStatus] : summary.label}. Show in list`}
      >
        <span className={`w-full break-words font-semibold leading-tight text-g-text ${compact ? 'text-[13px]' : 'text-sm'}`}>{group.name}</span>
        <span className="g-small g-muted w-full truncate">{recipientLabel(group)}</span>
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          {singleStatus ? (
            <StatusBadge status={singleStatus} />
          ) : (
            <ToneBadge tone={summary.tone} className="max-w-full whitespace-normal text-left">{summary.label}</ToneBadge>
          )}
          {summary.averageCompliancePercent != null ? (
            <span className="g-small g-num text-g-text-2" title="Average compliance">{summary.averageCompliancePercent}%</span>
          ) : null}
        </span>
      </button>
    );
  };

  const headerActions = (
    <>
      <button type="button" className="g-btn" onClick={() => void reloadAll()}>
        <RefreshCw aria-hidden="true" />
        Refresh
      </button>
      <button type="button" className="g-btn g-btn-accent" onClick={openCreateDialog}>
        <Plus aria-hidden="true" />
        Schedule workout
      </button>
    </>
  );

  const today = todayIsoDate();
  const selectedDay = board.find((day) => day.date === selectedDate) ?? board[0];

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pb-8 pt-4 text-g-text lg:p-0">
      <ShellTopbarActions>{headerActions}</ShellTopbarActions>
      <PageHeader
        title="Scheduled Workouts"
        subtitle={activeView === 'board' ? `Week of ${formatWeekRange(weekStart)}` : 'Scheduled workouts, latest changes first.'}
        actions={<div className="flex flex-wrap gap-2.5 lg:hidden">{headerActions}</div>}
      />

      {success ? <PlanningNotice tone="success">{success}</PlanningNotice> : null}
      {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}

      <section className="g-card g-glass flex w-full min-w-0 max-w-full flex-col gap-3 p-[18px] lg:p-5" aria-label="Filters">
        <div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="g-field">
            <span className="g-field-label">Status</span>
            <select value={filters.status} onChange={(e) => setFilter('status', e.target.value)} className={SELECT_CLASS}>
              {ASSIGNMENT_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="g-field">
            <span className="g-field-label">Athlete</span>
            <select value={filters.athleteId} onChange={(e) => setFilter('athleteId', e.target.value)} className={SELECT_CLASS}>
              <option value="">All athletes</option>
              {sortedAthletes.map((athlete) => (
                <option key={athlete.athleteId} value={athlete.athleteId}>
                  {athleteDisplay(athlete)}
                </option>
              ))}
            </select>
          </label>
          <div className="w-full min-w-0 max-w-full sm:col-span-2">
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
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <SegmentedControl ariaLabel="View" value={activeView} onChange={(next) => { setView(next); if (next === 'board') setFocusKey(null); }} options={VIEW_OPTIONS} />
          <button type="button" className="g-btn" onClick={() => void resetFilters()}>
            Reset filters
          </button>
        </div>
      </section>

      {loading ? (
        <GlassLoadingState label="Loading scheduled workouts..." />
      ) : activeView === 'board' ? (
        <section className="flex min-w-0 flex-col gap-3" aria-label="Week board">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button type="button" className="g-icon-btn" aria-label="Previous week" onClick={() => shiftWeek(-7)}>
                <ChevronLeft aria-hidden="true" />
              </button>
              <button type="button" className="g-icon-btn" aria-label="Next week" onClick={() => shiftWeek(7)}>
                <ChevronRight aria-hidden="true" />
              </button>
              <span className="g-h3 g-num">{formatWeekRange(weekStart)}</span>
            </div>
            <button type="button" className="g-btn" onClick={() => { setWeekStart(startOfIsoWeek(today)); setSelectedDate(today); }}>
              This week
            </button>
          </div>

          {sortedAssignments.length === 0 ? (
            <GlassEmptyState
              icon={<CalendarDays />}
              title="No scheduled workouts found for current filters."
              action={<button type="button" className="g-btn g-btn-accent" onClick={openCreateDialog}>Schedule workout</button>}
            />
          ) : (
            <>
              {/* Mobile / tablet: day strip + the selected day's cards */}
              <div className="flex min-w-0 flex-col gap-3 lg:hidden">
                <div className="g-glass grid grid-cols-7 gap-1 rounded-g-lg p-1.5" role="radiogroup" aria-label="Day">
                  {board.map((day) => {
                    const info = describeBoardDay(day.date);
                    const checked = day.date === selectedDay?.date;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        aria-label={`${info?.weekday ?? ''} ${info?.day ?? ''}, ${day.groups.length} workouts`}
                        onClick={() => setSelectedDate(day.date)}
                        className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-g-md text-center ${checked ? 'bg-[image:var(--g-grad)] text-g-on-accent' : 'text-g-text-2 hover:bg-white/5'}`}
                      >
                        <span className="text-[11px] font-semibold uppercase">{info?.weekday.charAt(0)}</span>
                        <span className={`g-num text-lg leading-none ${day.date === today && !checked ? 'text-g-accent' : ''}`}>{info?.day}</span>
                        <span className={`h-1 w-1 rounded-full ${day.groups.length > 0 ? (checked ? 'bg-g-on-accent' : 'bg-g-accent') : 'bg-transparent'}`} aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
                {selectedDay && selectedDay.groups.length > 0 ? (
                  <div className="flex min-w-0 flex-col gap-2">
                    {selectedDay.groups.map((group) => renderBoardCard(group, false))}
                  </div>
                ) : (
                  <p className="g-hint m-0 text-sm">Nothing scheduled on this day.</p>
                )}
              </div>

              {/* Desktop: seven day columns */}
              <div className="hidden min-w-0 grid-cols-7 gap-2 lg:grid">
                {board.map((day) => {
                  const info = describeBoardDay(day.date);
                  const isToday = day.date === today;
                  return (
                    <div key={day.date} className="flex min-w-0 flex-col gap-2">
                      <span className={`g-label ${isToday ? 'text-g-accent' : ''}`}>{info?.weekday} {info?.day}</span>
                      <div className={`flex min-h-40 min-w-0 flex-col gap-2 rounded-g-md border p-1.5 ${isToday ? 'border-g-accent/40' : 'border-g-hair-soft'}`}>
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
              <p className="g-small g-muted m-0">Select a card to manage it in the list (send to Garmin, reschedule, cancel).</p>
            </>
          )}
        </section>
      ) : listAssignments.length === 0 ? (
        <GlassEmptyState
          icon={<CalendarDays />}
          title="No scheduled workouts found for current filters."
          action={<button type="button" className="g-btn g-btn-accent" onClick={openCreateDialog}>Schedule workout</button>}
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-3">
          {focusKey ? (
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="g-small g-sub">Showing one board card ({listAssignments.length} {listAssignments.length === 1 ? 'athlete' : 'athletes'})</span>
              <button type="button" className="g-btn" onClick={() => setFocusKey(null)}>Show all</button>
            </div>
          ) : null}
          <ul className="m-0 flex min-w-0 list-none flex-col gap-2.5 p-0">
            {listAssignments.map((assignment, assignmentIndex) => {
              const actionMenuId = getAssignmentActionKey(assignment, assignmentIndex);
              const athlete = athleteMap.get(assignment.athleteId);
              const isAssigned = assignment.status === 'assigned';
              const canCancelSingle = assignment.status === 'assigned' || assignment.status === 'completed';
              const isMultiAthleteBatch = assignment.isMultiAthleteBatch === true;
              const canRescheduleBatch = isAssigned && isMultiAthleteBatch;
              const canCancelBatch = canCancelSingle && isMultiAthleteBatch;
              const canSendToGarmin = !isMultiAthleteBatch && isAssigned && (assignment.deliveryStatus === 'not_sent' || assignment.deliveryStatus === 'failed');
              const hasMoreActions = isAssigned || canCancelSingle || canRescheduleBatch || canCancelBatch;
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
              const rowLink = resolveAssignmentRowLink(assignment, clubId);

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
                        <ToneBadge tone={deliveryBadge.tone} plain className="h-auto min-h-6 max-w-full whitespace-normal py-1 text-left">
                          {deliveryBadge.label}
                        </ToneBadge>
                        {typeof compliancePercent === 'number' ? (
                          <span className="g-small g-num text-g-text-2" title="Compliance score">{compliancePercent}% compliance</span>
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
                          <span className="sr-only">, {rowLink.label.toLowerCase()}</span>
                          <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-g-muted" />
                        </Link>
                      ) : (
                        <p className="g-h3 m-0 break-words">{assignment.name}</p>
                      )}
                      <p className="g-small g-sub m-0 break-words">
                        {athlete ? `${athleteDisplay(athlete)} (${assignment.athleteEmail})` : assignment.athleteEmail || assignment.athleteId}
                      </p>
                      <p className="g-small g-muted m-0">Scheduled date: {formatAppDate(assignment.scheduledDate)}</p>
                      {deliveryBadge.detail ? (
                        <div className="flex min-w-0 flex-col" data-testid="garmin-delivery-failure">
                          <p className="g-small g-sub m-0 break-words">{deliveryBadge.detail}</p>
                          {deliveryBadge.technicalDetail ? (
                            <details className="g-small g-muted relative z-10 min-w-0">
                              <summary className="inline-flex min-h-11 cursor-pointer items-center">Technical detail</summary>
                              <p className="m-0 break-words">{deliveryBadge.technicalDetail}</p>
                            </details>
                          ) : null}
                        </div>
                      ) : null}
                      {isMultiAthleteBatch && isFirstBatchAssignment ? (
                        <p className="g-small g-muted m-0">
                          Group Garmin: {batchReadyCount} ready · {batchAlreadySentCount} already sent · {batchFailedCount} failed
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
                          {sendingBatchId === assignment.assignmentBatchId ? 'Sending...' : 'Send all to Garmin'}
                        </button>
                      ) : null}
                      {canSendToGarmin ? (
                        <button
                          type="button"
                          className="g-btn"
                          onClick={() => void handleSendToGarmin(assignment)}
                        >
                          Send to Garmin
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
                              title="More actions"
                              aria-label={`More actions for ${assignment.name}`}
                            >
                              <MoreHorizontal aria-hidden="true" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" sideOffset={8} className="z-[60] w-52">
                            {isAssigned && !isMultiAthleteBatch ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); openRescheduleDialog(assignment); }}>
                                Reschedule
                              </DropdownMenuItem>
                            ) : null}
                            {canRescheduleBatch ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); openRescheduleDialog(assignment); }}>
                                Reschedule for this athlete
                              </DropdownMenuItem>
                            ) : null}
                            {canRescheduleBatch ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); openRescheduleBatchDialog(assignment); }}>
                                Reschedule for all athletes
                              </DropdownMenuItem>
                            ) : null}
                            {canCancelSingle && !isMultiAthleteBatch ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); openCancelSingleDialog(assignment); }}>
                                Cancel workout
                              </DropdownMenuItem>
                            ) : null}
                            {canCancelSingle && isMultiAthleteBatch ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); openCancelSingleDialog(assignment); }}>
                                Cancel for this athlete
                              </DropdownMenuItem>
                            ) : null}
                            {canCancelBatch ? (
                              <DropdownMenuItem onClick={() => { setOpenActionMenuId(null); openCancelBatchDialog(assignment); }}>
                                Cancel for all athletes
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

      <ScheduleWorkoutDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        source={null}
        workoutOptions={libraryOptions}
        athletes={athletes}
        groups={groups}
        initialAthleteId={filters.athleteId && athleteMap.has(filters.athleteId) ? filters.athleteId : undefined}
        initialDate={activeView === 'board' ? selectedDate : undefined}
        onScheduled={() => {
          setSuccess('Workout scheduled.');
          void loadAssignments(filters);
        }}
        onDelivered={() => void loadAssignments(filters)}
      />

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
            <DialogTitle>{rescheduleBatchTarget ? 'Reschedule workout for all athletes' : 'Reschedule scheduled workout'}</DialogTitle>
            <DialogDescription className="text-g-muted">
              {rescheduleBatchTarget
                ? 'Update the scheduled date for all athletes in this batch.'
                : 'Update the scheduled date for this workout.'}
            </DialogDescription>
          </DialogHeader>

          <DateInputField
            label="Scheduled date"
            value={rescheduleDate}
            onChange={setRescheduleDate}
            clearable={false}
            className="w-full min-w-0 max-w-full"
          />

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
              Cancel
            </button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void submitReschedule()} disabled={rescheduling}>
              {rescheduling ? 'Saving...' : rescheduleBatchTarget ? 'Reschedule all athletes' : 'Save date'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelSingleOpen} onOpenChange={setCancelSingleOpen}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel workout for this athlete?</DialogTitle>
            <DialogDescription className="text-g-muted">
              This will cancel the scheduled workout for this athlete.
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
              Keep workout
            </button>
            <button
              type="button"
              className="g-btn border-missed/45 text-missed"
              onClick={() => cancelSingleTarget ? void handleCancelSingle(cancelSingleTarget) : undefined}
              disabled={cancelSingleLoading || !cancelSingleTarget}
            >
              {cancelSingleLoading ? 'Cancelling...' : 'Cancel workout'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelBatchOpen} onOpenChange={setCancelBatchOpen}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel workout for all athletes?</DialogTitle>
            <DialogDescription className="text-g-muted">
              This will cancel the scheduled workout for all athletes in the group.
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
              Keep workouts
            </button>
            <button
              type="button"
              className="g-btn border-missed/45 text-missed"
              onClick={() => cancelBatchTarget?.assignmentBatchId ? void handleCancelBatch(cancelBatchTarget.assignmentBatchId) : undefined}
              disabled={cancelBatchLoading || !cancelBatchTarget?.assignmentBatchId}
            >
              {cancelBatchLoading ? 'Cancelling...' : 'Cancel for all athletes'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
