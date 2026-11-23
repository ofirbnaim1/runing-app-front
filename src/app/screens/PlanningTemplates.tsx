import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { CalendarPlus, FolderTree, Info, MoreHorizontal, Plus, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import {
  GlassLoadingState,
  PageHeader,
  SegmentedControl,
  type SegmentOption,
} from '../components/glass';
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import { PlanningNotice } from '../components/planning/WorkoutStructureBar';
import {
  WORKOUT_TYPE_LABELS,
  countByFolder,
} from '../components/planning/library-folders';
import { findDuplicateTemplateName } from '../components/planning/library-name-check';
import { LibraryGuide } from '../components/planning/LibraryGuide';
import { LibraryFoldersSheet } from '../components/planning/LibraryFoldersSheet';
import { LegacyPlannedSection } from '../components/planning/LegacyPlannedSection';
import { TypePrefixesSheet } from '../components/planning/TypePrefixesSheet';
import {
  applyStoredTypeSettings,
  saveTypeSettings,
  type WorkoutTypeSettings,
} from '../components/planning/workout-type-settings';
import { liveWorkoutCode, normalizeWorkoutType } from '../components/planning/workout-code';
import {
  WorkoutBuilderDialog,
  folderSelectOptions,
} from '../components/planning/WorkoutBuilderDialog';
import {
  builderValueFromTemplate,
  emptyBuilderValue,
  resolveBuilderCode,
  resolveBuilderName,
  toPlanSteps,
  validateBuilderValue,
  type WorkoutBuilderValue,
} from '../components/planning/workout-builder-state';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { TrainingPlansSection } from '../components/planning/TrainingPlansSection';
import { scheduleAthleteName } from '../components/planning/athlete-name';
import { paceAthletesFrom } from '../components/planning/builder-pace-preview';
import { countLibraryCleanup, LibraryCleanupSheet } from '../components/planning/LibraryCleanupSheet';
import { LibraryOrganizeSheet } from '../components/planning/LibraryOrganizeSheet';
import { planLibraryOrganize, type OrganizeRow } from '../components/planning/library-organize';
import { assignPathFromLibrary, findPreselectedAthlete, readAssignAthleteId, readAssignDate, readLibraryAction, wantsNewLibraryWorkout } from '../components/planning/assign-athlete-link';
import { LibraryRailBrowser, type RailSource } from '../components/planning/LibraryRailBrowser';
import { useIsDesktopShell } from '../components/shell/ShellSlots';
import { formatDayLabel } from '../components/planning/schedule-weeks';
import { readLibraryDraft, writeLibraryDraft } from '../components/planning/library-draft';
import { referencePace } from '../components/coach-board/assign-flow';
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
import { GLOSSARY } from '../copy/glossary';
import { t, tn } from '../i18n/i18n.ts';
import { AppSelect } from '../components/glass';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../components/ui/dropdown-menu';
import { BottomSheet } from '../components/ui/bottom-sheet';
import { ProposalWorkoutPeek } from '../components/coach-board/ProposalWorkoutPeek';

// The Library is where coaches build workouts and schedule them: Library → Schedule → done,
// without changing screens. Saving stays here and offers "Schedule now"; nothing makes a
// planned-workout copy (the server keeps its own snapshot when a Library workout is scheduled).
// Workouts are filed in the coach's own folders (created, renamed and deleted here); nothing is built in.

const INPUT_CLASS = 'g-input h-11 text-base';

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
  const phone = !useIsDesktopShell();
  // Phone toolbar: tabs, search, refresh, guide and + in one row; the rail list reads the search and starts the new workout.
  const [railQuery, setRailQuery] = useState('');
  const [railSearchOpen, setRailSearchOpen] = useState(false);
  const railNewRef = useRef<(() => void) | null>(null);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const paceAthletes = useMemo(() => paceAthletesFrom(athletes, scheduleAthleteName), [athletes]);
  const familyAthletes = useMemo(() => paceAthletes.map((athlete) => ({ pace: athlete.context })), [paceAthletes]);
  const familyReference = useMemo(() => referencePace(familyAthletes), [familyAthletes]);
  const familyPaces = useMemo(() => paceAthletes.map((athlete) => athlete.context), [paceAthletes]);
  const [groups, setGroups] = useState<AthleteGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  // Computer: the workout under a quick look (structure and parts) before it is assigned or edited.
  const [quickLook, setQuickLook] = useState<RailSource | null>(null);
  const assignFromLibrary = (source: RailSource) => navigate(assignPathFromLibrary(location.search, source.template
    ? { templateId: source.template.templateId }
    : source.base ? { cellKey: source.base.cell.key } : { newType: source.type }));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState<WorkoutTemplate | null>(null);
  const [form, setForm] = useState<WorkoutBuilderValue>(() => emptyBuilderValue());
  // Last saved workout: the confirmation with "Schedule now" stays until dismissed or used.
  const [savedTemplate, setSavedTemplate] = useState<WorkoutTemplate | null>(null);
  // A save is held here while the coach decides whether a second workout with the same name is intended.
  const [duplicateName, setDuplicateName] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WorkoutTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  // The coach's own type prefixes and the types they offer (this browser).
  const [typeSettings, setTypeSettings] = useState<WorkoutTypeSettings>(() => applyStoredTypeSettings());
  const [prefixesOpen, setPrefixesOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [organizeOpen, setOrganizeOpen] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [foldersOpen, setFoldersOpen] = useState(false);
  // The folders sheet closes while a folder dialog is open and comes back after it (back = one step).
  const [foldersBack, setFoldersBack] = useState(false);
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

  // Folders load beside the list; until they arrive every workout shows under "All" / "No folder".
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

  const customFolderIds = useMemo(() => new Set(folders.map((folder) => folder.folderId)), [folders]);
  const cleanupCount = useMemo(() => countLibraryCleanup(templates), [templates]);
  const organizeCount = useMemo(() => planLibraryOrganize(templates, folders, (type) => t(WORKOUT_TYPE_LABELS[type])).length, [templates, folders]);
  const folderCounts = useMemo(() => countByFolder(templates, customFolderIds), [templates, customFolderIds]);
  const saveTypeSetup = (next: WorkoutTypeSettings) => {
    saveTypeSettings(next);
    setTypeSettings(next);
  };

  const openCreate = () => {
    setEditing(null);
    createRequestIdRef.current = createClientId();
    setForm(emptyBuilderValue());
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (template: WorkoutTemplate) => {
    setEditing(template);
    setForm(builderValueFromTemplate(template));
    setFormError('');
    setFormOpen(true);
  };

  // The full editor left open (the assign flow, another tab, back): it opens again as the coach left it, until saved or closed.
  const editorRestore = useRef(readLibraryDraft(coachEmail).editor ?? null);
  useEffect(() => {
    const draft = editorRestore.current;
    if (!draft) return;
    const template = draft.templateId ? templates.find((item) => item.templateId === draft.templateId) : null;
    if (draft.templateId && !template) {
      if (!loading && templates.length > 0) editorRestore.current = null;
      return;
    }
    editorRestore.current = null;
    setEditing(template ?? null);
    setForm(draft.form);
    setFormError('');
    setFormOpen(true);
  }, [loading, templates]);
  useEffect(() => {
    if (editorRestore.current) return;
    writeLibraryDraft(coachEmail, { editor: formOpen ? { templateId: editing?.templateId ?? null, form } : null });
  }, [coachEmail, editing, form, formOpen]);

  // "New workout" from the planning hub lands here with the builder open.
  useEffect(() => {
    if (!wantsNewLibraryWorkout(location.state)) return;
    openCreate();
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  // "Edit" / "Duplicate" / "Move" / "Delete" on a board Library row: once the workouts are loaded, act on that one.
  useEffect(() => {
    const action = readLibraryAction(location.state);
    if (!action) return;
    const template = templates.find((item) => item.templateId === action.templateId);
    if (!template) return;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    if (action.kind === 'edit') openEdit(template);
    else if (action.kind === 'move') openMove(template);
    else if (action.kind === 'delete') openDeleteDialog(template);
    else void handleDuplicate(template.templateId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, templates]);

  // "שיבוץ" on a workout: the one assign flow, at עריכה, with the athlete and day this screen was opened for.
  const openSchedule = (template: WorkoutTemplate) => {
    setSavedTemplate(null);
    navigate(assignPathFromLibrary(location.search, { templateId: template.templateId }));
  };

  const familyTemplates = useMemo(() => templates.filter((template) => template.status !== 'archived'), [templates]);

  // A new workout with no folder chosen is filed in the folder of its type, created on first use.
  const typeFolderIdFor = async (workoutType: string) => {
    const type = normalizeWorkoutType(workoutType);
    if (!type || type === 'other') return '';
    const name = t(WORKOUT_TYPE_LABELS[type]);
    const existing = folders.find((folder) => folder.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (existing) return existing.folderId;
    try {
      return (await createWorkoutTemplateFolder({ clubId, coachEmail, name })).folderId;
    } catch {
      return '';
    }
  };

  const saveTemplate = async (allowDuplicateName = false) => saveGateRef.current.run(async () => {
    try {
      setSaving(true);
      setFormError('');
      setError('');
      setSuccess('');

      const invalid = validateBuilderValue(form);
      if (invalid) {
        throw new Error(invalid);
      }

      const resolvedName = resolveBuilderName(form);
      if (!allowDuplicateName && findDuplicateTemplateName(resolvedName, templates, editing?.templateId)) {
        setDuplicateName(resolvedName);
        return;
      }

      const payload = {
        clubId,
        coachEmail,
        name: resolvedName,
        notes: form.notes.trim(),
        description: form.description.trim(),
        workoutType: form.workoutType,
        code: resolveBuilderCode(form),
        folderId: form.folderId || (editing ? '' : await typeFolderIdFor(form.workoutType)),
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
        name: `${duplicated.name} ${t('(copy)')}`,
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
    if (foldersOpen) { setFoldersOpen(false); setFoldersBack(true); }
    setFolderDialog(state);
    setFolderName(state.mode === 'rename' ? state.folder.name : '');
    setFolderError('');
  };

  // Organize the Library: create the missing type folders once, then save each chosen workout in turn.
  const applyOrganize = async (rows: OrganizeRow[]) => {
    try {
      setOrganizing(true);
      setError('');
      const folderIds = new Map<string, string>();
      let failed = 0;
      for (const row of rows) {
        let folderId = row.folderId;
        if (row.folderName && !folderId) {
          folderId = folderIds.get(row.folderName) ?? '';
          if (!folderId) {
            folderId = (await createWorkoutTemplateFolder({ clubId, coachEmail, name: row.folderName })).folderId;
            folderIds.set(row.folderName, folderId);
          }
        }
        try {
          await updateWorkoutTemplate(row.template.templateId, {
            clubId,
            coachEmail,
            name: row.name,
            notes: row.template.notes,
            description: row.template.description ?? '',
            workoutType: row.type,
            code: row.code,
            folderId,
            steps: toPlanSteps(row.template.steps),
          });
        } catch {
          failed += 1;
        }
      }
      await Promise.all([loadFolders(), loadTemplates()]);
      setOrganizeOpen(false);
      if (failed > 0) setError(tn(failed, '{count} workout was not saved. Try again.', '{count} workouts were not saved. Try again.'));
      else setSuccess(tn(rows.length, '{count} workout organized.', '{count} workouts organized.'));
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setOrganizing(false);
    }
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
        await createWorkoutTemplateFolder({ clubId, coachEmail, name });
        await loadFolders();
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

  const askDeleteFolder = (folder: WorkoutTemplateFolder) => {
    if (foldersOpen) { setFoldersOpen(false); setFoldersBack(true); }
    setDeleteFolderTarget(folder);
  };

  useEffect(() => {
    if (foldersBack && !folderDialog && !deleteFolderTarget) {
      setFoldersBack(false);
      setFoldersOpen(true);
    }
  }, [foldersBack, folderDialog, deleteFolderTarget]);

  const openMove = (template: WorkoutTemplate) => {
    setMoveTarget(template);
    setMoveFolderId(template.folderId && customFolderIds.has(template.folderId) ? template.folderId : '');
  };

  const saveMove = async () => moveGateRef.current.run(async () => {
    if (!moveTarget) return;
    try {
      setMoving(true);
      setError('');
      await updateWorkoutTemplate(moveTarget.templateId, {
        clubId,
        coachEmail,
        name: moveTarget.name,
        notes: moveTarget.notes,
        description: moveTarget.description ?? '',
        workoutType: moveTarget.workoutType ?? '',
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

  const guideButton = (
    <button
      type="button"
      className="g-icon-btn"
      title={t('Open the Library guide')}
      aria-label={t('Open the Library guide')}
      data-testid="library-guide-button"
      onClick={() => setGuideOpen(true)}
    >
      <Info aria-hidden="true" />
    </button>
  );
  const tidyButtons = (
    <>
      {organizeCount > 0 ? (
        <button
          type="button"
          className="g-btn g-btn-sm"
          title={t('Organize the Library')}
          data-testid="library-organize-button"
          onClick={() => setOrganizeOpen(true)}
        >
          <FolderTree aria-hidden="true" />
          {t('Organize ({count})', { count: organizeCount })}
        </button>
      ) : null}
      {cleanupCount > 0 ? (
        <button
          type="button"
          className="g-btn g-btn-sm"
          title={t('Clean up the Library')}
          data-testid="library-cleanup-button"
          onClick={() => setCleanupOpen(true)}
        >
          <Sparkles aria-hidden="true" />
          {t('Clean up ({count})', { count: cleanupCount })}
        </button>
      ) : null}
    </>
  );
  const refreshButton = (
    <button
      type="button"
      className="g-icon-btn"
      title={t('Refresh')}
      aria-label={t('Refresh')}
      onClick={() => { void loadTemplates(); void loadFolders(); }}
    >
      <RefreshCw aria-hidden="true" />
    </button>
  );
  // The Library's ⋯: folders and the type prefixes (the same menu on the phone toolbar and the computer's header).
  const libraryMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="g-icon-btn" title={t('More actions')} aria-label={t('Library menu')} data-testid="library-menu">
          <MoreHorizontal aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="z-[60] w-48">
        <DropdownMenuItem onSelect={() => setFoldersOpen(true)} data-testid="library-menu-folders">{t('Folders')}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setPrefixesOpen(true)} data-testid="library-menu-prefixes">{t('Prefixes by type')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const railTools = tab === 'workouts';
  // Computer (2026-11-23 redesign): "New workout" closes the title row's actions.
  const topNewButton = !phone && railTools ? (
    <button type="button" className="g-btn g-btn-accent" onClick={() => railNewRef.current?.()} data-testid="library-new-workout">
      <Plus aria-hidden="true" />
      {t('New workout')}
    </button>
  ) : null;
  const headerActions = <>{guideButton}{tidyButtons}{refreshButton}{libraryMenu}{topNewButton}</>;
  const phoneToolbar = (
    <>
      <div className="g-lib-tools" data-testid="library-phone-toolbar">
        <SegmentedControl ariaLabel={t('Library sections')} value={tab} onChange={setTab} options={libraryTabOptions()} />
        {railTools ? (
          <button
            type="button"
            className="g-icon-btn"
            aria-label={t('Search library workouts')}
            aria-pressed={railSearchOpen}
            onClick={() => { if (railSearchOpen) setRailQuery(''); setRailSearchOpen(!railSearchOpen); }}
          >
            <Search aria-hidden="true" />
          </button>
        ) : null}
        {refreshButton}
        {guideButton}
        {railTools ? (
          <button type="button" className="g-icon-btn g-icon-btn-accent" aria-label={t('New workout')} title={t('New workout')} onClick={() => railNewRef.current?.()} data-testid="library-new-workout">
            <Plus aria-hidden="true" />
          </button>
        ) : null}
        {tidyButtons}
        {libraryMenu}
      </div>
      {railTools && railSearchOpen ? (
        <label className="g-search min-w-0">
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t('Search library workouts')}</span>
          <input type="text" enterKeyHint="search" value={railQuery} onChange={(event) => setRailQuery(event.target.value)} placeholder={t('Search name, code or description')} className="text-base" autoFocus />
          <button type="button" className="g-rl-x" aria-label={t('Clear search')} onClick={() => { setRailQuery(''); setRailSearchOpen(false); }}><X aria-hidden="true" /></button>
        </label>
      ) : null}
    </>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pb-8 pt-4 text-g-text lg:p-0">
      <ShellTopbarActions>{headerActions}</ShellTopbarActions>
      <PageHeader
        title={t(GLOSSARY.library)}
        actions={phone ? undefined : <div className="flex flex-wrap gap-2.5 lg:hidden">{headerActions}</div>}
      />

      {preselectedAthlete ? (
        <PlanningNotice tone="info">
          {readAssignDate(location.search)
            ? t('Choose a workout for {name} · {day}', { name: scheduleAthleteName(preselectedAthlete), day: formatDayLabel(readAssignDate(location.search)) })
            : t('Choose a workout to schedule for {name}.', { name: scheduleAthleteName(preselectedAthlete) })}
        </PlanningNotice>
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

      {phone ? phoneToolbar : (
        <SegmentedControl
          ariaLabel={t('Library sections')}
          value={tab}
          onChange={setTab}
          options={libraryTabOptions()}
          className="g-seg-touch g-page-tabs self-start"
        />
      )}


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
          {loading && templates.length === 0 ? (
            <GlassLoadingState label={t('Loading library workouts...')} />
          ) : (
            <LibraryRailBrowser
              templates={templates}
              folders={folders}
              phone={phone}
              pace={familyReference}
              kmPaces={familyPaces}
              query={phone ? railQuery : undefined}
              newRef={railNewRef}
              hideNew={!phone}
              onPick={(source) => {
                // A blank "new workout" has nothing to look at; it opens the flow as before.
                if (!phone && !source.blank && source.steps.length > 0) { setQuickLook(source); return; }
                assignFromLibrary(source);
              }}
              onEdit={openEdit}
              rowActions={{
                onDuplicate: (template) => void handleDuplicate(template.templateId),
                onMove: openMove,
                onDelete: openDeleteDialog,
              }}
            />
          )}
          <LegacyPlannedSection
            clubId={clubId}
            coachEmail={coachEmail}
            onSavedToLibrary={(name) => {
              setSuccess(t('Saved “{name}” to your Library.', { name }));
              void loadTemplates();
            }}
          />
        </>
      )}

      <BottomSheet
        side
        open={Boolean(quickLook)}
        onOpenChange={(open) => { if (!open) setQuickLook(null); }}
        title={quickLook?.title ?? ''}
        description={quickLook?.template?.description?.trim() || undefined}
        data-testid="library-quick-look"
        footer={quickLook ? (
          <div className="flex min-w-0 flex-wrap gap-2">
            <button
              type="button"
              className="g-btn g-btn-accent"
              data-testid="library-quick-look-assign"
              onClick={() => assignFromLibrary(quickLook)}
            >
              {t('Schedule workout')}
            </button>
            {quickLook.template ? (
              <button
                type="button"
                className="g-btn"
                data-testid="library-quick-look-edit"
                onClick={() => { const template = quickLook.template; setQuickLook(null); if (template) openEdit(template); }}
              >
                {t('Edit')}
              </button>
            ) : null}
          </div>
        ) : undefined}
      >
        {quickLook ? <ProposalWorkoutPeek steps={quickLook.steps} pace={familyReference} athleteId="library" name={quickLook.title} /> : null}
      </BottomSheet>

      <LibraryGuide open={guideOpen} onOpenChange={setGuideOpen} />
      <LibraryCleanupSheet
        open={cleanupOpen}
        onOpenChange={setCleanupOpen}
        templates={templates}
        onEdit={(template) => { setCleanupOpen(false); openEdit(template); }}
        onDelete={(template) => { setCleanupOpen(false); openDeleteDialog(template); }}
      />
      <LibraryOrganizeSheet
        open={organizeOpen}
        onOpenChange={(next) => { if (!organizing) setOrganizeOpen(next); }}
        templates={templates}
        folders={folders}
        applying={organizing}
        onApply={(rows) => void applyOrganize(rows)}
      />
      <LibraryFoldersSheet
        open={foldersOpen}
        onOpenChange={setFoldersOpen}
        folders={folders}
        counts={folderCounts}
        onCreate={() => openFolderDialog({ mode: 'create' })}
        onRename={(folder) => openFolderDialog({ mode: 'rename', folder })}
        onDelete={askDeleteFolder}
      />
      <TypePrefixesSheet open={prefixesOpen} onOpenChange={setPrefixesOpen} settings={typeSettings} onSave={saveTypeSetup} />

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
        paceAthletes={paceAthletes}
        coachTips={editing?.coachTips}
        findDuplicate={(code) => familyTemplates.find((template) => template.id !== editing?.id && liveWorkoutCode(template) === code)?.name ?? null}
      />

      <BottomSheet
        open={Boolean(duplicateName)}
        onOpenChange={(open) => { if (!open) setDuplicateName(''); }}
        title={t('A workout with this name already exists')}
        description={t('“{name}” is already in your Library. Save another workout with the same name?', { name: duplicateName })}
        size="sm"
        data-testid="library-duplicate-name"
        footer={(
          <>
            <button type="button" className="g-btn" onClick={() => setDuplicateName('')}>{t('Go back')}</button>
            <button
              type="button"
              className="g-btn g-btn-accent"
              onClick={() => {
                setDuplicateName('');
                void saveTemplate(true);
              }}
            >
              {t('Save anyway')}
            </button>
          </>
        )}
      />

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-md">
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
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{folderDialog?.mode === 'rename' ? t('Rename folder') : t('New folder')}</DialogTitle>
            <DialogDescription className="text-g-muted">
              {t('Folders help you find workouts fast. Name them any way you like; you can rename them at any time.')}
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
        <DialogContent className="sm:max-w-md">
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
        <DialogContent className="sm:max-w-md">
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
                  {option.label}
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
