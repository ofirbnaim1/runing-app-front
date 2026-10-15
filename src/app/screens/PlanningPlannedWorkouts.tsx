import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { CalendarPlus, ClipboardList, MoreHorizontal, Plus, RefreshCw } from 'lucide-react';
import {
  GlassEmptyState,
  GlassLoadingState,
  PageHeader,
  ToneBadge,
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
  cloneStepsWithNewKeys,
  generateStepKey,
} from '../components/planning/workout-step-utils';
import { RunAveragePace } from '../components/planning/RunAveragePace';
import { buildWorkoutPreviewItems } from '../components/planning/workout-preview';
import { ScheduleWorkoutDialog } from '../components/planning/ScheduleWorkoutDialog';
import { scheduleSourceFromPlanned } from '../components/planning/schedule-dialog-state';
import { createClientId } from '../utils/clientId';
import {
  createPlannedWorkout,
  createWorkoutTemplate,
  deletePlannedWorkout,
  duplicatePlannedWorkout,
  getPlannedWorkouts,
  getPlanningAthletes,
  getPlanningGroups,
  getWorkoutTemplates,
  updatePlannedWorkout,
} from '../api/coach';
import type {
  Athlete,
  AthleteGroup,
  PlannedWorkout,
  PlannedWorkoutCreateRequest,
  PlannedWorkoutUpdateRequest,
  WorkoutStep,
  WorkoutTemplate,
} from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { toApiError } from '../api/client';
import { formatAppDateTime } from '../utils/formatters';
import { createAsyncActionGate } from '../utils/asyncActionGate';
import { hasPersistedWorkoutId, workoutActionRowKey } from '../components/planning/workout-library-actions';
import { findPreselectedAthlete, readAssignAthleteId } from '../components/planning/assign-athlete-link';

// Old planned workouts (before the Library could schedule directly). The route stays for old
// links and old data; it is no longer in the coach navigation. Scheduling uses the same dialog
// as the Library, with the planned-workout endpoints.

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
const SELECT_CLASS = 'g-input h-11 text-base md:text-[13.5px]';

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
  const [scheduleTargetId, setScheduleTargetId] = useState<string | null>(null);
  const [postCreate, setPostCreate] = useState<{ plannedWorkoutId: string; name: string } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PlannedWorkout | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [openActionMenuKey, setOpenActionMenuKey] = useState<string | null>(null);
  const saveGateRef = useRef(createAsyncActionGate());
  const createRequestIdRef = useRef(createClientId());
  // Old ?athleteId=… links: the schedule dialog opens with that athlete chosen.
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

  const sortedPlannedWorkouts = useMemo(
    () => [...plannedWorkouts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [plannedWorkouts],
  );

  const activeTemplates = useMemo(() => templates.filter((template) => template.status !== 'archived'), [templates]);
  const previewItems = useMemo(() => buildWorkoutPreviewItems(form.steps), [form.steps]);
  const scheduleTarget = useMemo(
    () => plannedWorkouts.find((item) => item.plannedWorkoutId === scheduleTargetId) ?? null,
    [plannedWorkouts, scheduleTargetId],
  );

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
    setPostCreate(null);
    setScheduleTargetId(plannedWorkoutId);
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
        subtitle={`Older workouts made for scheduling · ${sortedPlannedWorkouts.length} planned`}
        actions={<div className="flex flex-wrap gap-2.5 lg:hidden">{headerActions}</div>}
      />

      <PlanningNotice tone="info">
        New workouts are scheduled straight from the Library. This page keeps your older planned workouts.{' '}
        <Link to="/planning/templates" className="g-link inline-flex min-h-11 items-center">Open Library</Link>
      </PlanningNotice>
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

      <ScheduleWorkoutDialog
        open={Boolean(scheduleTarget)}
        onOpenChange={(open) => (!open ? setScheduleTargetId(null) : null)}
        source={scheduleTarget ? scheduleSourceFromPlanned(scheduleTarget) : null}
        athletes={athletes}
        groups={groups}
        initialAthleteId={preselectedAthlete?.athleteId}
        onScheduled={() => {
          setError('');
          setSuccess('Workout scheduled.');
        }}
      />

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
