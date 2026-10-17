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
  formatWorkoutMeta,
} from '../components/planning/WorkoutStructureBar';
import { filterAndSortLibrary, type LibrarySort } from '../components/planning/library-filters';
import {
  ALL_FOLDERS_ID,
  UNFILED_FOLDER_ID,
  WORKOUT_TYPE_LABELS,
  countByFolder,
  isSystemFolderId,
  typeForFolderChange,
} from '../components/planning/library-folders';
import { isWorkoutType } from '../components/planning/workout-code';
import { LibraryFolderRail } from '../components/planning/LibraryFolderRail';
import { WorkoutCodeChip } from '../components/planning/WorkoutCodeChip';
import {
  WorkoutBuilderDialog,
  folderSelectOptions,
} from '../components/planning/WorkoutBuilderDialog';
import {
  builderValueFromTemplate,
  emptyBuilderValue,
  resolveBuilderCode,
  toPlanSteps,
  validateBuilderValue,
  type WorkoutBuilderValue,
} from '../components/planning/workout-builder-state';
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
import { ScheduleWorkoutDialog } from '../components/planning/ScheduleWorkoutDialog';
import { TrainingPlansSection } from '../components/planning/TrainingPlansSection';
import { scheduleAthleteName, scheduleSourceFromTemplate } from '../components/planning/schedule-dialog-state';
import { findPreselectedAthlete, readAssignAthleteId, wantsNewLibraryWorkout } from '../components/planning/assign-athlete-link';
import { createClientId } from '../utils/clientId';
import {
  createWorkoutTemplate,
  createWorkoutTemplateFolder,
  deleteWorkoutTemplate,
  deleteWorkoutTemplateFolder,
  duplicateWorkoutTemplate,
  getPlanningAthletes,
  getPlanningGroups,
  getWorkoutTemplateFolders,
  getWorkoutTemplates,
  renameWorkoutTemplateFolder,
  updateWorkoutTemplate,
} from '../api/coach';
import type { Athlete, AthleteGroup, WorkoutTemplate, WorkoutTemplateFolder } from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { toApiError } from '../api/client';
import { formatAppDateTime } from '../utils/formatters';
import { createAsyncActionGate } from '../utils/asyncActionGate';
import { hasPersistedWorkoutId, workoutActionRowKey } from '../components/planning/workout-library-actions';
import { GLOSSARY } from '../copy/glossary';
import { t, tn } from '../i18n/i18n.ts';
import { AppSelect } from '../components/glass';

// The Library is where coaches build workouts and schedule them: Library → Schedule → done,
// without changing screens. Saving stays here and offers "Schedule now"; nothing makes a
// planned-workout copy (the server keeps its own snapshot when a Library workout is scheduled).
// Workouts are filed in folders (nine system folders by workout type, plus the coach's own).

const INPUT_CLASS = 'g-input h-11 text-base md:text-[13.5px]';

const librarySortOptions = (): ReadonlyArray<SegmentOption<LibrarySort>> => [
  { value: 'recent', label: t('Recent') },
  { value: 'az', label: t('A–Z') },
];

type LibraryTab = 'workouts' | 'plans';

const libraryTabOptions = (): ReadonlyArray<SegmentOption<LibraryTab>> => [
  { value: 'workouts', label: t('Workouts') },
  { value: 'plans', label: t('Plans') },
];

type FolderDialogState = { mode: 'create' } | { mode: 'rename'; folder: WorkoutTemplateFolder };

export function PlanningTemplates() {
  const location = useLocation();
  const navigate = useNavigate();
  const { clubId, coachEmail } = getPlanningSession();
  // ?tab=plans opens the multi-week plans; the Workouts tab is the default.
  const [tab, setTab] = useState<LibraryTab>(() => (new URLSearchParams(location.search).get('tab') === 'plans' ? 'plans' : 'workouts'));
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [folders, setFolders] = useState<WorkoutTemplateFolder[]>([]);
  const [selectedFolder, setSelectedFolder] = useState(ALL_FOLDERS_ID);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState<WorkoutTemplate | null>(null);
  const [form, setForm] = useState<WorkoutBuilderValue>(() => emptyBuilderValue());
  // Last saved workout: the confirmation with "Schedule now" stays until dismissed or used.
  const [savedTemplate, setSavedTemplate] = useState<WorkoutTemplate | null>(null);
  const [scheduleTemplate, setScheduleTemplate] = useState<WorkoutTemplate | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WorkoutTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [openActionMenuKey, setOpenActionMenuKey] = useState<string | null>(null);
  const [folderDialog, setFolderDialog] = useState<FolderDialogState | null>(null);
  const [folderName, setFolderName] = useState('');
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderError, setFolderError] = useState('');
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<WorkoutTemplateFolder | null>(null);
  const [moveTarget, setMoveTarget] = useState<WorkoutTemplate | null>(null);
  const [moveFolderId, setMoveFolderId] = useState('');
  const [moving, setMoving] = useState(false);
  const saveGateRef = useRef(createAsyncActionGate());
  const folderGateRef = useRef(createAsyncActionGate());
  const moveGateRef = useRef(createAsyncActionGate());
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

  // Custom folders load beside the list; without them the system folders still work.
  const loadFolders = useCallback(async () => {
    try {
      const response = await getWorkoutTemplateFolders(clubId);
      setFolders(response.items ?? []);
    } catch {
      setFolders([]);
    }
  }, [clubId]);

  useEffect(() => {
    void loadTemplates();
    void loadFolders();
  }, [loadTemplates, loadFolders]);

  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [templates],
  );
  const customFolderIds = useMemo(() => new Set(folders.map((folder) => folder.folderId)), [folders]);
  const folderCounts = useMemo(() => countByFolder(sortedTemplates, customFolderIds), [sortedTemplates, customFolderIds]);
  // A deleted folder that was open falls back to "All".
  const activeFolder = selectedFolder === ALL_FOLDERS_ID || selectedFolder === UNFILED_FOLDER_ID
    || isSystemFolderId(selectedFolder) || customFolderIds.has(selectedFolder)
    ? selectedFolder
    : ALL_FOLDERS_ID;
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<LibrarySort>('recent');
  const visibleTemplates = useMemo(
    () => filterAndSortLibrary(sortedTemplates, query, sort, { folderId: activeFolder, customFolderIds }),
    [activeFolder, customFolderIds, query, sort, sortedTemplates],
  );

  const openCreate = () => {
    setEditing(null);
    createRequestIdRef.current = createClientId();
    setForm(emptyBuilderValue(activeFolder === ALL_FOLDERS_ID || activeFolder === UNFILED_FOLDER_ID ? '' : activeFolder));
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (template: WorkoutTemplate) => {
    setEditing(template);
    setForm(builderValueFromTemplate(template));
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

      const invalid = validateBuilderValue(form);
      if (invalid) {
        throw new Error(invalid);
      }

      const payload = {
        clubId,
        coachEmail,
        name: form.name.trim(),
        notes: form.notes.trim(),
        description: form.description.trim(),
        workoutType: form.workoutType,
        code: resolveBuilderCode(form),
        folderId: form.folderId,
        steps: toPlanSteps(form.steps),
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

      // Ensure duplicated library workouts do not reuse source step keys. The server copies folder,
      // type, code and description; they are sent back unchanged.
      const duplicatedCopy = await updateWorkoutTemplate(duplicated.templateId, {
        clubId,
        coachEmail,
        name: duplicated.name,
        notes: duplicated.notes,
        description: duplicated.description ?? '',
        workoutType: duplicated.workoutType ?? '',
        code: duplicated.code ?? '',
        folderId: duplicated.folderId ?? '',
        steps: toPlanSteps(duplicated.steps),
      });

      setSuccess(t('Workout duplicated. Make your changes, then save.'));
      await loadTemplates();
      setEditing(duplicatedCopy);
      setForm(builderValueFromTemplate(duplicatedCopy));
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

  const openFolderDialog = (state: FolderDialogState) => {
    setFolderDialog(state);
    setFolderName(state.mode === 'rename' ? state.folder.name : '');
    setFolderError('');
  };

  const saveFolder = async () => folderGateRef.current.run(async () => {
    if (!folderDialog) return;
    const name = folderName.trim();
    if (!name) {
      setFolderError(t('Folder name is required.'));
      return;
    }
    try {
      setFolderBusy(true);
      setFolderError('');
      if (folderDialog.mode === 'create') {
        const created = await createWorkoutTemplateFolder({ clubId, coachEmail, name });
        await loadFolders();
        setSelectedFolder(created.folderId);
      } else {
        await renameWorkoutTemplateFolder(folderDialog.folder.folderId, { clubId, coachEmail, name });
        await loadFolders();
      }
      setFolderDialog(null);
    } catch (err) {
      setFolderError(toApiError(err).message);
    } finally {
      setFolderBusy(false);
    }
  });

  const confirmDeleteFolder = async () => folderGateRef.current.run(async () => {
    if (!deleteFolderTarget) return;
    try {
      setFolderBusy(true);
      setError('');
      const result = await deleteWorkoutTemplateFolder(clubId, coachEmail, deleteFolderTarget.folderId);
      setDeleteFolderTarget(null);
      setSelectedFolder(ALL_FOLDERS_ID);
      setSuccess(result.movedTemplateCount > 0
        ? tn(result.movedTemplateCount, 'Folder deleted. {count} workout moved to "No folder".', 'Folder deleted. {count} workouts moved to "No folder".')
        : t('Folder deleted.'));
      await Promise.all([loadFolders(), loadTemplates()]);
    } catch (err) {
      setDeleteFolderTarget(null);
      setError(toApiError(err).message);
    } finally {
      setFolderBusy(false);
    }
  });

  const openMove = (template: WorkoutTemplate) => {
    setMoveTarget(template);
    setMoveFolderId(template.folderId && (isSystemFolderId(template.folderId) || customFolderIds.has(template.folderId)) ? template.folderId : '');
  };

  const saveMove = async () => moveGateRef.current.run(async () => {
    if (!moveTarget) return;
    try {
      setMoving(true);
      setError('');
      const typeAfterMove = typeForFolderChange(moveFolderId, moveTarget.workoutType ?? '');
      await updateWorkoutTemplate(moveTarget.templateId, {
        clubId,
        coachEmail,
        name: moveTarget.name,
        notes: moveTarget.notes,
        description: moveTarget.description ?? '',
        workoutType: typeAfterMove,
        code: moveTarget.code ?? '',
        folderId: moveFolderId,
        steps: toPlanSteps(moveTarget.steps),
      });
      setMoveTarget(null);
      setSuccess(t('Workout moved.'));
      await loadTemplates();
    } catch (err) {
      setError(toApiError(err).message);
      setMoveTarget(null);
    } finally {
      setMoving(false);
    }
  });

  const headerActions = (
    <>
      <button type="button" className="g-btn" onClick={() => { void loadTemplates(); void loadFolders(); }}>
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

      <SegmentedControl
        ariaLabel={t('Library sections')}
        value={tab}
        onChange={setTab}
        options={libraryTabOptions()}
        className="g-seg-touch self-start"
      />

      {tab === 'plans' ? (
        <TrainingPlansSection
          templates={templates}
          folders={folders}
          athletes={athletes}
          groups={groups}
          onOpenWorkouts={() => setTab('workouts')}
        />
      ) : (
        <>
      <LibraryFolderRail
        folders={folders}
        counts={folderCounts}
        selected={activeFolder}
        onSelect={setSelectedFolder}
        onCreate={() => openFolderDialog({ mode: 'create' })}
        onRename={(folder) => openFolderDialog({ mode: 'rename', folder })}
        onDelete={setDeleteFolderTarget}
      />

      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
        <label className="g-search min-w-0 flex-1">
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t('Search library workouts')}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('Search name, code or description')}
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
          title={query.trim() ? t('No workouts match your search.') : t('No workouts in this folder yet.')}
          action={query.trim()
            ? <button type="button" className="g-btn" onClick={() => setQuery('')}>{t('Clear search')}</button>
            : <button type="button" className="g-btn g-btn-accent" onClick={openCreate}>{t('Create workout')}</button>}
        />
      ) : (
        <ul className="m-0 grid min-w-0 list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:gap-4 xl:grid-cols-4">
          {visibleTemplates.map((template, index) => {
            const rowKey = workoutActionRowKey('template', template.templateId, template.createdAt, index);
            const hasTemplateId = hasPersistedWorkoutId(template.templateId);
            const typeLabel = isWorkoutType(template.workoutType) ? t(WORKOUT_TYPE_LABELS[template.workoutType]) : '';
            return (
              <li key={rowKey} className="g-card g-glass flex min-w-0 flex-col gap-3 p-[18px] lg:p-5">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <span className="g-small g-muted g-num"><bdi>v{template.version}</bdi> · {t('updated {date}', { date: formatAppDateTime(template.updatedAt) })}</span>
                    <h2 className="g-h3 m-0 break-words">{template.name}</h2>
                    {template.code || typeLabel ? (
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <WorkoutCodeChip code={template.code} />
                        {typeLabel ? <span className="g-small g-muted">{typeLabel}</span> : null}
                      </div>
                    ) : null}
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
                        onSelect={() => { setOpenActionMenuKey(null); if (hasTemplateId) openMove(template); }}
                      >
                        {t('Move to folder')}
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
                <p className="g-small g-muted m-0 line-clamp-2 break-words">{template.description || template.notes || t('No notes')}</p>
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
        </>
      )}

      <WorkoutBuilderDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editing ? t('Edit library workout') : t('Create library workout')}
        subtitle={t('Library workouts are reusable. Editing them affects future uses only.')}
        value={form}
        onChange={setForm}
        customFolders={folders}
        showFolder
        error={formError}
        saving={saving}
        saveLabel={editing ? t('Save workout') : t('Save to Library')}
        onSave={() => void saveTemplate()}
      />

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

      <Dialog open={Boolean(folderDialog)} onOpenChange={(open) => (!open ? setFolderDialog(null) : null)}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{folderDialog?.mode === 'rename' ? t('Rename folder') : t('New folder')}</DialogTitle>
            <DialogDescription className="text-g-muted">
              {t('Folders help you find workouts fast. The default folders by workout type are always there.')}
            </DialogDescription>
          </DialogHeader>
          <label className="g-field">
            <span className="g-field-label">{t('Folder name')}</span>
            <input
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              maxLength={60}
              className={INPUT_CLASS}
              autoFocus
            />
          </label>
          {folderError ? <PlanningNotice tone="error">{folderError}</PlanningNotice> : null}
          <DialogFooter className="gap-2">
            <button type="button" className="g-btn" onClick={() => setFolderDialog(null)}>{t('Cancel')}</button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void saveFolder()} disabled={folderBusy}>
              {folderBusy ? t('Saving...') : folderDialog?.mode === 'rename' ? t('Rename folder') : t('Create folder')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteFolderTarget)} onOpenChange={(open) => (!open ? setDeleteFolderTarget(null) : null)}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Delete folder?')}</DialogTitle>
            <DialogDescription className="text-g-muted">
              {t('The workouts in “{name}” are not deleted; they move to "No folder".', { name: deleteFolderTarget?.name ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button type="button" className="g-btn" onClick={() => setDeleteFolderTarget(null)}>{t('Cancel')}</button>
            <button
              type="button"
              className="g-btn border-missed/45 text-missed"
              onClick={() => void confirmDeleteFolder()}
              disabled={folderBusy}
            >
              {folderBusy ? t('Deleting...') : t('Delete folder')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(moveTarget)} onOpenChange={(open) => (!open ? setMoveTarget(null) : null)}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Move to folder')}</DialogTitle>
            <DialogDescription className="text-g-muted break-words">{moveTarget?.name ?? ''}</DialogDescription>
          </DialogHeader>
          <label className="g-field" htmlFor="move-folder">
            <span className="g-field-label">{t('Folder')}</span>
            <AppSelect
              id="move-folder"
              value={moveFolderId}
              onChange={(selectedValue) => setMoveFolderId(selectedValue)}
            >
              <option value="">{t('No folder')}</option>
              {folderSelectOptions(folders).map((option) => (
                <option key={option.id} value={option.id}>
                  {option.kind === 'system' ? t(option.label) : option.label}
                </option>
              ))}
            </AppSelect>
          </label>
          <DialogFooter className="gap-2">
            <button type="button" className="g-btn" onClick={() => setMoveTarget(null)}>{t('Cancel')}</button>
            <button type="button" className="g-btn g-btn-accent" onClick={() => void saveMove()} disabled={moving}>
              {moving ? t('Saving...') : t('Move')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
