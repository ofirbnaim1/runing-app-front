import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { CalendarCheck2, CalendarPlus, ClipboardList, MoreHorizontal, Plus, RefreshCw } from 'lucide-react';
import { DateInputField } from '../components/DateRangeFields';
import {
  GlassEmptyState,
  GlassLoadingState,
  KeyValueRow,
  PageHeader,
  SegmentedControl,
  ToneBadge,
  type SegmentOption,
} from '../components/glass';
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import {
  PlanningNotice,
  StepsStructureBar,
  WorkoutSummaryPanel,
  formatWorkoutMeta,
} from '../components/planning/WorkoutStructureBar';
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
import { BasicWorkoutStepEditor } from '../components/planning/BasicWorkoutStepEditor';
import {
  calculateSmartWorkoutTotals,
  cloneStepsWithNewKeys,
  formatDistance,
  formatDuration,
  formatPace,
  generateStepKey,
} from '../components/planning/workout-step-utils';
import { AthleteEstimateBreakdown } from '../components/planning/AthleteEstimateBreakdown';
import { RunAveragePace } from '../components/planning/RunAveragePace';
import { buildWorkoutPreviewItems } from '../components/planning/workout-preview';
import { createClientId } from '../utils/clientId';
import {
  assignPlannedWorkout,
  createPlannedWorkout,
  createWorkoutTemplate,
  deletePlannedWorkout,
  duplicatePlannedWorkout,
  getPlannedWorkouts,
  getPlanningAthletes,
  getPlanningGroups,
  getWorkoutTemplates,
  previewPlannedWorkoutAssignments,
  sendAssignmentToGarmin,
  updatePlannedWorkout,
} from '../api/coach';
import type {
  AssignedWorkout,
  Athlete,
  AthleteGroup,
  CreateWorkoutAssignmentRequest,
  PlannedWorkout,
  PlannedWorkoutCreateRequest,
  PlannedWorkoutUpdateRequest,
  WorkoutStep,
  WorkoutAssignmentPreviewItem,
  WorkoutTemplate,
} from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { toApiError } from '../api/client';
import { formatAppDate, formatAppDateTime } from '../utils/formatters';
import { describeCoachDeliveryFailure } from '../utils/garminDelivery';
import { createAsyncActionGate } from '../utils/asyncActionGate';
import { hasPersistedWorkoutId, workoutActionRowKey } from '../components/planning/workout-library-actions';
import { findPreselectedAthlete, readAssignAthleteId } from '../components/planning/assign-athlete-link';

type PlannedWorkoutCreateMode = 'library' | 'quick' | 'save_to_library';

type PlannedWorkoutFormState = {
  mode: PlannedWorkoutCreateMode;
  sourceTemplateId: string;
  name: string;
  notes: string;
  status: 'draft' | 'active';
  steps: WorkoutStep[];
};

type LibraryCreationBehavior = 'use_as_is' | 'customize_copy';
type ScheduleMode = 'single' | 'multiple' | 'group';

type ScheduleFormState = {
  plannedWorkoutId: string;
  scheduledDate: string;
  mode: ScheduleMode;
  athleteId: string;
  athleteIds: string[];
  groupId: string;
};

type AthleteEstimateRow = {
  athleteId: string;
  name: string;
  base10kPaceSeconds: number | null;
  totalSeconds: number;
  totalMeters: number;
  averagePace: string;
  hasEstimate: boolean;
  unavailableReason: 'missing_base_pace' | 'open_steps' | null;
  steps: WorkoutStep[];
};

type ScheduleTemplateLocationState = {
  scheduleTemplateId?: string;
  createRequestId?: string;
} | null;

type PostScheduleState = {
  assignments: AssignedWorkout[];
  mode: ScheduleMode;
  recipientSummary: string;
};

const SELECT_CLASS = 'g-input h-11 text-base md:text-[13.5px]';

const SCHEDULE_MODE_OPTIONS: ReadonlyArray<SegmentOption<ScheduleMode>> = [
  { value: 'single', label: 'Athlete' },
  { value: 'multiple', label: 'Athletes' },
  { value: 'group', label: 'Group' },
];

function emptyScheduleForm(plannedWorkoutId = '', athleteId = ''): ScheduleFormState {
  return {
    plannedWorkoutId,
    scheduledDate: '',
    mode: 'single',
    athleteId,
    athleteIds: [],
    groupId: '',
  };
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

function createDefaultStep(): WorkoutStep {
  return {
    stepKey: generateStepKey('run'),
    stepType: 'run',
    advancementType: 'automatic',
    durationKind: 'time',
    durationValue: 60,
    durationUnit: 'seconds',
    plannedNotes: '',
    repeatCount: null,
    children: [],
  };
}

function emptyForm(): PlannedWorkoutFormState {
  return {
    mode: 'library',
    sourceTemplateId: '',
    name: '',
    notes: '',
    status: 'active',
    steps: [createDefaultStep()],
  };
}

function athleteDisplay(athlete: Athlete) {
  return athlete.displayName || `${athlete.firstName} ${athlete.lastName}`.trim() || athlete.email;
}

function toForm(plannedWorkout: PlannedWorkout): PlannedWorkoutFormState {
  return {
    mode: plannedWorkout.sourceTemplateId ? 'library' : 'quick',
    sourceTemplateId: plannedWorkout.sourceTemplateId ?? '',
    name: plannedWorkout.name,
    notes: plannedWorkout.notes,
    status: plannedWorkout.status === 'active' ? 'active' : 'draft',
    steps: plannedWorkout.steps,
  };
}

export function PlanningPlannedWorkouts() {
  const location = useLocation();
  const navigate = useNavigate();
  const { clubId, coachEmail } = getPlanningSession();
  const [plannedWorkouts, setPlannedWorkouts] = useState<PlannedWorkout[]>([]);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState<PlannedWorkout | null>(null);
  const [form, setForm] = useState<PlannedWorkoutFormState>(emptyForm);
  const [libraryBehavior, setLibraryBehavior] = useState<LibraryCreationBehavior>('use_as_is');
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleForm, setScheduleForm] = useState<ScheduleFormState>(emptyScheduleForm());
  const [scheduleError, setScheduleError] = useState('');
  const [scheduling, setScheduling] = useState(false);
  const [expandedEstimateAthletes, setExpandedEstimateAthletes] = useState<Set<string>>(new Set());
  const [schedulePreviewItems, setSchedulePreviewItems] = useState<WorkoutAssignmentPreviewItem[]>([]);
  const [schedulePreviewError, setSchedulePreviewError] = useState('');
  const [postCreate, setPostCreate] = useState<{ plannedWorkoutId: string; name: string } | null>(null);
  const [postSchedule, setPostSchedule] = useState<PostScheduleState | null>(null);
  const [sendingPostSchedule, setSendingPostSchedule] = useState(false);
  const [autoSchedulingTemplateId, setAutoSchedulingTemplateId] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PlannedWorkout | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [openActionMenuKey, setOpenActionMenuKey] = useState<string | null>(null);
  const saveGateRef = useRef(createAsyncActionGate());
  const autoScheduleGateRef = useRef(createAsyncActionGate());
  const handledAutoScheduleRequestIdsRef = useRef(new Set<string>());
  const createRequestIdRef = useRef(createClientId());
  // ?athleteId=… (from an athlete's page): the schedule dialog opens with that athlete chosen.
  const requestedAthleteId = readAssignAthleteId(location.search);
  const preselectedAthlete = useMemo(
    () => findPreselectedAthlete(athletes, requestedAthleteId),
    [athletes, requestedAthleteId],
  );

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [plannedResponse, templateResponse, athleteResponse, groupResponse] = await Promise.all([
        getPlannedWorkouts(clubId),
        getWorkoutTemplates(clubId),
        getPlanningAthletes(clubId),
        getPlanningGroups(clubId),
      ]);
      setPlannedWorkouts(plannedResponse.items);
      setTemplates(templateResponse.items);
      setAthletes(athleteResponse.items);
      setGroups(groupResponse.items);
    } catch (err) {
      setPlannedWorkouts([]);
      setError(toApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const state = location.state as ScheduleTemplateLocationState;
    const templateId = state?.scheduleTemplateId?.trim();
    const clientRequestId = state?.createRequestId?.trim() || `schedule-template:${templateId}`;
    if (!templateId
      || autoSchedulingTemplateId === templateId
      || handledAutoScheduleRequestIdsRef.current.has(clientRequestId)
      || templates.length === 0) return;

    const template = templates.find((item) => item.templateId === templateId);
    if (!template) {
      setError('The newly created library workout was not found.');
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
      return;
    }

    handledAutoScheduleRequestIdsRef.current.add(clientRequestId);
    const prepareSchedule = async () => autoScheduleGateRef.current.run(async () => {
      try {
        setAutoSchedulingTemplateId(templateId);
        setError('');
        setSuccess('Preparing workout for scheduling...');
        const created = await createPlannedWorkout({
          clientRequestId,
          clubId,
          coachEmail,
          sourceTemplateId: template.templateId,
          name: template.name,
          notes: template.notes,
          status: 'active',
          steps: [],
        });
        await loadData();
        setPlannedWorkouts((current) =>
          current.some((item) => item.plannedWorkoutId === created.plannedWorkoutId)
            ? current
            : [created, ...current],
        );
        setPostCreate(null);
        setSuccess('Workout ready to schedule.');
        openScheduleDialog(created.plannedWorkoutId);
      } catch (err) {
        setError(toApiError(err).message);
      } finally {
        setAutoSchedulingTemplateId(null);
        navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
      }
    });

    void prepareSchedule();
  }, [autoSchedulingTemplateId, clubId, coachEmail, loadData, location.pathname, location.search, location.state, navigate, templates]);

  const sortedPlannedWorkouts = useMemo(
    () => [...plannedWorkouts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [plannedWorkouts],
  );

  const activeTemplates = useMemo(() => templates.filter((template) => template.status !== 'archived'), [templates]);
  const sortedAthletes = useMemo(
    () => [...athletes].sort((a, b) => athleteDisplay(a).localeCompare(athleteDisplay(b))),
    [athletes],
  );
  const sortedGroups = useMemo(() => [...groups].sort((a, b) => a.name.localeCompare(b.name)), [groups]);
  const previewItems = useMemo(() => buildWorkoutPreviewItems(form.steps), [form.steps]);
  const scheduleTargetWorkout = useMemo(
    () => plannedWorkouts.find((item) => item.plannedWorkoutId === scheduleForm.plannedWorkoutId) ?? null,
    [plannedWorkouts, scheduleForm.plannedWorkoutId],
  );
  const selectedGroup = useMemo(
    () => groups.find((group) => group.groupId === scheduleForm.groupId) ?? null,
    [groups, scheduleForm.groupId],
  );
  const scheduleRecipients = useMemo(() => {
    if (scheduleForm.mode === 'single') {
      const single = athletes.find((athlete) => athlete.athleteId === scheduleForm.athleteId);
      return single ? [single] : [];
    }
    if (scheduleForm.mode === 'multiple') {
      const ids = new Set(scheduleForm.athleteIds);
      return athletes.filter((athlete) => ids.has(athlete.athleteId));
    }
    if (scheduleForm.mode === 'group' && selectedGroup) {
      const memberIds = new Set(selectedGroup.memberAthleteIds || []);
      return athletes.filter((athlete) => memberIds.has(athlete.athleteId));
    }
    return [];
  }, [athletes, scheduleForm.athleteId, scheduleForm.athleteIds, scheduleForm.mode, selectedGroup]);

  useEffect(() => {
    if (!scheduleOpen || !scheduleForm.plannedWorkoutId || !scheduleForm.scheduledDate || scheduleRecipients.length === 0) {
      setSchedulePreviewItems([]);
      setSchedulePreviewError('');
      return;
    }

    let cancelled = false;
    setSchedulePreviewError('');
    setSchedulePreviewItems([]);
    void previewPlannedWorkoutAssignments(scheduleForm.plannedWorkoutId, {
      clubId,
      coachEmail,
      scheduledDate: scheduleForm.scheduledDate,
      athleteId: scheduleForm.mode === 'single' ? scheduleForm.athleteId : undefined,
      athleteIds: scheduleForm.mode === 'multiple' ? scheduleForm.athleteIds : undefined,
      groupId: scheduleForm.mode === 'group' ? scheduleForm.groupId : undefined,
    }).then((response) => {
      if (!cancelled) setSchedulePreviewItems(response.items);
    }).catch((err) => {
      if (!cancelled) {
        setSchedulePreviewItems([]);
        setSchedulePreviewError(toApiError(err).message);
      }
    });

    return () => { cancelled = true; };
  }, [clubId, coachEmail, scheduleForm, scheduleOpen, scheduleRecipients.length]);

  const scheduleEstimateRows = useMemo<AthleteEstimateRow[]>(() => {
    if (!scheduleTargetWorkout) return [];
    return scheduleRecipients.map((athlete) => {
      const base10kPaceSeconds = athlete.base10kPaceSeconds ?? null;
      const preview = schedulePreviewItems.find((item) => item.athleteId === athlete.athleteId);
      if (!preview) {
        return {
          athleteId: athlete.athleteId,
          name: athleteDisplay(athlete),
          base10kPaceSeconds: null,
          totalSeconds: 0,
          totalMeters: 0,
          averagePace: '\u2014',
          hasEstimate: false,
          unavailableReason: 'open_steps',
          steps: scheduleTargetWorkout.steps,
        };
      }

      const totals = calculateSmartWorkoutTotals(preview.resolvedSteps, { base10kPaceSeconds });
      const averagePace = totals.canComputeReliableAveragePace
        ? formatPace((totals.totalSeconds / totals.totalMeters) * 1000)
        : '\u2014';
      const hasEstimate = totals.totalSeconds > 0 || totals.totalMeters > 0;
      return {
        athleteId: athlete.athleteId,
        name: athleteDisplay(athlete),
        base10kPaceSeconds,
        totalSeconds: totals.totalSeconds,
        totalMeters: totals.totalMeters,
        averagePace,
        hasEstimate,
        unavailableReason: null,
        steps: preview.resolvedSteps,
      };
    });
  }, [schedulePreviewItems, scheduleRecipients, scheduleTargetWorkout]);
  const scheduleRecipientSummary = useMemo(() => {
    if (scheduleForm.mode === 'single') {
      return scheduleRecipients.length === 1 ? `${athleteDisplay(scheduleRecipients[0])} — 1 athlete` : 'Single athlete';
    }
    if (scheduleForm.mode === 'multiple') {
      return `${scheduleRecipients.length} athletes selected`;
    }
    if (scheduleForm.mode === 'group') {
      const groupName = selectedGroup?.name || 'Selected group';
      return `${groupName} — ${scheduleRecipients.length} athletes`;
    }
    return 'Recipients not selected';
  }, [scheduleForm.mode, scheduleRecipients, selectedGroup?.name]);

  const openCreate = () => {
    setEditing(null);
    createRequestIdRef.current = createClientId();
    setForm(emptyForm());
    setLibraryBehavior('use_as_is');
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (plannedWorkout: PlannedWorkout) => {
    setEditing(plannedWorkout);
    setForm(toForm(plannedWorkout));
    setFormError('');
    setFormOpen(true);
  };

  const openScheduleDialog = (plannedWorkoutId: string) => {
    setScheduleError('');
    setScheduleForm(emptyScheduleForm(plannedWorkoutId, preselectedAthlete?.athleteId));
    setScheduleOpen(true);
  };

  const toggleScheduleAthlete = (athleteId: string, checked: boolean) => {
    setScheduleForm((current) => {
      const next = new Set(current.athleteIds);
      if (checked) next.add(athleteId);
      else next.delete(athleteId);
      return { ...current, athleteIds: [...next] };
    });
  };

  const submitSchedule = async () => {
    try {
      setScheduleError('');
      setScheduling(true);
      setError('');
      setSuccess('');

      if (!scheduleForm.plannedWorkoutId.trim()) throw new Error('Planned workout is required.');
      if (!scheduleForm.scheduledDate.trim()) throw new Error('Scheduled date is required.');
      if (scheduleForm.mode === 'single' && !scheduleForm.athleteId.trim()) throw new Error('Select an athlete.');
      if (scheduleForm.mode === 'multiple' && scheduleForm.athleteIds.length === 0) throw new Error('Select at least one athlete.');
      if (scheduleForm.mode === 'group' && !scheduleForm.groupId.trim()) throw new Error('Select a group.');

      const payload: CreateWorkoutAssignmentRequest = {
        clubId,
        coachEmail,
        scheduledDate: scheduleForm.scheduledDate,
        athleteId: scheduleForm.mode === 'single' ? scheduleForm.athleteId : undefined,
        athleteIds: scheduleForm.mode === 'multiple' ? scheduleForm.athleteIds : undefined,
        groupId: scheduleForm.mode === 'group' ? scheduleForm.groupId : undefined,
      };
      const response = await assignPlannedWorkout(scheduleForm.plannedWorkoutId, payload);

      setScheduleOpen(false);
      setPostCreate(null);
      setPostSchedule({
        assignments: response.items,
        mode: scheduleForm.mode,
        recipientSummary: scheduleRecipientSummary,
      });
      setSuccess('Workout scheduled.');
    } catch (err) {
      setScheduleError(toApiError(err).message);
    } finally {
      setScheduling(false);
    }
  };

  const savePlannedWorkout = async () => saveGateRef.current.run(async () => {
    try {
      setSaving(true);
      setFormError('');
      setError('');
      setSuccess('');
      setPostCreate(null);

      const name = form.name.trim();
      if (!name) throw new Error('Planned workout name is required.');
      let createdPlannedWorkout: PlannedWorkout | null = null;

      if (!editing && form.mode === 'library') {
        if (!form.sourceTemplateId.trim()) throw new Error('Select a workout from Workout Library.');
        const basePayload: PlannedWorkoutCreateRequest = {
          clientRequestId: createRequestIdRef.current,
          clubId,
          coachEmail,
          sourceTemplateId: form.sourceTemplateId.trim(),
          name,
          notes: form.notes.trim(),
          status: form.status,
          steps: [],
        };

        if (libraryBehavior === 'use_as_is') {
          createdPlannedWorkout = await createPlannedWorkout(basePayload);
          setSuccess('Planned workout created successfully.');
        } else {
          if (!form.steps || form.steps.length === 0) {
            throw new Error('At least one step is required when customizing the copy.');
          }

          createdPlannedWorkout = await createPlannedWorkout(basePayload);
          await updatePlannedWorkout(createdPlannedWorkout.plannedWorkoutId, {
            clubId,
            coachEmail,
            name,
            notes: form.notes.trim(),
            status: form.status,
            steps: form.steps,
          });
          setSuccess('Planned workout created successfully.');
        }
      } else if (!editing && form.mode === 'quick') {
        if (!form.steps || form.steps.length === 0) throw new Error('At least one step is required for quick one-time workout.');
        const payload: PlannedWorkoutCreateRequest = {
          clientRequestId: createRequestIdRef.current,
          clubId,
          coachEmail,
          sourceTemplateId: null,
          name,
          notes: form.notes.trim(),
          status: form.status,
          steps: form.steps,
        };
        createdPlannedWorkout = await createPlannedWorkout(payload);
        setSuccess('Planned workout created successfully.');
      } else if (!editing && form.mode === 'save_to_library') {
        if (!form.steps || form.steps.length === 0) throw new Error('At least one step is required to save to Workout Library.');
        const createdTemplate = await createWorkoutTemplate({
          clientRequestId: `${createRequestIdRef.current}:template`,
          clubId,
          coachEmail,
          name,
          notes: form.notes.trim(),
          steps: form.steps,
        });
        createdPlannedWorkout = await createPlannedWorkout({
          clientRequestId: createRequestIdRef.current,
          clubId,
          coachEmail,
          sourceTemplateId: createdTemplate.templateId,
          name,
          notes: form.notes.trim(),
          status: form.status,
          steps: [],
        });
        setSuccess('Planned workout created successfully.');
      } else if (editing) {
        if (!form.steps || form.steps.length === 0) throw new Error('At least one step is required.');
        const payload: PlannedWorkoutUpdateRequest = {
          clubId,
          coachEmail,
          name,
          notes: form.notes.trim(),
          status: form.status,
          steps: form.steps,
        };
        await updatePlannedWorkout(editing.plannedWorkoutId, payload);
        setSuccess('Planned workout updated.');
      }

      setFormOpen(false);
      setEditing(null);
      await loadData();
      if (createdPlannedWorkout) {
        setPostCreate({ plannedWorkoutId: createdPlannedWorkout.plannedWorkoutId, name: createdPlannedWorkout.name });
      }
    } catch (err) {
      setFormError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  });

  const openPreview = () => {
    setFormError('');
    const name = form.name.trim();
    if (!name) {
      setFormError('Planned workout name is required.');
      return;
    }
    if (!editing && form.mode === 'library' && !form.sourceTemplateId.trim()) {
      setFormError('Select a workout from Workout Library.');
      return;
    }
    if ((editing || form.mode !== 'library' || libraryBehavior === 'customize_copy') && (!form.steps || form.steps.length === 0)) {
      setFormError('At least one step is required.');
      return;
    }
    setPreviewOpen(true);
  };

  const handleDuplicate = async (plannedWorkoutId: string) => {
    try {
      setError('');
      setSuccess('');
      await duplicatePlannedWorkout(plannedWorkoutId, { clubId, coachEmail });
      setSuccess('Planned workout duplicated.');
      await loadData();
    } catch (err) {
      setError(toApiError(err).message);
    }
  };

  const sendPostScheduleToGarmin = async () => {
    if (!postSchedule || postSchedule.assignments.length === 0) return;
    try {
      setSendingPostSchedule(true);
      setError('');
      setSuccess('');
      const sendable = postSchedule.assignments.filter(
        (assignment) => assignment.status === 'assigned' && (assignment.deliveryStatus === 'not_sent' || assignment.deliveryStatus === 'failed'),
      );
      if (sendable.length === 0) {
        setPostSchedule(null);
        setSuccess('No scheduled workouts need Garmin delivery.');
        return;
      }

      const results = await Promise.all(sendable.map(async (assignment) => {
        try {
          const response = await sendAssignmentToGarmin(assignment.assignedWorkoutId);
          return {
            assignment,
            ok: response.deliveryStatus !== 'failed',
            message: describeCoachDeliveryFailure(response.lastDeliveryErrorCode).label,
          };
        } catch (err) {
          return {
            assignment,
            ok: false,
            message: toApiError(err).message,
          };
        }
      }));

      const sentCount = results.filter((result) => result.ok).length;
      const failed = results.filter((result) => !result.ok);
      setPostSchedule(null);
      if (failed.length > 0) {
        const firstFailure = failed[0];
        setError(`${sentCount} sent, ${failed.length} failed. ${firstFailure.assignment.athleteEmail}: ${firstFailure.message}`);
      }
      if (sentCount > 0) {
        setSuccess(`Sent ${sentCount} workout${sentCount === 1 ? '' : 's'} to Garmin.`);
      }
      await loadData();
    } finally {
      setSendingPostSchedule(false);
    }
  };

  const openDeleteDialog = (plannedWorkout: PlannedWorkout) => {
    setDeleteTarget(plannedWorkout);
    setDeleteOpen(true);
  };

  const handleDelete = async (plannedWorkout: PlannedWorkout) => {
    try {
      setDeleting(true);
      setError('');
      setSuccess('');
      await deletePlannedWorkout(clubId, coachEmail, plannedWorkout.plannedWorkoutId);
      setDeleteOpen(false);
      setDeleteTarget(null);
      setSuccess('Planned workout deleted.');
      await loadData();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setDeleting(false);
    }
  };

  const headerActions = (
    <>
      <button type="button" className="g-btn" onClick={() => void loadData()}>
        <RefreshCw aria-hidden="true" />
        Refresh
      </button>
      <button type="button" className="g-btn g-btn-accent" onClick={openCreate}>
        <Plus aria-hidden="true" />
        New planned workout
      </button>
    </>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pb-8 pt-4 text-g-text lg:p-0">
      <ShellTopbarActions>{headerActions}</ShellTopbarActions>
      <PageHeader
        title="Planned Workouts"
        subtitle={`Editable copies prepared for scheduling · ${sortedPlannedWorkouts.length} planned`}
        actions={<div className="flex flex-wrap gap-2.5 lg:hidden">{headerActions}</div>}
      />

      {preselectedAthlete ? (
        <PlanningNotice tone="info">Choose a workout to schedule for {athleteDisplay(preselectedAthlete)}.</PlanningNotice>
      ) : null}
      {success ? <PlanningNotice tone="success">{success}</PlanningNotice> : null}
      {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}

      {loading ? (
        <GlassLoadingState label="Loading planned workouts..." />
      ) : sortedPlannedWorkouts.length === 0 ? (
        <GlassEmptyState
          icon={<ClipboardList />}
          title="No planned workouts yet."
          description="Create one from the Workout Library or build a quick one-time workout."
          action={<button type="button" className="g-btn g-btn-accent" onClick={openCreate}>New planned workout</button>}
        />
      ) : (
        <ul className="m-0 grid min-w-0 list-none grid-cols-1 gap-3 p-0 md:grid-cols-2 lg:gap-4 xl:grid-cols-3">
          {sortedPlannedWorkouts.map((plannedWorkout, index) => {
            const rowKey = workoutActionRowKey('planned', plannedWorkout.plannedWorkoutId, plannedWorkout.createdAt, index);
            const hasPlannedWorkoutId = hasPersistedWorkoutId(plannedWorkout.plannedWorkoutId);
            return (
              <li key={rowKey} className="g-card g-glass flex min-w-0 flex-col gap-3 p-[18px] lg:p-5">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <ToneBadge tone={plannedWorkout.status === 'active' ? 'planned' : 'neutral'}>
                        {plannedWorkout.status === 'active' ? 'Active' : plannedWorkout.status === 'draft' ? 'Draft' : plannedWorkout.status || 'Draft'}
                      </ToneBadge>
                      {plannedWorkout.sourceTemplateId ? <ToneBadge tone="neutral" plain>From library</ToneBadge> : null}
                    </div>
                    <h2 className="g-h3 m-0 break-words">{plannedWorkout.name}</h2>
                  </div>
                  <DropdownMenu
                    open={openActionMenuKey === rowKey}
                    onOpenChange={(open) => setOpenActionMenuKey(open ? rowKey : null)}
                  >
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className="g-icon-btn shrink-0"
                        title="More actions"
                        aria-label={`More actions for ${plannedWorkout.name}`}
                        aria-haspopup="menu"
                        aria-expanded={openActionMenuKey === rowKey}
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={(event) => event.stopPropagation()}
                      >
                        <MoreHorizontal aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" sideOffset={8} className="z-[60] w-48">
                      <DropdownMenuItem
                        disabled={!hasPlannedWorkoutId}
                        onSelect={() => { setOpenActionMenuKey(null); if (hasPlannedWorkoutId) openScheduleDialog(plannedWorkout.plannedWorkoutId); }}
                      >
                        Schedule workout
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => { setOpenActionMenuKey(null); openEdit(plannedWorkout); }}>
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!hasPlannedWorkoutId}
                        onSelect={() => { setOpenActionMenuKey(null); if (hasPlannedWorkoutId) void handleDuplicate(plannedWorkout.plannedWorkoutId); }}
                      >
                        Duplicate
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!hasPlannedWorkoutId}
                        onSelect={() => { setOpenActionMenuKey(null); if (hasPlannedWorkoutId) openDeleteDialog(plannedWorkout); }}
                        variant="destructive"
                      >
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <StepsStructureBar steps={plannedWorkout.steps} height={18} />
                <p className="g-small g-sub m-0 g-num">{formatWorkoutMeta(plannedWorkout.steps)}</p>
                <p className="g-small g-muted m-0 line-clamp-2 break-words">{plannedWorkout.notes || 'No notes'}</p>
                <div className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="g-small g-muted">Updated {formatAppDateTime(plannedWorkout.updatedAt)}</span>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="g-btn" onClick={() => openEdit(plannedWorkout)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="g-btn g-btn-accent"
                      disabled={!hasPlannedWorkoutId}
                      onClick={() => { if (hasPlannedWorkoutId) openScheduleDialog(plannedWorkout.plannedWorkoutId); }}
                    >
                      <CalendarPlus aria-hidden="true" />
                      Schedule
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-g-hair text-g-text sm:max-w-2xl lg:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit planned workout' : 'Create planned workout'}</DialogTitle>
            <DialogDescription className="text-g-muted">
              Planned workouts are editable copies prepared for scheduling.
            </DialogDescription>
          </DialogHeader>

          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="flex min-w-0 flex-col gap-4">
              {!editing ? (
                <label className="g-field">
                  <span className="g-field-label">Create mode</span>
                  <select
                    value={form.mode}
                    onChange={(e) => {
                      const nextMode = e.target.value as PlannedWorkoutCreateMode;
                      setForm((current) => ({
                        ...current,
                        mode: nextMode,
                      }));
                      if (nextMode !== 'library') {
                        setLibraryBehavior('use_as_is');
                      }
                    }}
                    className={SELECT_CLASS}
                  >
                    <option value="library">Use existing workout from library</option>
                    <option value="quick">Create quick one-time workout</option>
                    <option value="save_to_library">Create and save to Workout Library</option>
                  </select>
                </label>
              ) : null}

              {!editing && form.mode === 'library' ? (
                <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="g-field">
                    <span className="g-field-label">Workout library</span>
                    <select
                      value={form.sourceTemplateId}
                      onChange={(e) => {
                        const selectedTemplateId = e.target.value;
                        const selectedTemplate = activeTemplates.find((template) => template.templateId === selectedTemplateId);
                        setForm((current) => ({
                          ...current,
                          sourceTemplateId: selectedTemplateId,
                          name: selectedTemplate ? selectedTemplate.name : current.name,
                          notes: selectedTemplate ? selectedTemplate.notes : current.notes,
                          steps: selectedTemplate ? cloneStepsWithNewKeys(selectedTemplate.steps) : current.steps,
                        }));
                      }}
                      className={SELECT_CLASS}
                    >
                      <option value="">Select workout</option>
                      {activeTemplates.map((template) => (
                        <option key={template.templateId} value={template.templateId}>
                          {template.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="g-field">
                    <span className="g-field-label">Library copy behavior</span>
                    <select
                      value={libraryBehavior}
                      onChange={(e) => setLibraryBehavior(e.target.value as LibraryCreationBehavior)}
                      className={SELECT_CLASS}
                    >
                      <option value="use_as_is">Use as-is</option>
                      <option value="customize_copy">Customize copy</option>
                    </select>
                  </label>
                  <p className="g-small g-muted m-0 sm:col-span-2">
                    This creates a copy. Editing the planned workout will not change the library workout.
                  </p>
                </div>
              ) : null}

              <label className="g-field">
                <span className="g-field-label">Name</span>
                <input
                  value={form.name}
                  onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))}
                  className={SELECT_CLASS}
                />
              </label>

              {editing || form.mode !== 'library' || libraryBehavior === 'customize_copy' ? (
                <BasicWorkoutStepEditor steps={form.steps} onChange={(steps) => setForm((current) => ({ ...current, steps }))} />
              ) : (
                <div className="g-hint text-sm">
                  Workout library mode creates a snapshot copy from the selected workout. Steps are copied by the backend.
                </div>
              )}
            </div>

            <WorkoutSummaryPanel steps={form.steps} className="lg:self-start">
              <label className="g-field">
                <span className="g-field-label">Notes</span>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm((current) => ({ ...current, notes: e.target.value }))}
                  className="g-input text-base md:text-[13.5px]"
                  rows={4}
                />
              </label>
            </WorkoutSummaryPanel>
          </div>

          {formError ? <PlanningNotice tone="error">{formError}</PlanningNotice> : null}

          <DialogFooter className="gap-2">
            <button type="button" className="g-btn" onClick={() => setFormOpen(false)}>
              Cancel
            </button>
            {editing ? (
              <button type="button" className="g-btn g-btn-accent" onClick={() => void savePlannedWorkout()} disabled={saving}>
                {saving ? 'Saving...' : 'Save planned workout'}
              </button>
            ) : (
              <button type="button" className="g-btn g-btn-accent" onClick={openPreview} disabled={saving}>
                Preview workout
              </button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-g-hair text-g-text sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Planned Workout Preview</DialogTitle>
            <DialogDescription className="text-g-muted">Confirm before creating this planned workout.</DialogDescription>
          </DialogHeader>

          <div className="g-tile flex min-w-0 flex-col gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="g-h3 m-0 break-words">{form.name.trim() || 'Untitled workout'}</p>
              <p className="g-small g-muted m-0 break-words">{form.notes.trim() || 'No notes'}</p>
              <p className="g-small g-muted m-0">
                Create mode:{' '}
                {form.mode === 'library'
                  ? 'Use existing workout from library'
                  : form.mode === 'quick'
                    ? 'Quick one-time workout'
                    : 'Create and save to Workout Library'}
              </p>
              {form.mode === 'library' ? (
                <p className="g-small g-muted m-0">
                  Behavior: {libraryBehavior === 'use_as_is' ? 'Use as-is' : 'Customize copy'}
                </p>
              ) : null}
            </div>
            <RunAveragePace steps={form.mode === 'library' && libraryBehavior === 'use_as_is'
              ? activeTemplates.find((template) => template.templateId === form.sourceTemplateId)?.steps ?? []
              : form.steps} />
            {form.mode === 'library' && libraryBehavior === 'use_as_is' ? (
              <div className="g-small border-t border-g-hair pt-2 text-g-text-2">
                Library workout source:{' '}
                {activeTemplates.find((t) => t.templateId === form.sourceTemplateId)?.name || 'Not selected'}
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 border-t border-g-hair pt-2">
                {previewItems.map((item, index) => (
                  <div key={`${item.label}-${index}`} className={`min-w-0 ${item.nested ? 'pl-4' : ''}`}>
                    <p className="m-0 break-words text-sm font-medium leading-5 text-g-text">{item.label}</p>
                    {item.details ? <p className="m-0 break-words pl-3 text-sm leading-5 text-g-muted">{item.details}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <button type="button" className="g-btn" onClick={() => setPreviewOpen(false)}>
              Back to editing
            </button>
            <button
              type="button"
              className="g-btn g-btn-accent"
              onClick={async () => {
                setPreviewOpen(false);
                await savePlannedWorkout();
              }}
              disabled={saving}
            >
              {saving ? 'Creating...' : 'Confirm and create'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(postCreate)} onOpenChange={(open) => (!open ? setPostCreate(null) : null)}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Planned workout created successfully.</DialogTitle>
            <DialogDescription className="text-g-muted">
              {postCreate?.name ?? ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button
              type="button"
              className="g-btn"
              onClick={() => setPostCreate(null)}
            >
              Back to planned workouts
            </button>
            <button
              type="button"
              className="g-btn g-btn-accent"
              onClick={() => {
                if (postCreate) {
                  const plannedWorkoutId = postCreate.plannedWorkoutId;
                  setPostCreate(null);
                  openScheduleDialog(plannedWorkoutId);
                }
              }}
            >
              Schedule now
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={scheduleOpen} onOpenChange={setScheduleOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-g-hair text-g-text sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Schedule workout</DialogTitle>
            <DialogDescription className="text-g-muted">Schedule this planned workout for athlete(s) or a group.</DialogDescription>
          </DialogHeader>

          <div className="flex min-w-0 flex-col gap-4">
            <DateInputField
              label="Scheduled date"
              value={scheduleForm.scheduledDate}
              onChange={(value) => setScheduleForm((current) => ({ ...current, scheduledDate: value }))}
              clearable={false}
              className="w-full min-w-0 max-w-full"
            />

            <div className="flex min-w-0 flex-col gap-2">
              <span className="g-field-label">Assign to</span>
              <SegmentedControl
                ariaLabel="Assign to"
                value={scheduleForm.mode}
                onChange={(mode) =>
                  setScheduleForm((current) => ({
                    ...current,
                    mode,
                    athleteId: '',
                    athleteIds: [],
                    groupId: '',
                  }))
                }
                options={SCHEDULE_MODE_OPTIONS}
              />
            </div>

            {scheduleForm.mode === 'single' ? (
              <label className="g-field">
                <span className="g-field-label">Athlete</span>
                <select
                  value={scheduleForm.athleteId}
                  onChange={(e) => setScheduleForm((current) => ({ ...current, athleteId: e.target.value }))}
                  className={SELECT_CLASS}
                >
                  <option value="">Select athlete</option>
                  {sortedAthletes.map((athlete) => (
                    <option key={athlete.athleteId} value={athlete.athleteId}>
                      {athleteDisplay(athlete)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {scheduleForm.mode === 'multiple' ? (
              <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
                <legend className="g-field-label mb-2">Athletes</legend>
                <div className="flex max-h-56 min-w-0 flex-col gap-1 overflow-y-auto rounded-g-md border border-g-hair bg-black/20 p-1.5">
                  {sortedAthletes.map((athlete) => {
                    const checked = scheduleForm.athleteIds.includes(athlete.athleteId);
                    return (
                      <label key={athlete.athleteId} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-g-sm px-2.5 py-1.5 hover:bg-white/5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => toggleScheduleAthlete(athlete.athleteId, e.target.checked)}
                          className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
                        />
                        <span className="min-w-0 truncate text-sm text-g-text">{athleteDisplay(athlete)}</span>
                        <span className="g-small g-muted min-w-0 truncate">{athlete.email}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ) : null}

            {scheduleForm.mode === 'group' ? (
              <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
                <legend className="g-field-label mb-2">Group</legend>
                {sortedGroups.length === 0 ? (
                  <p className="g-small g-muted m-0">No groups yet.</p>
                ) : (
                  <div className="flex max-h-64 min-w-0 flex-col gap-1.5 overflow-y-auto">
                    {sortedGroups.map((group) => (
                      <label
                        key={group.groupId}
                        className={`flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-g-md border px-3.5 py-2 ${scheduleForm.groupId === group.groupId ? 'border-g-accent/50 bg-actual/10' : 'border-g-hair bg-white/[0.03] hover:bg-white/5'}`}
                      >
                        <input
                          type="radio"
                          name="schedule-group"
                          value={group.groupId}
                          checked={scheduleForm.groupId === group.groupId}
                          onChange={(e) => setScheduleForm((current) => ({ ...current, groupId: e.target.value }))}
                          className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
                        />
                        <span className="min-w-0 flex-1 truncate text-sm text-g-text">{group.name}</span>
                        <span className="g-small g-muted g-num shrink-0">{group.memberCount} members</span>
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
            ) : null}

            {scheduleTargetWorkout ? (
              <div className="g-tile flex min-w-0 flex-col gap-3">
                <span className="g-label">Scheduled Preview</span>
                <div className="flex min-w-0 flex-col gap-1">
                  <KeyValueRow label="Workout" value={scheduleTargetWorkout.name} />
                  <KeyValueRow label="Date" value={scheduleForm.scheduledDate ? formatAppDate(scheduleForm.scheduledDate) : 'Not selected'} />
                  <KeyValueRow label="Recipients" value={scheduleRecipientSummary} />
                </div>

                <div className="flex min-w-0 flex-col gap-1.5">
                  <p className="g-small m-0 font-medium text-g-text-2">Estimated workout by athlete</p>
                  {scheduleEstimateRows.length === 0 ? (
                    <p className="g-small g-muted m-0">Select recipient athletes to view estimates.</p>
                  ) : (
                    <div className="flex flex-col gap-1.5 text-xs">
                      {scheduleEstimateRows.map((row) => (
                        <AthleteEstimateBreakdown
                          key={row.athleteId}
                          steps={row.steps}
                          base10kPaceSeconds={row.base10kPaceSeconds}
                          expanded={expandedEstimateAthletes.has(row.athleteId)}
                          onToggle={() => setExpandedEstimateAthletes((current) => { const next = new Set(current); next.has(row.athleteId) ? next.delete(row.athleteId) : next.add(row.athleteId); return next; })}
                          name={row.name}
                          summary={row.hasEstimate ? formatEstimateParts(row.totalSeconds, row.totalMeters, row.averagePace) : estimateUnavailableText(row.unavailableReason)}
                          unavailable={row.steps === scheduleTargetWorkout.steps ? (schedulePreviewError || estimateUnavailableText(row.unavailableReason)) : null}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>

          {scheduleError ? <PlanningNotice tone="error">{scheduleError}</PlanningNotice> : null}

          <DialogFooter className="gap-2">
            <button type="button" className="g-btn" onClick={() => setScheduleOpen(false)}>
              Cancel
            </button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void submitSchedule()} disabled={scheduling}>
              {scheduling ? 'Scheduling...' : 'Schedule workout'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(postSchedule)} onOpenChange={(open) => (!open ? setPostSchedule(null) : null)}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Workout scheduled.</DialogTitle>
            <DialogDescription className="text-g-muted">
              {postSchedule?.recipientSummary ?? ''}
            </DialogDescription>
          </DialogHeader>

          <div className="g-tile flex min-w-0 items-center gap-3">
            <span className="g-state-icon shrink-0" aria-hidden="true">
              <CalendarCheck2 />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="g-h3 m-0">Ready to deliver</p>
              <p className="g-small g-muted m-0">Your schedule is saved and can be sent to Garmin now or later.</p>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <button
              type="button"
              className="g-btn"
              onClick={() => setPostSchedule(null)}
              disabled={sendingPostSchedule}
            >
              Later
            </button>
            <button
              type="button"
              className="g-btn g-btn-accent"
              onClick={() => void sendPostScheduleToGarmin()}
              disabled={sendingPostSchedule || !postSchedule?.assignments.length}
            >
              {sendingPostSchedule ? 'Sending...' : postSchedule?.mode === 'single' ? 'Send to Garmin now' : 'Send all to Garmin'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete planned workout?</DialogTitle>
            <DialogDescription className="text-g-muted">
              This will permanently delete this planned workout.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2">
            <button
              type="button"
              className="g-btn"
              onClick={() => {
                setDeleteOpen(false);
                setDeleteTarget(null);
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="g-btn border-missed/45 text-missed"
              onClick={() => deleteTarget ? void handleDelete(deleteTarget) : undefined}
              disabled={deleting || !deleteTarget}
            >
              {deleting ? 'Deleting...' : 'Delete workout'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
