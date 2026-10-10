import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { CalendarCheck2, Loader2, MoreHorizontal, Plus, RefreshCw } from 'lucide-react';
import { DateInputField } from '../components/DateRangeFields';
import { LoadingState } from '../components/LoadingState';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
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
import { createAsyncActionGate } from '../utils/asyncActionGate';
import { hasPersistedWorkoutId, workoutActionRowKey } from '../components/planning/workout-library-actions';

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

function emptyScheduleForm(plannedWorkoutId = ''): ScheduleFormState {
  return {
    plannedWorkoutId,
    scheduledDate: '',
    mode: 'single',
    athleteId: '',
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
      navigate(location.pathname, { replace: true, state: null });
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
        navigate(location.pathname, { replace: true, state: null });
      }
    });

    void prepareSchedule();
  }, [autoSchedulingTemplateId, clubId, coachEmail, loadData, location.pathname, location.state, navigate, templates]);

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
    setScheduleForm(emptyScheduleForm(plannedWorkoutId));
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
            message: response.error || response.message || '',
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

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pb-4 pt-8 pt-safe">
        <h1 className="text-2xl font-bold">Planned Workouts</h1>
        <p className="mt-2 text-sm text-zinc-400">Planned workouts are editable copies prepared for assignment.</p>
      </div>

      <div className="space-y-3 px-4">
        {success ? <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</Card> : null}
        {error ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card> : null}

        <Card className="border-zinc-800 bg-zinc-900/60 p-3">
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 text-xs text-zinc-400">{sortedPlannedWorkouts.length} planned workouts</p>
            <div className="flex min-w-0 flex-col gap-2 sm:w-auto sm:flex-row">
              <Button type="button" size="sm" variant="outline" className="border-zinc-700" onClick={() => void loadData()}>
                <RefreshCw className="mr-1 h-3.5 w-3.5" />
                Refresh
              </Button>
              <Button type="button" size="sm" onClick={openCreate}>
                <Plus className="mr-1 h-3.5 w-3.5" />
                New planned workout
              </Button>
            </div>
          </div>
        </Card>

        {loading ? (
          <LoadingState cardClassName="border-zinc-800 bg-zinc-900/60 p-8" />
        ) : sortedPlannedWorkouts.length === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-8 text-center">
            <p className="text-sm text-zinc-400">No planned workouts yet.</p>
          </Card>
        ) : (
          <div className="space-y-2">
            {sortedPlannedWorkouts.map((plannedWorkout, index) => {
              const rowKey = workoutActionRowKey('planned', plannedWorkout.plannedWorkoutId, plannedWorkout.createdAt, index);
              const hasPlannedWorkoutId = hasPersistedWorkoutId(plannedWorkout.plannedWorkoutId);
              return (
              <Card key={rowKey} className="border-zinc-800 bg-zinc-900/60 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-zinc-100">{plannedWorkout.name}</p>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-zinc-400">{plannedWorkout.notes || 'No notes'}</p>
                    <p className="mt-1 text-xs text-zinc-500">{plannedWorkout.steps.length} steps</p>
                    <p className="mt-1 text-xs text-zinc-500">updated {formatAppDateTime(plannedWorkout.updatedAt)}</p>
                  </div>
                  <DropdownMenu
                    open={openActionMenuKey === rowKey}
                    onOpenChange={(open) => setOpenActionMenuKey(open ? rowKey : null)}
                  >
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 shrink-0 text-zinc-300"
                        title="More actions"
                        aria-label={`More actions for ${plannedWorkout.name}`}
                        aria-haspopup="menu"
                        aria-expanded={openActionMenuKey === rowKey}
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={(event) => event.stopPropagation()}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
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
              </Card>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-zinc-800 bg-zinc-950 text-white sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit planned workout' : 'Create planned workout'}</DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            {!editing ? (
              <div className="space-y-1.5">
                <Label>Create mode</Label>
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
                  className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                >
                  <option value="library">Use existing workout from library</option>
                  <option value="quick">Create quick one-time workout</option>
                  <option value="save_to_library">Create and save to Workout Library</option>
                </select>
              </div>
            ) : null}

            {!editing && form.mode === 'library' ? (
              <div className="space-y-1.5">
                <Label>Workout library</Label>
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
                  className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                >
                  <option value="">Select workout</option>
                  {activeTemplates.map((template) => (
                    <option key={template.templateId} value={template.templateId}>
                      {template.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {!editing && form.mode === 'library' ? (
              <div className="space-y-1.5">
                <Label>Library copy behavior</Label>
                <select
                  value={libraryBehavior}
                  onChange={(e) => setLibraryBehavior(e.target.value as LibraryCreationBehavior)}
                  className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                >
                  <option value="use_as_is">Use as-is</option>
                  <option value="customize_copy">Customize copy</option>
                </select>
                <p className="text-xs text-zinc-500">
                  This creates a copy. Editing the planned workout will not change the library workout.
                </p>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label>Name</Label>
              <Input value={form.name} onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))} className="border-zinc-700 bg-zinc-900" />
            </div>

            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea value={form.notes} onChange={(e) => setForm((current) => ({ ...current, notes: e.target.value }))} className="border-zinc-700 bg-zinc-900" />
            </div>

            {editing || form.mode !== 'library' || libraryBehavior === 'customize_copy' ? (
              <BasicWorkoutStepEditor steps={form.steps} onChange={(steps) => setForm((current) => ({ ...current, steps }))} />
            ) : (
              <Card className="border-zinc-800 bg-zinc-900/50 p-3 text-xs text-zinc-400">
                Workout library mode creates a snapshot copy from the selected workout. Steps are copied by the backend.
              </Card>
            )}
          </div>

          {formError ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{formError}</Card> : null}

          <DialogFooter>
            <Button type="button" variant="outline" className="border-zinc-700" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            {editing ? (
              <Button type="button" onClick={() => void savePlannedWorkout()} disabled={saving}>
                {saving ? 'Saving...' : 'Save planned workout'}
              </Button>
            ) : (
              <Button type="button" onClick={openPreview} disabled={saving}>
                Preview workout
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-zinc-800 bg-zinc-950 text-white sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Planned Workout Preview</DialogTitle>
            <DialogDescription className="text-zinc-400">Confirm before creating this planned workout.</DialogDescription>
          </DialogHeader>

          <Card className="space-y-2 border-zinc-800 bg-zinc-900/60 p-3">
            <div>
              <p className="text-sm font-semibold text-zinc-100">{form.name.trim() || 'Untitled workout'}</p>
              <p className="mt-1 text-xs text-zinc-400">{form.notes.trim() || 'No notes'}</p>
              <p className="mt-1 text-xs text-zinc-500">
                Create mode:{' '}
                {form.mode === 'library'
                  ? 'Use existing workout from library'
                  : form.mode === 'quick'
                    ? 'Quick one-time workout'
                    : 'Create and save to Workout Library'}
              </p>
              {form.mode === 'library' ? (
                <p className="mt-1 text-xs text-zinc-500">
                  Behavior: {libraryBehavior === 'use_as_is' ? 'Use as-is' : 'Customize copy'}
                </p>
              ) : null}
            </div>
            <RunAveragePace steps={form.mode === 'library' && libraryBehavior === 'use_as_is'
              ? activeTemplates.find((template) => template.templateId === form.sourceTemplateId)?.steps ?? []
              : form.steps} />
            {form.mode === 'library' && libraryBehavior === 'use_as_is' ? (
              <div className="border-t border-zinc-800 pt-2 text-xs text-zinc-300">
                Library workout source:{' '}
                {activeTemplates.find((t) => t.templateId === form.sourceTemplateId)?.name || 'Not selected'}
              </div>
            ) : (
              <div className="space-y-1.5 border-t border-zinc-800 pt-2">
                {previewItems.map((item, index) => (
                  <div key={`${item.label}-${index}`} className={`min-w-0 ${item.nested ? 'pl-4' : ''}`}>
                    <p className="break-words text-sm font-medium leading-5 text-zinc-200">{item.label}</p>
                    {item.details ? <p className="break-words pl-3 text-sm leading-5 text-zinc-400">{item.details}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <DialogFooter>
            <Button type="button" variant="outline" className="border-zinc-700" onClick={() => setPreviewOpen(false)}>
              Back to editing
            </Button>
            <Button
              type="button"
              onClick={async () => {
                setPreviewOpen(false);
                await savePlannedWorkout();
              }}
              disabled={saving}
            >
              {saving ? 'Creating...' : 'Confirm and create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(postCreate)} onOpenChange={(open) => (!open ? setPostCreate(null) : null)}>
        <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Planned workout created successfully.</DialogTitle>
            <DialogDescription className="text-zinc-400">
              {postCreate?.name ?? ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="border-zinc-700"
              onClick={() => setPostCreate(null)}
            >
              Back to planned workouts
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (postCreate) {
                  const plannedWorkoutId = postCreate.plannedWorkoutId;
                  setPostCreate(null);
                  openScheduleDialog(plannedWorkoutId);
                }
              }}
            >
              Schedule now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={scheduleOpen} onOpenChange={setScheduleOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-zinc-800 bg-zinc-950 text-white sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Schedule workout</DialogTitle>
            <DialogDescription className="text-zinc-400">Schedule this planned workout for athlete(s) or a group.</DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <DateInputField
                label="Scheduled date"
                value={scheduleForm.scheduledDate}
                onChange={(value) => setScheduleForm((current) => ({ ...current, scheduledDate: value }))}
                clearable={false}
                className="w-full min-w-0 max-w-full"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Target mode</Label>
              <select
                value={scheduleForm.mode}
                onChange={(e) =>
                  setScheduleForm((current) => ({
                    ...current,
                    mode: e.target.value as ScheduleMode,
                    athleteId: '',
                    athleteIds: [],
                    groupId: '',
                  }))
                }
                className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
              >
                <option value="single">Single athlete</option>
                <option value="multiple">Multiple athletes</option>
                <option value="group">Group</option>
              </select>
            </div>

            {scheduleForm.mode === 'single' ? (
              <div className="space-y-1.5">
                <Label>Athlete</Label>
                <select
                  value={scheduleForm.athleteId}
                  onChange={(e) => setScheduleForm((current) => ({ ...current, athleteId: e.target.value }))}
                  className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                >
                  <option value="">Select athlete</option>
                  {sortedAthletes.map((athlete) => (
                    <option key={athlete.athleteId} value={athlete.athleteId}>
                      {athleteDisplay(athlete)}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {scheduleForm.mode === 'multiple' ? (
              <div className="space-y-2">
                <Label>Athletes</Label>
                <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-900/50 p-2">
                  {sortedAthletes.map((athlete) => {
                    const checked = scheduleForm.athleteIds.includes(athlete.athleteId);
                    return (
                      <label key={athlete.athleteId} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-zinc-800/60">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => toggleScheduleAthlete(athlete.athleteId, e.target.checked)}
                          className="h-4 w-4"
                        />
                        <span className="text-sm text-zinc-200">{athleteDisplay(athlete)}</span>
                        <span className="text-xs text-zinc-500">{athlete.email}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {scheduleForm.mode === 'group' ? (
              <div className="space-y-1.5">
                <Label>Group</Label>
                <select
                  value={scheduleForm.groupId}
                  onChange={(e) => setScheduleForm((current) => ({ ...current, groupId: e.target.value }))}
                  className="h-9 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-base text-zinc-100 md:text-sm"
                >
                  <option value="">Select group</option>
                  {sortedGroups.map((group) => (
                    <option key={group.groupId} value={group.groupId}>
                      {group.name} ({group.memberCount} members)
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {scheduleTargetWorkout ? (
              <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-900/50 p-3">
                <p className="text-xs font-semibold text-zinc-300">Scheduled Preview</p>
                <div className="space-y-1 text-xs text-zinc-300">
                  <p>
                    <span className="text-zinc-500">Workout:</span> {scheduleTargetWorkout.name}
                  </p>
                  <p>
                    <span className="text-zinc-500">Date:</span>{' '}
                    {scheduleForm.scheduledDate ? formatAppDate(scheduleForm.scheduledDate) : 'Not selected'}
                  </p>
                  <p>
                    <span className="text-zinc-500">Recipients:</span> {scheduleRecipientSummary}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-zinc-300">Estimated workout by athlete</p>
                  {scheduleEstimateRows.length === 0 ? (
                    <p className="text-xs text-zinc-500">Select recipient athletes to view estimates.</p>
                  ) : (
                    <div className="space-y-1.5 text-xs">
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

          {scheduleError ? <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{scheduleError}</Card> : null}

          <DialogFooter>
            <Button type="button" variant="outline" className="border-zinc-700" onClick={() => setScheduleOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void submitSchedule()} disabled={scheduling}>
              {scheduling ? 'Scheduling...' : 'Schedule workout'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(postSchedule)} onOpenChange={(open) => (!open ? setPostSchedule(null) : null)}>
        <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Workout scheduled.</DialogTitle>
            <DialogDescription className="text-zinc-400">
              {postSchedule?.recipientSummary ?? ''}
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-center">
            <div className="flex w-full max-w-xs items-center justify-center gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-4 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-400/10 text-emerald-300">
                <CalendarCheck2 className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-zinc-100">Ready to deliver</p>
                <p className="text-xs text-zinc-400">Your schedule is saved and can be sent to Garmin now or later.</p>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="border-zinc-700"
              onClick={() => setPostSchedule(null)}
              disabled={sendingPostSchedule}
            >
              Later
            </Button>
            <Button
              type="button"
              onClick={() => void sendPostScheduleToGarmin()}
              disabled={sendingPostSchedule || !postSchedule?.assignments.length}
            >
              {sendingPostSchedule ? 'Sending...' : postSchedule?.mode === 'single' ? 'Send to Garmin now' : 'Send all to Garmin'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete planned workout?</DialogTitle>
            <DialogDescription className="text-zinc-400">
              This will permanently delete this planned workout.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="border-zinc-700"
              onClick={() => {
                setDeleteOpen(false);
                setDeleteTarget(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => deleteTarget ? void handleDelete(deleteTarget) : undefined}
              disabled={deleting || !deleteTarget}
            >
              {deleting ? 'Deleting...' : 'Delete workout'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
