import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { CalendarPlus, Library, MoreHorizontal, Plus, RefreshCw, Search, X } from 'lucide-react';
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
import { RunAveragePace } from '../components/planning/RunAveragePace';
import { ScheduleWorkoutDialog } from '../components/planning/ScheduleWorkoutDialog';
import { scheduleAthleteName, scheduleSourceFromTemplate } from '../components/planning/schedule-dialog-state';
import { findPreselectedAthlete, readAssignAthleteId, wantsNewLibraryWorkout } from '../components/planning/assign-athlete-link';
import { createClientId } from '../utils/clientId';
import {
  createWorkoutTemplate,
  deleteWorkoutTemplate,
  duplicateWorkoutTemplate,
  getPlanningAthletes,
  getPlanningGroups,
  getWorkoutTemplates,
  updateWorkoutTemplate,
} from '../api/coach';
import type { Athlete, AthleteGroup, WorkoutStep, WorkoutTemplate } from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { toApiError } from '../api/client';
import { formatAppDateTime } from '../utils/formatters';
import { createAsyncActionGate } from '../utils/asyncActionGate';
import { hasPersistedWorkoutId, workoutActionRowKey } from '../components/planning/workout-library-actions';
import { GLOSSARY } from '../copy/glossary';
import { t, tn } from '../i18n/i18n.ts';

// The Library is where coaches build workouts and schedule them: Library → Schedule → done,
// without changing screens. Saving stays here and offers "Schedule now"; nothing makes a
// planned-workout copy (the server keeps its own snapshot when a Library workout is scheduled).

type TemplateFormState = {
  name: string;
  notes: string;
  steps: WorkoutStep[];
};

const INPUT_CLASS = 'g-input h-11 text-base md:text-[13.5px]';

const librarySortOptions = (): ReadonlyArray<SegmentOption<LibrarySort>> => [
  { value: 'recent', label: t('Recent') },
  { value: 'az', label: t('A–Z') },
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
  const location = useLocation();
  const navigate = useNavigate();
  const { clubId, coachEmail } = getPlanningSession();
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState<WorkoutTemplate | null>(null);
  const [form, setForm] = useState<TemplateFormState>(emptyForm);
  // Last saved workout: the confirmation with "Schedule now" stays until dismissed or used.
  const [savedTemplate, setSavedTemplate] = useState<WorkoutTemplate | null>(null);
  const [scheduleTemplate, setScheduleTemplate] = useState<WorkoutTemplate | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WorkoutTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [openActionMenuKey, setOpenActionMenuKey] = useState<string | null>(null);
  const saveGateRef = useRef(createAsyncActionGate());
  const createRequestIdRef = useRef(createClientId());
  // ?athleteId=… (from an athlete's page): the schedule dialog opens with that athlete chosen.
  const requestedAthleteId = readAssignAthleteId(location.search);
  const preselectedAthlete = useMemo(
    () => findPreselectedAthlete(athletes, requestedAthleteId),
    [athletes, requestedAthleteId],
  );

  const loadTemplates = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [templateResponse, athleteResponse, groupResponse] = await Promise.allSettled([
        getWorkoutTemplates(clubId),
        getPlanningAthletes(clubId),
        getPlanningGroups(clubId),
      ]);
      if (templateResponse.status === 'rejected') throw templateResponse.reason;
      setTemplates(templateResponse.value.items);
      // The list still works without the roster; scheduling then says so.
      if (athleteResponse.status === 'fulfilled') setAthletes(athleteResponse.value.items);
      if (groupResponse.status === 'fulfilled') setGroups(groupResponse.value.items);
      if (athleteResponse.status === 'rejected' || groupResponse.status === 'rejected') {
        setError(t('Athletes or groups could not be loaded, so scheduling may not list everyone. Refresh to try again.'));
      }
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
    setForm(emptyForm());
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (template: WorkoutTemplate) => {
    setEditing(template);
    setForm(toForm(template));
    setFormError('');
    setFormOpen(true);
  };

  // "New workout" from the planning hub lands here with the builder open.
  useEffect(() => {
    if (!wantsNewLibraryWorkout(location.state)) return;
    openCreate();
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const openSchedule = (template: WorkoutTemplate) => {
    setSavedTemplate(null);
    setScheduleTemplate(template);
  };

  const saveTemplate = async () => saveGateRef.current.run(async () => {
    try {
      setSaving(true);
      setFormError('');
      setError('');
      setSuccess('');

      const name = form.name.trim();
      if (!name) {
        throw new Error(t('Workout name is required.'));
      }
      if (!form.steps || form.steps.length === 0) {
        throw new Error(t('At least one step is required.'));
      }

      const payload = {
        clubId,
        coachEmail,
        name,
        notes: form.notes.trim(),
        steps: cloneStepsWithNewKeys(form.steps),
      };

      // Saving stays on the Library; the confirmation offers "Schedule now".
      const saved = editing
        ? await updateWorkoutTemplate(editing.templateId, payload)
        : await createWorkoutTemplate({
          ...payload,
          clientRequestId: createRequestIdRef.current,
        });

      setFormOpen(false);
      setEditing(null);
      await loadTemplates();
      setSavedTemplate(saved);
    } catch (err) {
      setFormError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  });

  const handleDuplicate = async (templateId: string) => {
    try {
      setError('');
      setSuccess('');
      setSavedTemplate(null);
      const duplicated = await duplicateWorkoutTemplate(templateId, { clubId, coachEmail });

      // Ensure duplicated library workouts do not reuse source step keys.
      const duplicatedCopy = await updateWorkoutTemplate(duplicated.templateId, {
        clubId,
        coachEmail,
        name: duplicated.name,
        notes: duplicated.notes,
        steps: cloneStepsWithNewKeys(duplicated.steps),
      });

      setSuccess(t('Workout duplicated. Make your changes, then save.'));
      await loadTemplates();
      setEditing(duplicatedCopy);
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
      setSuccess(t('Workout deleted.'));
      await loadTemplates();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setDeleting(false);
    }
  };

  const headerActions = (
    <>
      <button type="button" className="g-btn" onClick={() => void loadTemplates()}>
        <RefreshCw aria-hidden="true" />
        {t('Refresh')}
      </button>
      <button type="button" className="g-btn g-btn-accent" onClick={openCreate}>
        <Plus aria-hidden="true" />
        {t('Create workout')}
      </button>
    </>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pb-8 pt-4 text-g-text lg:p-0">
      <ShellTopbarActions>{headerActions}</ShellTopbarActions>
      <PageHeader
        title={t(GLOSSARY.library)}
        subtitle={`${tn(sortedTemplates.length, '{count} library workout', '{count} library workouts')} · ${t('reusable; editing affects future uses only')}`}
        actions={<div className="flex flex-wrap gap-2.5 lg:hidden">{headerActions}</div>}
      />

      {preselectedAthlete ? (
        <PlanningNotice tone="info">{t('Choose a workout to schedule for {name}.', { name: scheduleAthleteName(preselectedAthlete) })}</PlanningNotice>
      ) : null}
      {savedTemplate ? (
        <div
          className="flex min-w-0 flex-col gap-3 rounded-g-md border border-actual/35 bg-actual/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          role="status"
          data-testid="library-saved-notice"
        >
          <span className="min-w-0 break-words text-sm text-g-text">{t('Saved “{name}” to your Library.', { name: savedTemplate.name })}</span>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" className="g-btn g-btn-accent" onClick={() => openSchedule(savedTemplate)}>
              <CalendarPlus aria-hidden="true" />
              {t('Schedule now')}
            </button>
            <button type="button" className="g-icon-btn" aria-label={t('Dismiss')} onClick={() => setSavedTemplate(null)}>
              <X aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
      {success ? <PlanningNotice tone="success">{success}</PlanningNotice> : null}
      {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}

      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
        <label className="g-search min-w-0 flex-1">
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t('Search library workouts')}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tn(sortedTemplates.length, 'Search {count} workout', 'Search {count} workouts')}
            className="text-base md:text-[13.5px]"
          />
        </label>
        <SegmentedControl
          ariaLabel={t('Sort library')}
          value={sort}
          onChange={setSort}
          options={librarySortOptions()}
          className="self-start sm:self-auto"
        />
      </div>

      {loading ? (
        <GlassLoadingState label={t('Loading library workouts...')} />
      ) : sortedTemplates.length === 0 ? (
        <GlassEmptyState
          icon={<Library />}
          title={t('No library workouts yet.')}
          description={t('Build a workout once and reuse it for any athlete or group.')}
          action={<button type="button" className="g-btn g-btn-accent" onClick={openCreate}>{t('Create workout')}</button>}
        />
      ) : visibleTemplates.length === 0 ? (
        <GlassEmptyState
          icon={<Search />}
          title={t('No workouts match your search.')}
          action={<button type="button" className="g-btn" onClick={() => setQuery('')}>{t('Clear search')}</button>}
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
                    <span className="g-small g-muted g-num"><bdi>v{template.version}</bdi> · {t('updated {date}', { date: formatAppDateTime(template.updatedAt) })}</span>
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
                        title={t('More actions')}
                        aria-label={t('More actions for {name}', { name: template.name })}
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
                        {t('Edit')}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!hasTemplateId}
                        onSelect={() => { setOpenActionMenuKey(null); if (hasTemplateId) void handleDuplicate(template.templateId); }}
                      >
                        {t('Duplicate')}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!hasTemplateId}
                        onSelect={() => { setOpenActionMenuKey(null); if (hasTemplateId) openDeleteDialog(template); }}
                        variant="destructive"
                      >
                        {t('Delete')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <StepsStructureBar steps={template.steps} height={20} />
                <p className="g-small g-sub m-0 g-num">{formatWorkoutMeta(template.steps)}</p>
                <p className="g-small g-muted m-0 line-clamp-2 break-words">{template.notes || t('No notes')}</p>
                <div className="mt-auto flex min-w-0 flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    className="g-btn g-btn-accent"
                    disabled={!hasTemplateId}
                    aria-label={t('Schedule {name}', { name: template.name })}
                    onClick={() => { if (hasTemplateId) openSchedule(template); }}
                  >
                    <CalendarPlus aria-hidden="true" />
                    {t('Schedule')}
                  </button>
                  <button type="button" className="g-btn" onClick={() => openEdit(template)}>
                    {t('Edit')}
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
              <span className="g-h3">{t('New library workout')}</span>
            </button>
          </li>
        </ul>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-g-hair text-g-text sm:max-w-2xl lg:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{editing ? t('Edit library workout') : t('Create library workout')}</DialogTitle>
            <DialogDescription className="text-g-muted">
              {t('Library workouts are reusable. Editing them affects future uses only.')}
            </DialogDescription>
          </DialogHeader>

          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="flex min-w-0 flex-col gap-4">
              <label className="g-field">
                <span className="g-field-label">{t('Name')}</span>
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
              <RunAveragePace steps={form.steps} />
              <label className="g-field">
                <span className="g-field-label">{t('Notes')}</span>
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
              {t('Cancel')}
            </button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void saveTemplate()} disabled={saving}>
              {saving ? t('Saving...') : editing ? t('Save workout') : t('Save to Library')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ScheduleWorkoutDialog
        open={Boolean(scheduleTemplate)}
        onOpenChange={(open) => (!open ? setScheduleTemplate(null) : null)}
        source={scheduleTemplate ? scheduleSourceFromTemplate(scheduleTemplate) : null}
        athletes={athletes}
        groups={groups}
        initialAthleteId={preselectedAthlete?.athleteId}
      />

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Delete library workout?')}</DialogTitle>
            <DialogDescription className="text-g-muted">
              {t('This will permanently delete this workout from the library.')}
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
              {t('Cancel')}
            </button>
            <button
              type="button"
              className="g-btn border-missed/45 text-missed"
              onClick={() => deleteTarget ? void handleDelete(deleteTarget) : undefined}
              disabled={deleting || !deleteTarget}
            >
              {deleting ? t('Deleting...') : t('Delete workout')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
