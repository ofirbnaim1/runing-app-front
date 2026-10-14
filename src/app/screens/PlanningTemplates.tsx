import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { CalendarPlus, Library, MoreHorizontal, Plus, RefreshCw, Search } from 'lucide-react';
import {
  GlassEmptyState,
  GlassLoadingState,
  PageHeader,
  SegmentedControl,
  type SegmentOption,
} from '../components/glass';
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import {
  PlanningNotice,
  StepsStructureBar,
  WorkoutSummaryPanel,
  formatWorkoutMeta,
} from '../components/planning/WorkoutStructureBar';
import { filterAndSortLibrary, type LibrarySort } from '../components/planning/library-filters';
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
import { buildWorkoutPreviewItems } from '../components/planning/workout-preview';
import { RunAveragePace } from '../components/planning/RunAveragePace';
import { createClientId } from '../utils/clientId';
import {
  createWorkoutTemplate,
  deleteWorkoutTemplate,
  duplicateWorkoutTemplate,
  getWorkoutTemplates,
  updateWorkoutTemplate,
} from '../api/coach';
import type { WorkoutStep, WorkoutTemplate } from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { toApiError } from '../api/client';
import { formatAppDateTime } from '../utils/formatters';
import { createAsyncActionGate } from '../utils/asyncActionGate';
import { hasPersistedWorkoutId, workoutActionRowKey } from '../components/planning/workout-library-actions';

type TemplateFormState = {
  name: string;
  notes: string;
  steps: WorkoutStep[];
};

const INPUT_CLASS = 'g-input h-11 text-base md:text-[13.5px]';

const LIBRARY_SORT_OPTIONS: ReadonlyArray<SegmentOption<LibrarySort>> = [
  { value: 'recent', label: 'Recent' },
  { value: 'az', label: 'A–Z' },
];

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

function emptyForm(): TemplateFormState {
  return {
    name: '',
    notes: '',
    steps: [createDefaultStep()],
  };
}

function toForm(template: WorkoutTemplate): TemplateFormState {
  return {
    name: template.name,
    notes: template.notes,
    steps: cloneStepsWithNewKeys(template.steps),
  };
}

export function PlanningTemplates() {
  const navigate = useNavigate();
  const { clubId, coachEmail } = getPlanningSession();
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState<WorkoutTemplate | null>(null);
  const [form, setForm] = useState<TemplateFormState>(emptyForm);
  const [scheduleAfterTemplateSaveId, setScheduleAfterTemplateSaveId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WorkoutTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [openActionMenuKey, setOpenActionMenuKey] = useState<string | null>(null);
  const saveGateRef = useRef(createAsyncActionGate());
  const createRequestIdRef = useRef(createClientId());

  const loadTemplates = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const response = await getWorkoutTemplates(clubId);
      setTemplates(response.items);
    } catch (err) {
      setTemplates([]);
      setError(toApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [templates],
  );
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<LibrarySort>('recent');
  const visibleTemplates = useMemo(
    () => filterAndSortLibrary(sortedTemplates, query, sort),
    [query, sort, sortedTemplates],
  );

  const openCreate = () => {
    setEditing(null);
    createRequestIdRef.current = createClientId();
    setScheduleAfterTemplateSaveId(null);
    setForm(emptyForm());
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (template: WorkoutTemplate) => {
    setEditing(template);
    setScheduleAfterTemplateSaveId(null);
    setForm(toForm(template));
    setFormError('');
    setFormOpen(true);
  };

  const saveTemplate = async () => saveGateRef.current.run(async () => {
    try {
      setSaving(true);
      setFormError('');
      setError('');
      setSuccess('');

      const name = form.name.trim();
      if (!name) {
        throw new Error('Workout name is required.');
      }
      if (!form.steps || form.steps.length === 0) {
        throw new Error('At least one step is required.');
      }

      const payload = {
        clubId,
        coachEmail,
        name,
        notes: form.notes.trim(),
        steps: cloneStepsWithNewKeys(form.steps),
      };

      let templateToSchedule: WorkoutTemplate | null = null;

      if (editing) {
        const updated = await updateWorkoutTemplate(editing.templateId, payload);
        setSuccess('Workout updated.');
        if (scheduleAfterTemplateSaveId === editing.templateId) {
          templateToSchedule = updated;
        }
      } else {
        const created = await createWorkoutTemplate({
          ...payload,
          clientRequestId: createRequestIdRef.current,
        });
        setSuccess('Workout created.');
        templateToSchedule = created;
      }

      setFormOpen(false);
      setEditing(null);
      setScheduleAfterTemplateSaveId(null);
      await loadTemplates();
      if (templateToSchedule) {
        navigate('/planning/planned-workouts', {
          state: {
            scheduleTemplateId: templateToSchedule.templateId,
            createRequestId: createClientId(),
          },
        });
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
      setFormError('Workout name is required.');
      return;
    }
    if (!form.steps || form.steps.length === 0) {
      setFormError('At least one step is required.');
      return;
    }
    setPreviewOpen(true);
  };

  const previewItems = useMemo(() => buildWorkoutPreviewItems(form.steps), [form.steps]);
  const handleDuplicate = async (templateId: string) => {
    try {
      setError('');
      setSuccess('');
      const duplicated = await duplicateWorkoutTemplate(templateId, { clubId, coachEmail });

      // Ensure duplicated library workouts do not reuse source step keys.
      const duplicatedCopy = await updateWorkoutTemplate(duplicated.templateId, {
        clubId,
        coachEmail,
        name: duplicated.name,
        notes: duplicated.notes,
        steps: cloneStepsWithNewKeys(duplicated.steps),
      });

      setSuccess('Workout duplicated. Review and save to schedule it.');
      await loadTemplates();
      setEditing(duplicatedCopy);
      setScheduleAfterTemplateSaveId(duplicatedCopy.templateId);
      setForm(toForm(duplicatedCopy));
      setFormError('');
      setFormOpen(true);
    } catch (err) {
      setError(toApiError(err).message);
    }
  };

  const openDeleteDialog = (template: WorkoutTemplate) => {
    setDeleteTarget(template);
    setDeleteOpen(true);
  };

  const handleDelete = async (template: WorkoutTemplate) => {
    try {
      setDeleting(true);
      setError('');
      setSuccess('');
      await deleteWorkoutTemplate(clubId, coachEmail, template.templateId);
      setDeleteOpen(false);
      setDeleteTarget(null);
      setSuccess('Workout deleted.');
      await loadTemplates();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setDeleting(false);
    }
  };

  // Same hand-off as "save and schedule": Planned Workouts creates a copy and opens its schedule dialog.
  const assignTemplate = (templateId: string) => {
    navigate('/planning/planned-workouts', {
      state: {
        scheduleTemplateId: templateId,
        createRequestId: createClientId(),
      },
    });
  };

  const headerActions = (
    <>
      <button type="button" className="g-btn" onClick={() => void loadTemplates()}>
        <RefreshCw aria-hidden="true" />
        Refresh
      </button>
      <button type="button" className="g-btn g-btn-accent" onClick={openCreate}>
        <Plus aria-hidden="true" />
        Create workout
      </button>
    </>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pb-8 pt-4 text-g-text lg:p-0">
      <ShellTopbarActions>{headerActions}</ShellTopbarActions>
      <PageHeader
        title="Workout Library"
        subtitle={`${sortedTemplates.length} library workouts · reusable; editing affects future uses only`}
        actions={<div className="flex flex-wrap gap-2.5 lg:hidden">{headerActions}</div>}
      />

      {success ? <PlanningNotice tone="success">{success}</PlanningNotice> : null}
      {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}

      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
        <label className="g-search min-w-0 flex-1">
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">Search library workouts</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Search ${sortedTemplates.length} workouts`}
            className="text-base md:text-[13.5px]"
          />
        </label>
        <SegmentedControl
          ariaLabel="Sort library"
          value={sort}
          onChange={setSort}
          options={LIBRARY_SORT_OPTIONS}
          className="self-start sm:self-auto"
        />
      </div>

      {loading ? (
        <GlassLoadingState label="Loading library workouts..." />
      ) : sortedTemplates.length === 0 ? (
        <GlassEmptyState
          icon={<Library />}
          title="No library workouts yet."
          description="Build a workout once and reuse it for any athlete or group."
          action={<button type="button" className="g-btn g-btn-accent" onClick={openCreate}>Create workout</button>}
        />
      ) : visibleTemplates.length === 0 ? (
        <GlassEmptyState
          icon={<Search />}
          title="No workouts match your search."
          action={<button type="button" className="g-btn" onClick={() => setQuery('')}>Clear search</button>}
        />
      ) : (
        <ul className="m-0 grid min-w-0 list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:gap-4 xl:grid-cols-4">
          {visibleTemplates.map((template, index) => {
            const rowKey = workoutActionRowKey('template', template.templateId, template.createdAt, index);
            const hasTemplateId = hasPersistedWorkoutId(template.templateId);
            return (
              <li key={rowKey} className="g-card g-glass flex min-w-0 flex-col gap-3 p-[18px] lg:p-5">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <span className="g-small g-muted g-num">v{template.version} · updated {formatAppDateTime(template.updatedAt)}</span>
                    <h2 className="g-h3 m-0 break-words">{template.name}</h2>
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
                        aria-label={`More actions for ${template.name}`}
                        aria-haspopup="menu"
                        aria-expanded={openActionMenuKey === rowKey}
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={(event) => event.stopPropagation()}
                      >
                        <MoreHorizontal aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" sideOffset={8} className="z-[60] w-44">
                      <DropdownMenuItem onSelect={() => { setOpenActionMenuKey(null); openEdit(template); }}>
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!hasTemplateId}
                        onSelect={() => { setOpenActionMenuKey(null); if (hasTemplateId) void handleDuplicate(template.templateId); }}
                      >
                        Duplicate
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!hasTemplateId}
                        onSelect={() => { setOpenActionMenuKey(null); if (hasTemplateId) openDeleteDialog(template); }}
                        variant="destructive"
                      >
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <StepsStructureBar steps={template.steps} height={20} />
                <p className="g-small g-sub m-0 g-num">{formatWorkoutMeta(template.steps)}</p>
                <p className="g-small g-muted m-0 line-clamp-2 break-words">{template.notes || 'No notes'}</p>
                <div className="mt-auto flex min-w-0 flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    className="g-btn g-btn-accent"
                    disabled={!hasTemplateId}
                    onClick={() => { if (hasTemplateId) assignTemplate(template.templateId); }}
                  >
                    <CalendarPlus aria-hidden="true" />
                    Assign
                  </button>
                  <button type="button" className="g-btn" onClick={() => openEdit(template)}>
                    Edit
                  </button>
                </div>
              </li>
            );
          })}
          <li className="hidden min-w-0 xl:flex">
            <button
              type="button"
              onClick={openCreate}
              className="g-card flex w-full min-w-0 flex-col items-center justify-center gap-3 border border-dashed border-g-hair-strong bg-transparent p-5 text-g-text-2 hover:text-g-text"
            >
              <span className="g-icon-btn g-btn-accent" aria-hidden="true"><Plus /></span>
              <span className="g-h3">New library workout</span>
            </button>
          </li>
        </ul>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-g-hair text-g-text sm:max-w-2xl lg:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit library workout' : 'Create library workout'}</DialogTitle>
            <DialogDescription className="text-g-muted">
              Library workouts are reusable. Editing them affects future uses only.
            </DialogDescription>
          </DialogHeader>

          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="flex min-w-0 flex-col gap-4">
              <label className="g-field">
                <span className="g-field-label">Name</span>
                <input
                  value={form.name}
                  onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))}
                  className={INPUT_CLASS}
                />
              </label>

              <BasicWorkoutStepEditor
                steps={form.steps}
                onChange={(steps) => setForm((current) => ({ ...current, steps }))}
              />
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
              <button type="button" className="g-btn g-btn-accent" onClick={() => void saveTemplate()} disabled={saving}>
                {saving ? 'Saving...' : 'Save workout'}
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
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-g-hair text-g-text sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Workout Summary Preview</DialogTitle>
            <DialogDescription className="text-g-muted">Review before creating this library workout.</DialogDescription>
          </DialogHeader>

          <div className="g-tile flex min-w-0 flex-col gap-2">
            <p className="g-h3 m-0 break-words">{form.name.trim() || 'Untitled workout'}</p>
            <p className="g-small g-muted m-0 break-words">{form.notes.trim() || 'No notes'}</p>
            <p className="g-small g-muted m-0">{form.steps.length} steps</p>
            <StepsStructureBar steps={form.steps} height={18} />
            <RunAveragePace steps={form.steps} />
            <div className="flex flex-col gap-1.5 border-t border-g-hair pt-2">
              {previewItems.map((item, index) => (
                <div key={`${item.label}-${index}`} className={`min-w-0 ${item.nested ? 'pl-4' : ''}`}>
                  <p className="m-0 break-words text-xs font-medium text-g-text">{item.label}</p>
                  {item.details ? <p className="m-0 break-words pl-3 text-xs text-g-muted">{item.details}</p> : null}
                </div>
              ))}
            </div>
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
                await saveTemplate();
              }}
              disabled={saving}
            >
              {saving ? 'Creating...' : 'Confirm and create'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete library workout?</DialogTitle>
            <DialogDescription className="text-g-muted">
              This will permanently delete this workout from the library.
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
