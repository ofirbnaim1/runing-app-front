import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { CalendarPlus, FolderTree, Info, Library, Plus, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import {
  GlassEmptyState,
  GlassLoadingState,
  PageHeader,
  SegmentedControl,
  type SegmentOption,
} from '../components/glass';
import { ShellTopbarActions } from '../components/shell/ShellSlots';
import { PlanningNotice } from '../components/planning/WorkoutStructureBar';
import { filterAndSortLibrary, type LibrarySort } from '../components/planning/library-filters';
import {
  ALL_FOLDERS_ID,
  UNFILED_FOLDER_ID,
  WORKOUT_TYPE_LABELS,
  countByFolder,
} from '../components/planning/library-folders';
import { findDuplicateTemplateName } from '../components/planning/library-name-check';
import { LibraryGuide } from '../components/planning/LibraryGuide';
import { LibraryFolderRail } from '../components/planning/LibraryFolderRail';
import { ALL_TYPES, LibraryRaceChips, LibraryTypeChips } from '../components/planning/LibraryTypeChips';
import { raceTagOfCode, type RaceTag } from '../components/planning/workout-code-reading';
import { LibraryWorkoutCard } from '../components/planning/LibraryWorkoutCard';
import { LegacyPlannedSection } from '../components/planning/LegacyPlannedSection';
import { TypePrefixesSheet } from '../components/planning/TypePrefixesSheet';
import {
  applyStoredTypeSettings,
  countByType,
  saveTypeSettings,
  templateWorkoutType,
  visibleWorkoutTypes,
  type WorkoutTypeSettings,
} from '../components/planning/workout-type-settings';
import { liveWorkoutCode, normalizeWorkoutType, type WorkoutTypeValue } from '../components/planning/workout-code';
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
import { ScheduleWorkoutDialog } from '../components/planning/ScheduleWorkoutDialog';
import { TrainingPlansSection } from '../components/planning/TrainingPlansSection';
import { scheduleAthleteName, scheduleSourceFromTemplate } from '../components/planning/schedule-dialog-state';
import { paceAthletesFrom } from '../components/planning/builder-pace-preview';
import { countLibraryCleanup, LibraryCleanupSheet } from '../components/planning/LibraryCleanupSheet';
import { LibraryOrganizeSheet } from '../components/planning/LibraryOrganizeSheet';
import { planLibraryOrganize, type OrganizeRow } from '../components/planning/library-organize';
import { assignPathFromLibrary, findPreselectedAthlete, readAssignAthleteId, readAssignDate, readLibraryAction, wantsNewLibraryWorkout } from '../components/planning/assign-athlete-link';
import { EMPTY_SELECTION, FamilyBrowser, type BrowserSelection } from '../components/planning/FamilyBrowser';
import { LibraryRailBrowser, type RailDraft } from '../components/planning/LibraryRailBrowser';
import { describeWorkout } from '../components/planning/workout-description';
import { stepsToBlocks } from '../components/planning/workout-blocks';
import { useIsDesktopShell } from '../components/shell/ShellSlots';
import { formatDayLabel } from '../components/planning/schedule-weeks';
import { readLibraryDraft, writeLibraryDraft } from '../components/planning/library-draft';
import type { CellChoice } from '../components/planning/FamilyMatrixPane';
import { useLibraryPrefs } from '../components/coach-board/useLibraryPrefs';
import { referencePace } from '../components/coach-board/assign-flow';
import { templateUsage, type ScheduledHistoryItem } from '../components/coach-board/assign-families';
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
  getWorkoutTemplatesLastScheduled,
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
import { BottomSheet } from '../components/ui/bottom-sheet';

// The Library is where coaches build workouts and schedule them: Library → Schedule → done,
// without changing screens. Saving stays here and offers "Schedule now"; nothing makes a
// planned-workout copy (the server keeps its own snapshot when a Library workout is scheduled).
// Workouts are filed in the coach's own folders (created, renamed and deleted here); nothing is built in.

const INPUT_CLASS = 'g-input h-11 text-base';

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

// The type rail is how the Library is browsed; ?view=families and ?view=folders keep the older views reachable.
type LibraryView = 'rail' | 'families' | 'folders';


export function PlanningTemplates() {
  const location = useLocation();
  const navigate = useNavigate();
  const { clubId, coachEmail } = getPlanningSession();
  // ?tab=plans opens the multi-week plans; the Workouts tab is the default.
  const [tab, setTab] = useState<LibraryTab>(() => (new URLSearchParams(location.search).get('tab') === 'plans' ? 'plans' : 'workouts'));
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [folders, setFolders] = useState<WorkoutTemplateFolder[]>([]);
  const [view] = useState<LibraryView>(() => {
    const asked = new URLSearchParams(location.search).get('view');
    return asked === 'folders' || asked === 'families' ? asked : 'rail';
  });
  const phone = !useIsDesktopShell();
  // Phone toolbar: tabs, search, refresh, guide and + in one row; the rail list reads the search and starts the new workout.
  const [railQuery, setRailQuery] = useState('');
  const [railSearchOpen, setRailSearchOpen] = useState(false);
  const railNewRef = useRef<(() => void) | null>(null);
  const [browse, setBrowse] = useState<BrowserSelection>(EMPTY_SELECTION);
  const [history, setHistory] = useState<ScheduledHistoryItem[]>([]);
  const [cellBusy, setCellBusy] = useState(false);
  const prefs = useLibraryPrefs();
  const favoriteSet = useMemo(() => new Set(prefs.favorites), [prefs.favorites]);
  const [selectedFolder, setSelectedFolder] = useState(ALL_FOLDERS_ID);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const paceAthletes = useMemo(() => paceAthletesFrom(athletes, scheduleAthleteName), [athletes]);
  const familyAthletes = useMemo(() => paceAthletes.map((athlete) => ({ pace: athlete.context })), [paceAthletes]);
  const familyReference = useMemo(() => referencePace(familyAthletes), [familyAthletes]);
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
  // A save is held here while the coach decides whether a second workout with the same name is intended.
  const [duplicateName, setDuplicateName] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WorkoutTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  // The coach's own type prefixes and the types they offer (this browser); the type chips filter by them.
  const [typeSettings, setTypeSettings] = useState<WorkoutTypeSettings>(() => applyStoredTypeSettings());
  const [prefixesOpen, setPrefixesOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [organizeOpen, setOrganizeOpen] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [typeFilter, setTypeFilter] = useState<WorkoutTypeValue | typeof ALL_TYPES>(ALL_TYPES);
  const [raceFilter, setRaceFilter] = useState<RaceTag | typeof ALL_TYPES>(ALL_TYPES);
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

  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [templates],
  );
  const customFolderIds = useMemo(() => new Set(folders.map((folder) => folder.folderId)), [folders]);
  const cleanupCount = useMemo(() => countLibraryCleanup(templates), [templates]);
  const organizeCount = useMemo(() => planLibraryOrganize(templates, folders, (type) => t(WORKOUT_TYPE_LABELS[type])).length, [templates, folders]);
  const folderCounts = useMemo(() => countByFolder(sortedTemplates, customFolderIds), [sortedTemplates, customFolderIds]);
  // A deleted folder that was open falls back to "All".
  const activeFolder = selectedFolder === ALL_FOLDERS_ID || selectedFolder === UNFILED_FOLDER_ID
    || customFolderIds.has(selectedFolder)
    ? selectedFolder
    : ALL_FOLDERS_ID;
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<LibrarySort>('recent');
  // Type = an automatic filter by the code prefix, across every folder; the folder narrows it further.
  const folderTemplates = useMemo(
    () => filterAndSortLibrary(sortedTemplates, query, sort, { folderId: activeFolder, customFolderIds }),
    [activeFolder, customFolderIds, query, sort, sortedTemplates],
  );
  const typeCounts = useMemo(() => countByType(folderTemplates), [folderTemplates]);
  const typeTemplates = useMemo(
    () => (typeFilter === ALL_TYPES ? folderTemplates : folderTemplates.filter((template) => templateWorkoutType(template) === typeFilter)),
    [folderTemplates, typeFilter],
  );
  // Race = the race pace the code is aimed at (@10K, @15K, @HM, @M), on top of the type.
  const raceCounts = useMemo(() => {
    const counts: Partial<Record<RaceTag, number>> = {};
    for (const template of typeTemplates) {
      const race = raceTagOfCode(liveWorkoutCode(template));
      if (race) counts[race] = (counts[race] ?? 0) + 1;
    }
    return counts;
  }, [typeTemplates]);
  const visibleTemplates = useMemo(
    () => (raceFilter === ALL_TYPES ? typeTemplates : typeTemplates.filter((template) => raceTagOfCode(liveWorkoutCode(template)) === raceFilter)),
    [raceFilter, typeTemplates],
  );
  const typeChipTypes = useMemo(() => visibleWorkoutTypes(typeSettings, typeFilter === ALL_TYPES ? null : typeFilter), [typeSettings, typeFilter]);
  const saveTypeSetup = (next: WorkoutTypeSettings) => {
    saveTypeSettings(next);
    setTypeSettings(next);
    // A type that was removed while it was the open filter falls back to everything.
    if (typeFilter !== ALL_TYPES && next.hidden.includes(typeFilter)) setTypeFilter(ALL_TYPES);
  };

  const openCreate = () => {
    setEditing(null);
    createRequestIdRef.current = createClientId();
    setForm(emptyBuilderValue(activeFolder === ALL_FOLDERS_ID || activeFolder === UNFILED_FOLDER_ID ? '' : activeFolder));
    setFormError('');
    setFormOpen(true);
  };

  // ✎ on a matrix cell nobody saved yet: the builder opens with the cell's workout, saved only when the coach saves it.
  const openCreateFromCell = (choice: CellChoice) => {
    if (!choice.family.form) return;
    setEditing(null);
    createRequestIdRef.current = createClientId();
    setForm({ ...emptyBuilderValue(), workoutType: choice.family.form.type, steps: toPlanSteps(choice.cell.steps) });
    setFormError('');
    setFormOpen(true);
  };

  // "Edit" on a changed rail workout: the builder opens with it, saved only when the coach saves it.
  const openEditDraft = (draft: RailDraft) => {
    setEditing(null);
    createRequestIdRef.current = createClientId();
    setForm({
      ...emptyBuilderValue(),
      name: draft.code,
      code: draft.code,
      workoutType: draft.workoutType,
      notes: draft.notes,
      description: describeWorkout(draft.workoutType, stepsToBlocks(draft.steps)),
      steps: toPlanSteps(draft.steps),
    });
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

  // "Edit" / "Duplicate" on a board Library card: once the workouts are loaded, act on that one.
  useEffect(() => {
    const action = readLibraryAction(location.state);
    if (!action) return;
    const template = templates.find((item) => item.templateId === action.templateId);
    if (!template) return;
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    if (action.kind === 'edit') openEdit(template);
    else void handleDuplicate(template.templateId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, templates]);

  const openSchedule = (template: WorkoutTemplate) => {
    setSavedTemplate(null);
    setScheduleTemplate(template);
  };

  // How often each workout was scheduled (90 days): the families' usage line, sort and "Recent".
  useEffect(() => {
    let cancelled = false;
    getWorkoutTemplatesLastScheduled(clubId)
      .then((response) => { if (!cancelled) setHistory(response.items ?? []); })
      .catch(() => { /* The families still show; only the usage line stays empty. */ });
    return () => { cancelled = true; };
  }, [clubId]);
  const usage = useMemo(() => templateUsage(history, new Map()), [history]);
  const familyTemplates = useMemo(() => templates.filter((template) => template.status !== 'archived'), [templates]);

  // A cell nobody saved yet, created in its type's folder exactly as the matrix shows it.
  const createFromCell = async (choice: CellChoice): Promise<WorkoutTemplate | null> => {
    const form = choice.family.form;
    if (!form) return null;
    setCellBusy(true);
    setError('');
    try {
      const saved = await createWorkoutTemplate({
        clubId,
        coachEmail,
        clientRequestId: createClientId(),
        name: choice.cell.code,
        code: choice.cell.code,
        notes: '',
        workoutType: form.type,
        folderId: await typeFolderIdFor(form.type),
        steps: toPlanSteps(choice.cell.steps),
      });
      await loadTemplates();
      return saved;
    } catch (err) {
      setError(t('Could not create the workout: {message}', { message: toApiError(err).message }));
      return null;
    } finally {
      setCellBusy(false);
    }
  };

  // "Assign to athletes" (entry ב): the שיבוץ tab opens on step 2 with this workout; an easy or recovery cell goes as a board run.
  const assignFromFamily = async (choice: CellChoice) => {
    if (choice.template) {
      navigate(assignPathFromLibrary(location.search, { templateId: choice.template.templateId }));
      return;
    }
    if (choice.family.form?.boardOnly) {
      navigate(assignPathFromLibrary(location.search, { cellKey: choice.cell.key }));
      return;
    }
    const saved = await createFromCell(choice);
    if (saved) navigate(assignPathFromLibrary(location.search, { templateId: saved.templateId }));
  };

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

  // The rail's own saves: a changed library workout (or a new one on "Assign") saved under its code, in its type's folder.
  const saveRailDraft = async (draft: RailDraft, templateId: string | null): Promise<WorkoutTemplate | null> => {
    setError('');
    try {
      const payload = {
        clubId,
        coachEmail,
        name: draft.code,
        code: draft.code,
        notes: draft.notes,
        description: describeWorkout(draft.workoutType, stepsToBlocks(draft.steps)),
        workoutType: draft.workoutType,
        folderId: await typeFolderIdFor(draft.workoutType),
        steps: toPlanSteps(draft.steps),
      };
      const saved = templateId
        ? await updateWorkoutTemplate(templateId, payload)
        : await createWorkoutTemplate({ ...payload, clientRequestId: createClientId() });
      await Promise.all([loadTemplates(), loadFolders()]);
      return saved;
    } catch (err) {
      setError(t('Could not create the workout: {message}', { message: toApiError(err).message }));
      return null;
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
  const headerActions = <>{guideButton}{tidyButtons}{refreshButton}</>;
  const railTools = tab === 'workouts' && view === 'rail';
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
          className="g-seg-touch self-start"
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
      ) : view === 'rail' ? (
        loading && templates.length === 0 ? (
          <GlassLoadingState label={t('Loading library workouts...')} />
        ) : (
          <LibraryRailBrowser
            templates={templates}
            folders={folders}
            phone={phone}
            pace={familyReference}
            query={phone ? railQuery : undefined}
            newRef={railNewRef}
            onSave={saveRailDraft}
            onAssign={(template) => navigate(assignPathFromLibrary(location.search, { templateId: template.templateId }))}
            onAssignCell={(cellKey) => navigate(assignPathFromLibrary(location.search, { cellKey }))}
            draftOwner={coachEmail}
            onEdit={openEdit}
            onEditDraft={openEditDraft}
          />
        )
      ) : view === 'families' ? (
        loading && templates.length === 0 ? (
          <GlassLoadingState label={t('Loading library workouts...')} />
        ) : (
          <FamilyBrowser
            templates={familyTemplates}
            folders={folders}
            usage={usage}
            favorites={favoriteSet}
            athletes={familyAthletes}
            referencePace={familyReference}
            selection={browse}
            onSelectionChange={setBrowse}
            assignLabel={t('Assign to athletes')}
            onAssign={(choice) => void assignFromFamily(choice)}
            onCreate={(choice) => void createFromCell(choice).then((saved) => {
              if (saved) setSuccess(t('{name} was added to the Library', { name: saved.name }));
            })}
            onEditCell={openCreateFromCell}
            onDetails={openEdit}
            busy={cellBusy}
            actions={(
              <button type="button" className="g-lf-chip" onClick={openCreate} data-testid="library-new-workout">
                <Plus size={14} /> {t('New workout')}
              </button>
            )}
          />
        )
      ) : (
        <>
      <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-[15rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-5 lg:gap-y-3">
        <div className="flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-start-1">
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
            <label className="g-search min-w-0 flex-1">
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sr-only">{t('Search library workouts')}</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('Search name, code or description')}
                className="text-base"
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
          <LibraryTypeChips
            types={typeChipTypes}
            counts={typeCounts}
            total={folderTemplates.length}
            selected={typeFilter}
            onSelect={setTypeFilter}
            onManage={() => setPrefixesOpen(true)}
          />
          <LibraryRaceChips counts={raceCounts} selected={raceFilter} onSelect={setRaceFilter} />
        </div>

        <aside className="flex min-w-0 flex-col gap-2 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:self-start" aria-label={t('My folders')}>
          <p className="g-label m-0">{t('My folders')}</p>
          <LibraryFolderRail
            folders={folders}
            counts={folderCounts}
            selected={activeFolder}
            onSelect={setSelectedFolder}
            onCreate={() => openFolderDialog({ mode: 'create' })}
            onRename={(folder) => openFolderDialog({ mode: 'rename', folder })}
            onDelete={setDeleteFolderTarget}
          />
        </aside>

        <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-2">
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
              title={query.trim() ? t('No workouts match your search.') : typeFilter !== ALL_TYPES || raceFilter !== ALL_TYPES ? t('No workouts of this type here.') : t('No workouts in this folder yet.')}
              action={query.trim()
                ? <button type="button" className="g-btn" onClick={() => setQuery('')}>{t('Clear search')}</button>
                : typeFilter !== ALL_TYPES || raceFilter !== ALL_TYPES
                  ? <button type="button" className="g-btn" onClick={() => { setTypeFilter(ALL_TYPES); setRaceFilter(ALL_TYPES); }}>{t('Show all types')}</button>
                  : <button type="button" className="g-btn g-btn-accent" onClick={openCreate}>{t('Create workout')}</button>}
            />
          ) : (
            <ul className="m-0 grid min-w-0 list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:gap-4 2xl:grid-cols-3">
              {visibleTemplates.map((template, index) => {
                const rowKey = workoutActionRowKey('template', template.templateId, template.createdAt, index);
                return (
                  <LibraryWorkoutCard
                    key={rowKey}
                    template={template}
                    typeLabel={t(WORKOUT_TYPE_LABELS[templateWorkoutType(template)])}
                    actionsEnabled={hasPersistedWorkoutId(template.templateId)}
                    onSchedule={openSchedule}
                    onEdit={openEdit}
                    onMove={openMove}
                    onDuplicate={(item) => void handleDuplicate(item.templateId)}
                    onDelete={openDeleteDialog}
                  />
                );
              })}
            </ul>
          )}

          <LegacyPlannedSection
            clubId={clubId}
            coachEmail={coachEmail}
            athletes={athletes}
            groups={groups}
            onSavedToLibrary={(name) => {
              setSuccess(t('Saved “{name}” to your Library.', { name }));
              void loadTemplates();
            }}
          />
        </div>
      </div>
        </>
      )}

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

      <ScheduleWorkoutDialog
        open={Boolean(scheduleTemplate)}
        onOpenChange={(open) => (!open ? setScheduleTemplate(null) : null)}
        source={scheduleTemplate ? scheduleSourceFromTemplate(scheduleTemplate) : null}
        athletes={athletes}
        groups={groups}
        initialAthleteId={preselectedAthlete?.athleteId}
        initialDate={readAssignDate(location.search) || undefined}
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
