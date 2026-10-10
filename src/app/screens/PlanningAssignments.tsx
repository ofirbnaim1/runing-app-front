import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, MoreHorizontal, Plus, RefreshCw } from 'lucide-react';
import { DateInputField, DateRangeFields } from '../components/DateRangeFields';
import { LoadingState } from '../components/LoadingState';
import { formatAssignmentStatusLabel } from '../components/planning/AssignedWorkoutPresentation';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { Label } from '../components/ui/label';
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
import { AthleteEstimateBreakdown } from '../components/planning/AthleteEstimateBreakdown';
import { formatAppDate } from '../utils/formatters';
import {
  assignPlannedWorkout,
  cancelAssignment,
  cancelAssignmentBatch,
  getPlannedWorkouts,
  getPlanningAthletes,
  getPlanningGroups,
  listCoachAssignments,
  previewPlannedWorkoutAssignments,
  rescheduleAssignment,
  rescheduleAssignmentBatch,
  sendAssignmentToGarmin,
} from '../api/coach';
import type {
  AssignedWorkout,
  AssignmentDeliveryStatus,
  Athlete,
  AthleteGroup,
  CoachAssignmentsQuery,
  PlannedWorkout,
  WorkoutAssignmentPreviewItem,
  WorkoutStep,
} from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { toApiError } from '../api/client';

type AssignmentTargetMode = 'single' | 'multiple' | 'group';

type CreateAssignmentFormState = {
  plannedWorkoutId: string;
  scheduledDate: string;
  mode: AssignmentTargetMode;
  athleteId: string;
  athleteIds: string[];
  groupId: string;
};

type FilterState = {
  status: string;
  athleteId: string;
  dateFrom: string;
  dateTo: string;
};

type AthleteEstimateRow = {
  athleteId: string;
  name: string;
  base10kPaceSeconds: number | null;
  totalSeconds: number;
  totalMeters: number;
  averagePace: string;
  hasEstimate: boolean;
  missingBasePace: boolean;
  unavailableReason: 'missing_base_pace' | 'open_steps' | null;
  steps: WorkoutStep[];
};

const ASSIGNMENT_STATUS_OPTIONS = [
  { value: '', label: 'All visible' },
  { value: 'assigned', label: 'Scheduled' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
] as const;

function emptyCreateForm(): CreateAssignmentFormState {
  return {
    plannedWorkoutId: '',
    scheduledDate: '',
    mode: 'single',
    athleteId: '',
    athleteIds: [],
    groupId: '',
  };
}

function emptyFilters(): FilterState {
  return {
    status: '',
    athleteId: '',
    dateFrom: '',
    dateTo: '',
  };
}

function statusClass(status: string) {
  if (status === 'assigned') return 'bg-blue-500/20 text-blue-300 border-blue-500/30';
  if (status === 'completed') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
  if (status === 'cancelled') return 'bg-zinc-700/40 text-zinc-300 border-zinc-600';
  return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
}

function deliveryStatusClass(status: string) {
  if (status === 'sent') return 'bg-blue-500/20 text-blue-300 border-blue-500/30';
  if (status === 'completed') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
  if (status === 'failed') return 'bg-red-500/20 text-red-300 border-red-500/30';
  return 'bg-zinc-700/40 text-zinc-300 border-zinc-600';
}

function deliveryStatusLabel(status: AssignmentDeliveryStatus) {
  switch (status) {
    case 'not_sent':
      return 'Not sent';
    case 'sending':
      return 'Sending';
    case 'sent':
      return 'Sent';
    case 'failed':
      return 'Failed';
    case 'completed':
      return 'Completed';
    default:
      return status;
  }
}

function athleteDisplay(athlete: Athlete) {
  return athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim() || athlete.email;
}

function formatEstimateParts(totalSeconds: number, totalMeters: number, averagePace: string) {
  const parts = [];
  if (totalSeconds > 0) parts.push(formatDuration(totalSeconds));
  if (totalMeters > 0) parts.push(formatDistance(totalMeters));
  if (averagePace && averagePace !== '\u2014') parts.push(averagePace);
  return parts.join(' · ');
}

function estimateUnavailableText(reason: AthleteEstimateRow['unavailableReason']) {
  if (reason === 'open_steps') return 'Open steps do not have estimated distance or time.';
  return 'Missing base pace — estimate unavailable';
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [filters, setFilters] = useState<FilterState>(emptyFilters);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateAssignmentFormState>(emptyCreateForm);
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);
  const [expandedEstimateAthletes, setExpandedEstimateAthletes] = useState<Set<string>>(new Set());
  const [createPreviewItems, setCreatePreviewItems] = useState<WorkoutAssignmentPreviewItem[]>([]);
  const [createPreviewError, setCreatePreviewError] = useState('');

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

  const loadBaseData = useCallback(async () => {
    const [athleteResponse, groupResponse, plannedResponse] = await Promise.all([
      getPlanningAthletes(clubId),
      getPlanningGroups(clubId),
      getPlannedWorkouts(clubId),
    ]);

    setAthletes(athleteResponse.items);
    setGroups(groupResponse.items);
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

  const activePlannedWorkouts = useMemo(
    () => plannedWorkouts.filter((plannedWorkout) => plannedWorkout.status !== 'archived'),
    [plannedWorkouts],
  );
  const plannedWorkoutMap = useMemo(() => {
    const map = new Map<string, PlannedWorkout>();
    plannedWorkouts.forEach((plannedWorkout) => map.set(plannedWorkout.plannedWorkoutId, plannedWorkout));
    return map;
  }, [plannedWorkouts]);
  const selectedCreatePlannedWorkout = useMemo(
    () => (createForm.plannedWorkoutId ? plannedWorkoutMap.get(createForm.plannedWorkoutId) ?? null : null),
    [createForm.plannedWorkoutId, plannedWorkoutMap],
  );
  const selectedCreateGroup = useMemo(
    () => (createForm.groupId ? groupMap.get(createForm.groupId) ?? null : null),
    [createForm.groupId, groupMap],
  );
  const createRecipients = useMemo(() => {
    if (createForm.mode === 'single') {
      const single = athleteMap.get(createForm.athleteId);
      return single ? [single] : [];
    }
    if (createForm.mode === 'multiple') {
      return createForm.athleteIds.map((id) => athleteMap.get(id)).filter((athlete): athlete is Athlete => Boolean(athlete));
    }
    if (createForm.mode === 'group' && selectedCreateGroup) {
      return selectedCreateGroup.memberAthleteIds
        .map((id) => athleteMap.get(id))
        .filter((athlete): athlete is Athlete => Boolean(athlete));
    }
    return [];
  }, [athleteMap, createForm.athleteId, createForm.athleteIds, createForm.mode, selectedCreateGroup]);
  const createRecipientSummary = useMemo(() => {
    if (createForm.mode === 'single') return createRecipients.length === 1 ? `${athleteDisplay(createRecipients[0])} — 1 athlete` : 'Single athlete';
    if (createForm.mode === 'multiple') return `${createRecipients.length} athletes selected`;
    if (createForm.mode === 'group') return `${selectedCreateGroup?.name || 'Selected group'} — ${createRecipients.length} athletes`;
    return 'Recipients not selected';
  }, [createForm.mode, createRecipients, selectedCreateGroup?.name]);

  useEffect(() => {
    if (!createOpen || !createForm.plannedWorkoutId || !createForm.scheduledDate || createRecipients.length === 0) {
      setCreatePreviewItems([]);
      setCreatePreviewError('');
      return;
    }

    let cancelled = false;
    setCreatePreviewError('');
    setCreatePreviewItems([]);
    void previewPlannedWorkoutAssignments(createForm.plannedWorkoutId, {
      clubId,
      coachEmail,
      scheduledDate: createForm.scheduledDate,
      athleteId: createForm.mode === 'single' ? createForm.athleteId : undefined,
      athleteIds: createForm.mode === 'multiple' ? createForm.athleteIds : undefined,
      groupId: createForm.mode === 'group' ? createForm.groupId : undefined,
    }).then((response) => {
      if (!cancelled) setCreatePreviewItems(response.items);
    }).catch((err) => {
      if (!cancelled) {
        setCreatePreviewItems([]);
        setCreatePreviewError(toApiError(err).message);
      }
    });

    return () => { cancelled = true; };
  }, [clubId, coachEmail, createForm, createOpen, createRecipients.length]);

  const createEstimateRows = useMemo<AthleteEstimateRow[]>(() => {
    if (!selectedCreatePlannedWorkout) return [];
    return createRecipients.map((athlete) => {
      const base10kPaceSeconds = athlete.base10kPaceSeconds ?? null;
      const preview = createPreviewItems.find((item) => item.athleteId === athlete.athleteId);
      if (!preview) {
        return {
          athleteId: athlete.athleteId,
          name: athleteDisplay(athlete),
          base10kPaceSeconds: null,
          totalSeconds: 0,
          totalMeters: 0,
          averagePace: '\u2014',
          hasEstimate: false,
          missingBasePace: false,
          unavailableReason: 'open_steps',
          steps: selectedCreatePlannedWorkout.steps,
        };
      }
      const totals = calculateSmartWorkoutTotals(preview.resolvedSteps, { base10kPaceSeconds });
      const hasEstimate = totals.totalSeconds > 0 || totals.totalMeters > 0;
      return {
        athleteId: athlete.athleteId,
        name: athleteDisplay(athlete),
        base10kPaceSeconds,
        totalSeconds: totals.totalSeconds,
        totalMeters: totals.totalMeters,
        averagePace: totals.canComputeReliableAveragePace ? formatPace((totals.totalSeconds / totals.totalMeters) * 1000) : '\u2014',
        hasEstimate,
        missingBasePace: false,
        unavailableReason: null,
        steps: preview.resolvedSteps,
      };
    });
  }, [createPreviewItems, createRecipients, selectedCreatePlannedWorkout]);

  const setFilter = (key: keyof FilterState, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const resetFilters = async () => {
    const next = emptyFilters();
    setFilters(next);
    await loadAssignments(next);
  };

  const openCreateDialog = () => {
    setCreateForm(emptyCreateForm());
    setCreateError('');
    setCreateOpen(true);
  };

  const setCreateField = <TKey extends keyof CreateAssignmentFormState>(
    key: TKey,
    value: CreateAssignmentFormState[TKey],
  ) => {
    setCreateForm((current) => ({ ...current, [key]: value }));
  };

  const toggleMultiAthlete = (athleteId: string, checked: boolean) => {
    setCreateForm((current) => {
      const set = new Set(current.athleteIds);
      if (checked) set.add(athleteId);
      else set.delete(athleteId);
      return { ...current, athleteIds: [...set] };
    });
  };

  const submitCreate = async () => {
    try {
      setCreateError('');
      setError('');
      setSuccess('');
      setCreating(true);

      if (!createForm.plannedWorkoutId.trim()) throw new Error('Planned workout is required.');
      if (!createForm.scheduledDate.trim()) throw new Error('Scheduled date is required.');
      if (createForm.mode === 'single' && !createForm.athleteId.trim()) throw new Error('Select an athlete.');
      if (createForm.mode === 'multiple' && createForm.athleteIds.length === 0) throw new Error('Select at least one athlete.');
      if (createForm.mode === 'group' && !createForm.groupId.trim()) throw new Error('Select a group.');

      await assignPlannedWorkout(createForm.plannedWorkoutId, {
        clubId,
        coachEmail,
        scheduledDate: createForm.scheduledDate,
        athleteId: createForm.mode === 'single' ? createForm.athleteId : undefined,
        athleteIds: createForm.mode === 'multiple' ? createForm.athleteIds : undefined,
        groupId: createForm.mode === 'group' ? createForm.groupId : undefined,
      });

      setCreateOpen(false);
      setSuccess('Workout scheduled.');
      await loadAssignments(filters);
    } catch (err) {
      setCreateError(toApiError(err).message);
    } finally {
      setCreating(false);
    }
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
        setError(response.error || response.message || 'Garmin delivery failed.');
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
            message: response.error || response.message || '',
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

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pb-4 pt-8 pt-safe">
        <h1 className="text-2xl font-bold">Scheduled Workouts</h1>
        <p className="mt-2 text-sm text-zinc-400">Schedule planned workouts and manage status changes.</p>
      </div>

      <div className="space-y-3 px-4">
        {success ? <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</Card> : null}
        {error ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card> : null}

        <Card className="w-full min-w-0 max-w-full space-y-3 overflow-hidden border-zinc-800 bg-zinc-900/60 p-3 box-border">
          <div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Status</Label>
              <select value={filters.status} onChange={(e) => setFilter('status', e.target.value)} className="h-9 w-full max-w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 box-border md:text-sm">
                {ASSIGNMENT_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Athlete</Label>
              <select value={filters.athleteId} onChange={(e) => setFilter('athleteId', e.target.value)} className="h-9 w-full max-w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 box-border md:text-sm">
                <option value="">All athletes</option>
                {sortedAthletes.map((athlete) => (
                  <option key={athlete.athleteId} value={athlete.athleteId}>
                    {athleteDisplay(athlete)}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 w-full min-w-0 max-w-full">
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

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="border-zinc-700" onClick={() => void resetFilters()}>
              Reset filters
            </Button>
            <Button type="button" size="sm" variant="outline" className="border-zinc-700" onClick={() => void reloadAll()}>
              <RefreshCw className="mr-1 h-3.5 w-3.5" />
              Refresh
            </Button>
            <Button type="button" size="sm" onClick={openCreateDialog}>
              <Plus className="mr-1 h-3.5 w-3.5" />
              Schedule workout
            </Button>
          </div>
        </Card>

        {loading ? (
          <LoadingState cardClassName="border-zinc-800 bg-zinc-900/60 p-8" />
        ) : sortedAssignments.length === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-8 text-center">
            <p className="text-sm text-zinc-400">No scheduled workouts found for current filters.</p>
          </Card>
        ) : (
          <div className="space-y-2">
            {sortedAssignments.map((assignment, assignmentIndex) => {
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

              return (
                <Card key={actionMenuId} className="border-zinc-800 bg-zinc-900/60 p-3">
                  <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-2 py-0.5 text-[11px] ${statusClass(assignment.status)}`}>
                          {formatAssignmentStatusLabel(assignment.status)}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-[11px] ${deliveryStatusClass(assignment.deliveryStatus)}`}>
                          {deliveryStatusLabel(assignment.deliveryStatus)}
                        </span>
                      </div>
                      <p className="break-words text-sm font-semibold text-zinc-100">{assignment.name}</p>
                      <p className="text-xs text-zinc-400">
                        {athlete ? `${athleteDisplay(athlete)} (${assignment.athleteEmail})` : assignment.athleteEmail || assignment.athleteId}
                      </p>
                      <p className="text-xs text-zinc-500">Scheduled date: {formatAppDate(assignment.scheduledDate)}</p>
                      {isMultiAthleteBatch && isFirstBatchAssignment ? (
                        <p className="text-xs text-zinc-500">
                          Group Garmin: {batchReadyCount} ready · {batchAlreadySentCount} already sent · {batchFailedCount} failed
                        </p>
                      ) : null}
                    </div>

                    <div className="flex w-full flex-wrap items-center justify-start gap-2 sm:w-auto sm:justify-end">
                      {canSendBatchToGarmin ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="border-zinc-700"
                          onClick={() => void handleSendBatchToGarmin(assignment)}
                          disabled={sendingBatchId === assignment.assignmentBatchId}
                        >
                          {sendingBatchId === assignment.assignmentBatchId ? 'Sending...' : 'Send all to Garmin'}
                        </Button>
                      ) : null}
                      {canSendToGarmin ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="border-zinc-700"
                          onClick={() => void handleSendToGarmin(assignment)}
                        >
                          Send to Garmin
                        </Button>
                      ) : null}
                      {hasMoreActions ? (
                        <DropdownMenu
                          open={openActionMenuId === actionMenuId}
                          onOpenChange={(open) => setOpenActionMenuId(open ? actionMenuId : null)}
                        >
                          <DropdownMenuTrigger asChild>
                            <Button
                              id={`assignment-actions-${actionMenuId}`}
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 shrink-0 text-zinc-400 hover:text-zinc-200"
                              title="More actions"
                              aria-label={`More actions for ${assignment.name}`}
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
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
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-zinc-800 bg-zinc-950 text-white sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Schedule workout</DialogTitle>
            <DialogDescription className="text-zinc-400">Schedule a planned workout for athlete(s) or a group.</DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Planned workout</Label>
              <select value={createForm.plannedWorkoutId} onChange={(e) => setCreateField('plannedWorkoutId', e.target.value)} className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm">
                <option value="">Select planned workout</option>
                {activePlannedWorkouts.map((plannedWorkout) => (
                  <option key={plannedWorkout.plannedWorkoutId} value={plannedWorkout.plannedWorkoutId}>
                    {plannedWorkout.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <DateInputField
                label="Scheduled date"
                value={createForm.scheduledDate}
                onChange={(value) => setCreateField('scheduledDate', value)}
                clearable={false}
                className="w-full min-w-0 max-w-full"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Target mode</Label>
              <select value={createForm.mode} onChange={(e) => setCreateField('mode', e.target.value as AssignmentTargetMode)} className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm">
                <option value="single">Single athlete</option>
                <option value="multiple">Multiple athletes</option>
                <option value="group">Group</option>
              </select>
            </div>

            {createForm.mode === 'single' ? (
              <div className="space-y-1.5">
                <Label>Athlete</Label>
                <select value={createForm.athleteId} onChange={(e) => setCreateField('athleteId', e.target.value)} className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm">
                  <option value="">Select athlete</option>
                  {sortedAthletes.map((athlete) => (
                    <option key={athlete.athleteId} value={athlete.athleteId}>
                      {athleteDisplay(athlete)}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {createForm.mode === 'multiple' ? (
              <div className="space-y-2">
                <Label>Athletes</Label>
                <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-900/50 p-2">
                  {sortedAthletes.map((athlete) => {
                    const checked = createForm.athleteIds.includes(athlete.athleteId);
                    return (
                      <label key={athlete.athleteId} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-zinc-800/60">
                        <input type="checkbox" checked={checked} onChange={(e) => toggleMultiAthlete(athlete.athleteId, e.target.checked)} className="h-4 w-4" />
                        <span className="text-sm text-zinc-200">{athleteDisplay(athlete)}</span>
                        <span className="text-xs text-zinc-500">{athlete.email}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {createForm.mode === 'group' ? (
              <div className="space-y-1.5">
                <Label>Group</Label>
                <select value={createForm.groupId} onChange={(e) => setCreateField('groupId', e.target.value)} className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm">
                  <option value="">Select group</option>
                  {sortedGroups.map((group) => (
                    <option key={group.groupId} value={group.groupId}>
                      {group.name} ({group.memberCount} members)
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {selectedCreatePlannedWorkout ? (
              <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-900/50 p-3">
                <p className="text-xs font-semibold text-zinc-300">Scheduled Preview</p>
                <div className="space-y-1 text-xs text-zinc-300">
                  <p>
                    <span className="text-zinc-500">Workout:</span> {selectedCreatePlannedWorkout.name}
                  </p>
                  <p>
                    <span className="text-zinc-500">Date:</span>{' '}
                    {createForm.scheduledDate ? formatAppDate(createForm.scheduledDate) : 'Not selected'}
                  </p>
                  <p>
                    <span className="text-zinc-500">Recipients:</span> {createRecipientSummary}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-zinc-300">Estimated workout by athlete</p>
                  {createEstimateRows.length === 0 ? (
                    <p className="text-xs text-zinc-500">Select recipient athletes to view estimates.</p>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      {createEstimateRows.map((row) => (
                        <AthleteEstimateBreakdown
                          key={row.athleteId}
                          steps={row.steps}
                          base10kPaceSeconds={row.base10kPaceSeconds}
                          expanded={expandedEstimateAthletes.has(row.athleteId)}
                          onToggle={() => setExpandedEstimateAthletes((current) => { const next = new Set(current); next.has(row.athleteId) ? next.delete(row.athleteId) : next.add(row.athleteId); return next; })}
                          name={row.name}
                          summary={row.hasEstimate ? formatEstimateParts(row.totalSeconds, row.totalMeters, row.averagePace) : estimateUnavailableText(row.unavailableReason)}
                          unavailable={row.steps === selectedCreatePlannedWorkout.steps ? (createPreviewError || estimateUnavailableText(row.unavailableReason)) : null}
                        />
                      ))}
                    </div>
                  )}
                </div>

              </div>
            ) : null}
          </div>

          {createError ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{createError}</Card> : null}

          <DialogFooter>
            <Button type="button" variant="outline" className="border-zinc-700" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void submitCreate()} disabled={creating}>
              {creating ? 'Scheduling...' : 'Schedule workout'}
            </Button>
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
        <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{rescheduleBatchTarget ? 'Reschedule workout for all athletes' : 'Reschedule scheduled workout'}</DialogTitle>
            <DialogDescription className="text-zinc-400">
              {rescheduleBatchTarget
                ? 'Update the scheduled date for all athletes in this batch.'
                : 'Update the scheduled date for this workout.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <DateInputField
              label="Scheduled date"
              value={rescheduleDate}
              onChange={setRescheduleDate}
              clearable={false}
              className="w-full min-w-0 max-w-full"
            />
          </div>

          {rescheduleError ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{rescheduleError}</Card> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="border-zinc-700"
              onClick={() => {
                setRescheduleOpen(false);
                setRescheduleTarget(null);
                setRescheduleBatchTarget(null);
              }}
            >
              Cancel
            </Button>
            <Button type="button" onClick={() => void submitReschedule()} disabled={rescheduling}>
              {rescheduling ? 'Saving...' : rescheduleBatchTarget ? 'Reschedule all athletes' : 'Save date'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelSingleOpen} onOpenChange={setCancelSingleOpen}>
        <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel workout for this athlete?</DialogTitle>
            <DialogDescription className="text-zinc-400">
              This will cancel the scheduled workout for this athlete.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="border-zinc-700"
              onClick={() => {
                setCancelSingleOpen(false);
                setCancelSingleTarget(null);
              }}
            >
              Keep workout
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => cancelSingleTarget ? void handleCancelSingle(cancelSingleTarget) : undefined}
              disabled={cancelSingleLoading || !cancelSingleTarget}
            >
              {cancelSingleLoading ? 'Cancelling...' : 'Cancel workout'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelBatchOpen} onOpenChange={setCancelBatchOpen}>
        <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel workout for all athletes?</DialogTitle>
            <DialogDescription className="text-zinc-400">
              This will cancel the scheduled workout for all athletes in the group.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="border-zinc-700"
              onClick={() => {
                setCancelBatchOpen(false);
                setCancelBatchTarget(null);
              }}
            >
              Keep workouts
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => cancelBatchTarget?.assignmentBatchId ? void handleCancelBatch(cancelBatchTarget.assignmentBatchId) : undefined}
              disabled={cancelBatchLoading || !cancelBatchTarget?.assignmentBatchId}
            >
              {cancelBatchLoading ? 'Cancelling...' : 'Cancel for all athletes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
