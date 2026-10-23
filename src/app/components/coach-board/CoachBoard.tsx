import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useNavigate } from 'react-router';
import * as HoverCard from '@radix-ui/react-hover-card';
import * as Popover from '@radix-ui/react-popover';
import { ChevronLeft, ChevronRight, GripVertical, History, Library, MoreHorizontal, Paintbrush, Plus, Search, Sparkles, Star, X } from 'lucide-react';
import { withBackNavigation } from '../../navigation/backNavigation';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { describeBoardDay, formatWeekRange } from '../planning/assignment-board';
import { formatDayLabel, shiftWeeks, startOfWeek } from '../planning/schedule-weeks';
import { countScheduledAthletes, filterRowsByName } from './day-first';
import { t, tk, tn } from '../../i18n/i18n.ts';
import {
  assignPlannedWorkout,
  assignWorkoutTemplate,
  cancelAssignment,
  getWorkoutTemplateFolders,
  rescheduleAssignment,
  updateAssignmentContent,
} from '../../api/coach';
import { toApiError } from '../../api/client';
import type { AssignedWorkout, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import {
  boardCellKey,
  buildCoachBoard,
  type BoardChip,
  type BoardChipTone,
  type CoachBoardAthlete,
} from './board-grid';
import {
  applyMove,
  createPendingAssignment,
  describeBoardChange,
  describeDropPreview,
  describeUndone,
  removeAssignments,
  replaceAssignment,
  resolveBoardDrop,
  resolvePending,
  rollbackMove,
  type BoardUndo,
  type DragPayload,
  type DropTarget,
} from './board-drop';
import { useBoardDrag, useTouchDragGuard } from './useBoardDrag';
import { BoardToast, type BoardToastState } from './BoardToast';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { CalendarEventChip } from '../calendar-events/CalendarEventChip';
import { eventsOnDate } from '../calendar-events/calendar-events';
import { isDayInSelection, type RangeSelection } from '../planning/range-ops';
import { GarminBulkSend } from './GarminBulkSend';
import { AppSelect, BottomSheet, GlassAvatar } from '../glass';
import { BoardLibraryPanel, useLibraryFocus, useLibraryLayout, type SidePanelTab } from './BoardLibraryPanel';
import { SuggestionsPanel, useSuggestionCards } from './SuggestionsPanel';
import { panelCount } from './suggestions-panel.ts';
import { estimateWorkoutForAthlete } from './athlete-estimate';
import { weekEffect } from './library-focus';
import { libraryItemType } from './library-search';
import { dropLoadWarnings, LOAD_WARNING_LABELS } from './load-warnings';
import { formatPace, formatPlannedDistance } from '../../utils/formatters';
import { cn } from '../ui/utils';
import { WorkoutPickerSheet } from './WorkoutPickerSheet';
import { DuplicateWorkoutDialog, RemoveWorkoutDialog } from './BoardActionDialogs';
import { BoardChipPreview } from './BoardChipPreview';
import { ChipMenuItems, GarminChipMark, ReviewPendingMark, TONE_DOT, TONE_TEXT } from './BoardChipParts';
import { DayFirstView } from './DayFirstView';
import { useLibraryPrefs } from './useLibraryPrefs';
import { useIsDesktopShell } from '../shell/ShellSlots';
import {
  assignmentContentPayload,
  describeDuplicated,
  describeRemoved,
  describeReplaced,
  duplicateRequest,
  duplicateSource,
  templateContentPayload,
  type BoardMenuAction,
} from './board-actions';
import { canEditAssignmentContent, replaceAssignment as mergeAssignment } from '../planning/assignment-edit';
import { liveWorkoutCode } from '../planning/workout-code';
import { splitCodeTotal } from '../planning/workout-code-reading';
import { StepsStructureBar } from '../planning/WorkoutStructureBar';
import { applyQuickEdit, describeQuickEdit, findQuickEdit, nextQuickValue, renameForQuickEdit } from './quick-edit';
import { useWeekAutofill } from './useWeekAutofill';
import { AthleteWeekSummary, GhostChip, RestBlock, SuggestionEditor } from './WeekAutofillParts';
import { WeeklyTargetsSheet } from './WeeklyTargetsSheet';
import { ghostLabel } from './week-autofill-view.ts';
import { dayIndex } from './week-autofill.ts';
import {
  cellsFromKeys,
  columnKeys,
  groupCellsByDate,
  groupEchoes,
  mergeKeys,
  rectangleKeys,
  toggleCellKey,
  type WeekEcho,
} from './board-batch';
import { useLastWeekEchoes } from './useLastWeekEchoes';
import { compareWorkoutForAthletes } from './library-compare';
import { LibraryCompareSheet } from './LibraryCompareSheet';

type BatchItem = { templateId: string; name: string; date: string; athleteIds: string[] };

// B15: the coach board in Scheduled workouts. Rows are athletes, columns the 7 days of a Sunday
// week. Chips drag to another day of the same athlete (PUT assignments/{id}/schedule); Library
// workouts drag from the side panel onto any cell (POST workout-templates/{id}/assignments).
// Both apply at once and roll back on an error; the toast offers Undo. Keyboard and screen
// readers use each chip's menu ("Move to…") and each cell's "+" (the schedule dialog).

export type BoardMenuEntry = {
  key: string;
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  pressed?: boolean;
};

type AssignmentsUpdater = (updater: (current: AssignedWorkout[]) => AssignedWorkout[]) => void;

export type CoachBoardProps = {
  clubId: string;
  coachEmail: string;
  weekStart: string;
  today: string;
  onWeekChange: (weekStart: string) => void;
  athletes: ReadonlyArray<CoachBoardAthlete>;
  assignments: AssignedWorkout[];
  onAssignmentsChange: AssignmentsUpdater;
  templates: ReadonlyArray<WorkoutTemplate>;
  loading: boolean;
  onMoveTo: (assignment: AssignedWorkout) => void;
  onShowInList: (assignment: AssignedWorkout) => void;
  onToggleKey: (assignment: AssignedWorkout) => void;
  onScheduleCell: (athleteId: string, date: string) => void;
  /** Reloads the week after an Undo that could not be applied locally. */
  onReload: () => void;
  /** The ⋯ menu: copy week, select days, add event, schedule dialog, list, refresh. */
  menuActions?: ReadonlyArray<BoardMenuEntry>;
  /** The one group filter (a chip on a phone, a select on desktop). */
  groups?: ReadonlyArray<{ groupId: string; name: string }>;
  groupId?: string;
  onGroupChange?: (groupId: string) => void;
  /** The day a phone shows (one day at a time). */
  selectedDate: string;
  onSelectedDateChange: (date: string) => void;
  /** Set when the board is narrowed to one athlete (a deep link); the chip clears it. */
  athleteFilterLabel?: string;
  onClearAthleteFilter?: () => void;
  /** Races, notes and unavailable spans of the week: an athlete's own show in their cells, club-wide and group ones in the day header. */
  events?: ReadonlyArray<CalendarEvent>;
  onEventClick?: (event: CalendarEvent) => void;
  /** "Select days" mode: tapping a day header picks the range (first and last day). */
  rangeSelection?: RangeSelection;
  onToggleRangeDay?: (date: string) => void;
  /** Opens the board on the suggestions tab (the "suggestions ready" push). */
  initialPanel?: 'suggestions';
};

let toastCounter = 0;

export function CoachBoard({
  clubId,
  coachEmail,
  weekStart,
  today,
  onWeekChange,
  athletes,
  assignments,
  onAssignmentsChange,
  templates,
  loading,
  onMoveTo,
  onShowInList,
  onToggleKey,
  onScheduleCell,
  onReload,
  menuActions = [],
  groups = [],
  groupId = '',
  onGroupChange,
  selectedDate,
  onSelectedDateChange,
  athleteFilterLabel = '',
  onClearAthleteFilter,
  events = [],
  onEventClick,
  rangeSelection = null,
  onToggleRangeDay,
  initialPanel,
}: CoachBoardProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const isDesktop = useIsDesktopShell();
  // S7-05: the Library panel is open on desktop from the start; on a phone it opens on demand.
  const { layout: libraryLayout, setLayout: setLibraryLayout } = useLibraryLayout(isDesktop);
  const libraryOpen = libraryLayout.open;
  const libraryFocus = useLibraryFocus(athletes);
  const focusIds = useMemo(() => libraryFocus.focus.map((athlete) => athlete.athleteId), [libraryFocus.focus]);
  const [folders, setFolders] = useState<WorkoutTemplateFolder[]>([]);
  const prefs = useLibraryPrefs();
  // S7-07 / S7-06: the picker sheet serves "+" in a cell (place) and the menu's "Replace".
  // E1: 'many' places one workout on every selected cell.
  const [picker, setPicker] = useState<{ kind: 'place'; athleteId: string; date: string } | { kind: 'replace'; assignment: AssignedWorkout } | { kind: 'many' } | null>(null);
  const [selectedCells, setSelectedCells] = useState<string[]>([]);
  // Brush mode: a Library workout "in hand"; each click on a day (today or later) schedules it there.
  const [brush, setBrush] = useState<{ templateId: string; name: string } | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const selectionAnchorRef = useRef('');
  const [duplicateTarget, setDuplicateTarget] = useState<AssignedWorkout | null>(null);
  const [duplicateError, setDuplicateError] = useState('');
  const [removeTarget, setRemoveTarget] = useState<AssignedWorkout | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [openChipId, setOpenChipId] = useState<string | null>(null);
  const [toast, setToast] = useState<BoardToastState | null>(null);
  const board = useMemo(() => buildCoachBoard(athletes, assignments, weekStart), [assignments, athletes, weekStart]);
  const [search, setSearch] = useState('');
  const visibleRows = useMemo(() => filterRowsByName(board.rows, search), [board.rows, search]);
  // Week autofill: ghost suggestions, the week summary per athlete, approval. Only the coach's approval saves.
  const [editing, setEditing] = useState<{ athleteId: string; date: string } | null>(null);
  const [targetsOpen, setTargetsOpen] = useState(false);
  const athleteName = useCallback(
    (athleteId: string) => athletes.find((athlete) => athlete.athleteId === athleteId)?.name ?? t('the athlete'),
    [athletes],
  );
  const activeTemplates = useMemo(
    () => templates.filter((template) => template.status !== 'archived').sort((a, b) => a.name.localeCompare(b.name)),
    [templates],
  );
  const owner = useMemo(() => ({ clubId, coachEmail }), [clubId, coachEmail]);

  useEffect(() => {
    let cancelled = false;
    getWorkoutTemplateFolders(clubId)
      .then((response) => { if (!cancelled) setFolders(response.items ?? []); })
      .catch(() => { /* The Library still works; custom folders fall back to the type folders. */ });
    return () => { cancelled = true; };
  }, [clubId]);

  const showToast = useCallback((next: Omit<BoardToastState, 'id'>) => {
    toastCounter += 1;
    setToast({ ...next, id: toastCounter });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);
  const autofill = useWeekAutofill({
    clubId, coachEmail, weekStart, today, rows: visibleRows, assignments, onAssignmentsChange, showToast, onReload,
  });
  // The suggestions tab beside the Library (a bottom sheet on a phone): shown while a card is left to review.
  const suggestionCards = useSuggestionCards(autofill, visibleRows);
  const suggestionCount = panelCount(suggestionCards);
  const hasSuggestionsTab = suggestionCards.length > 0;
  const [sideTab, setSideTab] = useState<SidePanelTab>(initialPanel === 'suggestions' ? 'suggestions' : 'library');
  const [suggestionsSheetOpen, setSuggestionsSheetOpen] = useState(false);
  const [hoveredAthleteId, setHoveredAthleteId] = useState<string | null>(null);
  const [highlightedCardId, setHighlightedCardId] = useState<string | null>(null);
  const deepLinked = useRef(false);
  useEffect(() => {
    if (initialPanel !== 'suggestions' || deepLinked.current || !hasSuggestionsTab) return;
    deepLinked.current = true;
    if (isDesktop) {
      setSideTab('suggestions');
      if (!libraryLayout.open) setLibraryLayout({ ...libraryLayout, open: true });
    } else {
      setSuggestionsSheetOpen(true);
    }
  }, [hasSuggestionsTab, initialPanel, isDesktop, libraryLayout, setLibraryLayout]);
  const pointAtCard = (athleteId: string) => {
    setHighlightedCardId(athleteId);
    if (isDesktop && hasSuggestionsTab) setSideTab('suggestions');
  };
  const toggleRestDay = useCallback(async (athleteId: string, date: string, rest: boolean) => {
    const ok = await autofill.setRestDay(athleteId, date, rest);
    if (ok) showToast({ message: rest ? t('Added a rest day on {day}.', { day: formatDayLabel(date) }) : t('Cancelled the rest day on {day}.', { day: formatDayLabel(date) }), tone: 'success' });
  }, [autofill.setRestDay, showToast]);

  const undoChange = useCallback(async (undo: BoardUndo) => {
    setToast((current) => (current ? { ...current, busy: true } : current));
    try {
      if (undo.kind === 'move') {
        onAssignmentsChange((current) => rollbackMove(current, undo.assignmentId, undo.fromDate));
        try {
          await rescheduleAssignment(undo.assignmentId, { ...owner, scheduledDate: undo.fromDate });
        } catch (err) {
          onAssignmentsChange((current) => applyMove(current, undo.assignmentId, undo.toDate));
          throw err;
        }
      } else {
        const cancelled: string[] = [];
        try {
          for (const id of undo.assignmentIds) {
            await cancelAssignment(id, owner);
            cancelled.push(id);
          }
        } finally {
          onAssignmentsChange((current) => removeAssignments(current, cancelled));
        }
      }
      showToast({ message: describeUndone(undo), tone: 'success' });
    } catch (err) {
      showToast({ message: t('Could not undo: {message}', { message: toApiError(err).message }), tone: 'error' });
      onReload();
    }
  }, [onAssignmentsChange, onReload, owner, showToast]);

  // A Library workout on an athlete's day: from a drop, the side panel or the picker sheet. Applies at once, rolls back on an error.
  // `athleteIds`: the athletes in focus, when the drop lands on one of them; one request schedules them all.
  const placeTemplate = useCallback(async (input: { templateId: string; name: string; athleteId: string; date: string; athleteIds?: string[] }) => {
    prefs.markUsed(input.templateId);
    const targets = input.athleteIds && input.athleteIds.length > 1 ? input.athleteIds : [input.athleteId];
    const pendings = targets.map((athleteId) => createPendingAssignment({ templateId: input.templateId, name: input.name, athleteId, date: input.date }));
    const dropPendings = (current: AssignedWorkout[], created: AssignedWorkout[]) => pendings
      .reduce((list, pending, index) => resolvePending(list, pending.assignedWorkoutId, index === 0 ? created : []), current);
    onAssignmentsChange((current) => [...current, ...(pendings as unknown as AssignedWorkout[])]);
    try {
      const response = await assignWorkoutTemplate(input.templateId, {
        ...owner,
        scheduledDate: input.date,
        ...(targets.length > 1 ? { athleteIds: targets } : { athleteId: input.athleteId }),
      });
      const created = response.items ?? [];
      onAssignmentsChange((current) => dropPendings(current, created));
      const undo: BoardUndo = { kind: 'schedule', assignmentIds: created.map((item) => item.assignedWorkoutId), name: input.name };
      showToast({
        message: targets.length > 1
          ? t('{name} scheduled for {count} athletes', { name: input.name, count: targets.length })
          : describeBoardChange(undo, athleteName(input.athleteId)),
        tone: 'success',
        onUndo: created.length > 0 ? () => void undoChange(undo) : undefined,
      });
    } catch (err) {
      onAssignmentsChange((current) => dropPendings(current, []));
      showToast({ message: t('Could not schedule {name}: {message}', { name: input.name, message: toApiError(err).message }), tone: 'error' });
    }
  }, [athleteName, onAssignmentsChange, owner, prefs.markUsed, showToast, undoChange]);

  // E1 / E2: Library workouts on many cells at once. One request per workout and day, one toast, one Undo for all.
  const scheduleBatch = useCallback(async (items: ReadonlyArray<BatchItem>) => {
    const requests = items.filter((item) => item.athleteIds.length > 0);
    if (requests.length === 0) return;
    requests.forEach((item) => prefs.markUsed(item.templateId));
    const pendingSets = requests.map((item) => item.athleteIds
      .map((athleteId) => createPendingAssignment({ templateId: item.templateId, name: item.name, athleteId, date: item.date })));
    onAssignmentsChange((current) => [...current, ...(pendingSets.flat() as unknown as AssignedWorkout[])]);
    const results = await Promise.allSettled(requests.map((item) => assignWorkoutTemplate(item.templateId, {
      ...owner,
      scheduledDate: item.date,
      ...(item.athleteIds.length > 1 ? { athleteIds: item.athleteIds } : { athleteId: item.athleteIds[0] }),
    })));
    const createdSets = results.map((result) => (result.status === 'fulfilled' ? result.value.items ?? [] : []));
    onAssignmentsChange((current) => pendingSets.reduce(
      (list, pendings, index) => pendings.reduce((acc, pending, i) => resolvePending(acc, pending.assignedWorkoutId, i === 0 ? createdSets[index] : []), list),
      current,
    ));
    const created = createdSets.flat();
    const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
    const names = new Set(requests.map((item) => item.name));
    const undo: BoardUndo = { kind: 'schedule', assignmentIds: created.map((item) => item.assignedWorkoutId), name: names.size === 1 ? requests[0].name : t('The workouts') };
    const onUndo = created.length > 0 ? () => void undoChange(undo) : undefined;
    if (!failure) {
      showToast({ message: tn(created.length, '{count} workout scheduled', '{count} workouts scheduled'), tone: 'success', onUndo });
    } else if (created.length > 0) {
      const failed = requests.reduce((sum, item, index) => sum + (results[index].status === 'rejected' ? item.athleteIds.length : 0), 0);
      showToast({ message: t('{count} scheduled, {failed} failed: {message}', { count: created.length, failed, message: toApiError(failure.reason).message }), tone: 'error', onUndo });
    } else {
      showToast({ message: t('Could not schedule: {message}', { message: toApiError(failure.reason).message }), tone: 'error' });
    }
  }, [onAssignmentsChange, owner, prefs.markUsed, showToast, undoChange]);

  // E1: the selected cells (today and later) as one request per day.
  const selectionBatch = useCallback((templateId: string, name: string): BatchItem[] =>
    groupCellsByDate(cellsFromKeys(selectedCells), today).map((group) => ({ templateId, name, ...group })), [selectedCells, today]);
  const clearSelection = useCallback(() => {
    setSelectedCells([]);
    selectionAnchorRef.current = '';
  }, []);

  useEffect(() => { clearSelection(); }, [clearSelection, groupId, weekStart]);
  useEffect(() => {
    if (selectedCells.length === 0) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') clearSelection(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clearSelection, selectedCells.length]);

  const handleDrop = useCallback(async (payload: DragPayload, target: DropTarget | null) => {
    const result = resolveBoardDrop(payload, target, assignments);
    if (result.kind === 'none') return;
    if (result.kind === 'invalid') {
      showToast({ message: t(result.reason), tone: 'error' });
      return;
    }
    if (result.kind === 'ghost') {
      if (!autofill.moveSuggestion(result.athleteId, result.fromDate, result.toDate)) {
        showToast({ message: t('That day is not free for a run.'), tone: 'error' });
      }
      return;
    }
    if (result.kind === 'move') {
      const name = payload.name;
      onAssignmentsChange((current) => applyMove(current, result.assignmentId, result.toDate));
      try {
        const updated = await rescheduleAssignment(result.assignmentId, { ...owner, scheduledDate: result.toDate });
        if (updated?.assignedWorkoutId) onAssignmentsChange((current) => replaceAssignment(current, updated));
        const undo: BoardUndo = { kind: 'move', assignmentId: result.assignmentId, fromDate: result.fromDate, toDate: result.toDate, name };
        showToast({ message: describeBoardChange(undo, ''), tone: 'success', onUndo: () => void undoChange(undo) });
      } catch (err) {
        onAssignmentsChange((current) => rollbackMove(current, result.assignmentId, result.fromDate));
        showToast({ message: t('Could not move {name}: {message}', { name, message: toApiError(err).message }), tone: 'error' });
      }
      return;
    }
    // E1: a drop on one of several selected cells schedules all of them.
    if (selectedCells.length > 1 && selectedCells.includes(boardCellKey(result.athleteId, result.date))) {
      const batch = selectionBatch(result.templateId, payload.name);
      clearSelection();
      await scheduleBatch(batch);
      return;
    }
    const group = focusIds.length > 1 && focusIds.includes(result.athleteId) ? focusIds : undefined;
    await placeTemplate({ templateId: result.templateId, name: payload.name, athleteId: result.athleteId, date: result.date, athleteIds: group });
  }, [assignments, autofill.moveSuggestion, clearSelection, focusIds, onAssignmentsChange, owner, placeTemplate, scheduleBatch, selectedCells, selectionBatch, showToast, undoChange]);

  // S7-06: the menu of a workout on the board.
  const openAssignment = useCallback((assignment: AssignedWorkout) => {
    navigate(`/workouts/scheduled/${assignment.assignedWorkoutId}`, {
      state: withBackNavigation(
        { clubId, athleteEmail: assignment.athleteEmail, source: 'coach-board', workoutTitle: assignment.name },
        { to: '/planning/assignments?view=athletes', label: t('Calendar') },
      ),
    });
  }, [clubId, navigate]);

  const replaceWorkout = useCallback(async (assignment: AssignedWorkout, template: WorkoutTemplate) => {
    setPicker(null);
    prefs.markUsed(template.templateId);
    const before = assignment;
    setActionBusy(true);
    try {
      const updated = await updateAssignmentContent(assignment.assignedWorkoutId, templateContentPayload(template, owner));
      onAssignmentsChange((current) => (updated?.assignedWorkoutId ? mergeAssignment(current, updated) : current));
      showToast({
        message: describeReplaced(before.name, template.name),
        tone: 'success',
        onUndo: () => {
          setToast((current) => (current ? { ...current, busy: true } : current));
          updateAssignmentContent(before.assignedWorkoutId, assignmentContentPayload(before, owner))
            .then((restored) => {
              onAssignmentsChange((current) => (restored?.assignedWorkoutId ? mergeAssignment(current, restored) : current));
              showToast({ message: describeReplaced(template.name, before.name), tone: 'success' });
            })
            .catch((err) => {
              showToast({ message: t('Could not undo: {message}', { message: toApiError(err).message }), tone: 'error' });
              onReload();
            });
        },
      });
    } catch (err) {
      showToast({ message: t('Could not replace {name}: {message}', { name: before.name, message: toApiError(err).message }), tone: 'error' });
    } finally {
      setActionBusy(false);
    }
  }, [onAssignmentsChange, onReload, owner, prefs.markUsed, showToast]);

  // E3: "+ / −" in the hover preview: one repeat more or less (or a longer/shorter main run), for this athlete only.
  const quickEdit = useCallback(async (assignment: AssignedWorkout, direction: 1 | -1, athleteName: string) => {
    const steps = assignment.resolvedSteps ?? [];
    const edit = findQuickEdit(steps);
    const next = edit ? nextQuickValue(edit, direction) : null;
    const nextSteps = edit ? applyQuickEdit(steps, edit, direction) : null;
    if (!edit || next == null || !nextSteps) return;
    const before = assignment;
    const payload = {
      ...assignmentContentPayload(assignment, owner),
      name: renameForQuickEdit(assignment.name, edit, next),
      code: renameForQuickEdit(assignment.code ?? '', edit, next),
      steps: nextSteps,
    };
    // Shown at once; the server copy (with fresh estimates) replaces it.
    onAssignmentsChange((current) => mergeAssignment(current, { ...assignment, name: payload.name, code: payload.code, resolvedSteps: nextSteps }));
    try {
      const updated = await updateAssignmentContent(assignment.assignedWorkoutId, payload);
      onAssignmentsChange((current) => (updated?.assignedWorkoutId ? mergeAssignment(current, updated) : current));
      const value = describeQuickEdit({ ...edit, value: next });
      showToast({
        message: t('{name}: {value} for {athlete}', { name: payload.name, value, athlete: athleteName }),
        tone: 'success',
        onUndo: () => {
          setToast((current) => (current ? { ...current, busy: true } : current));
          updateAssignmentContent(before.assignedWorkoutId, assignmentContentPayload(before, owner))
            .then((restored) => {
              onAssignmentsChange((current) => (restored?.assignedWorkoutId ? mergeAssignment(current, restored) : mergeAssignment(current, before)));
              showToast({ message: t('{name}: back to {value}', { name: before.name, value: describeQuickEdit(edit) }), tone: 'success' });
            })
            .catch((err) => {
              showToast({ message: t('Could not undo: {message}', { message: toApiError(err).message }), tone: 'error' });
              onReload();
            });
        },
      });
    } catch (err) {
      onAssignmentsChange((current) => mergeAssignment(current, before));
      showToast({ message: t('Could not save {name}: {message}', { name: before.name, message: toApiError(err).message }), tone: 'error' });
    }
  }, [onAssignmentsChange, onReload, owner, showToast]);

  const duplicateWorkout = useCallback(async (assignment: AssignedWorkout, date: string) => {
    const source = duplicateSource(assignment);
    if (!source) {
      setDuplicateError(t('This workout cannot be copied.'));
      return;
    }
    setActionBusy(true);
    setDuplicateError('');
    try {
      const request = duplicateRequest(assignment, date, owner);
      const response = source.kind === 'template'
        ? await assignWorkoutTemplate(source.id, request)
        : await assignPlannedWorkout(source.id, request);
      let created = response.items ?? [];
      if (assignment.isCustomized && created.length > 0) {
        // A customized copy keeps its own content.
        const customized = await updateAssignmentContent(created[0].assignedWorkoutId, assignmentContentPayload(assignment, owner));
        created = [customized, ...created.slice(1)];
      }
      onAssignmentsChange((current) => {
        const known = new Set(current.map((item) => item.assignedWorkoutId));
        return [...current, ...created.filter((item) => !known.has(item.assignedWorkoutId))];
      });
      setDuplicateTarget(null);
      const undo: BoardUndo = { kind: 'schedule', assignmentIds: created.map((item) => item.assignedWorkoutId), name: assignment.name };
      showToast({ message: describeDuplicated(assignment.name, date), tone: 'success', onUndo: created.length > 0 ? () => void undoChange(undo) : undefined });
    } catch (err) {
      setDuplicateError(toApiError(err).message);
    } finally {
      setActionBusy(false);
    }
  }, [onAssignmentsChange, owner, showToast, undoChange]);

  const removeWorkout = useCallback(async (assignment: AssignedWorkout) => {
    setActionBusy(true);
    try {
      await cancelAssignment(assignment.assignedWorkoutId, owner);
      onAssignmentsChange((current) => removeAssignments(current, [assignment.assignedWorkoutId]));
      setRemoveTarget(null);
      showToast({ message: describeRemoved(assignment.name), tone: 'success' });
    } catch (err) {
      setRemoveTarget(null);
      showToast({ message: t('Could not remove {name}: {message}', { name: assignment.name, message: toApiError(err).message }), tone: 'error' });
    } finally {
      setActionBusy(false);
    }
  }, [onAssignmentsChange, owner, showToast]);

  const runMenuAction = (action: BoardMenuAction, assignment: AssignedWorkout) => {
    if (action === 'open') openAssignment(assignment);
    else if (action === 'replace') setPicker({ kind: 'replace', assignment });
    else if (action === 'move') onMoveTo(assignment);
    else if (action === 'duplicate') { setDuplicateError(''); setDuplicateTarget(assignment); }
    else setRemoveTarget(assignment);
  };

  const { drag, begin, consumeDropClick, isActive } = useBoardDrag({
    onDrop: (payload, target) => void handleDrop(payload, target),
    scrollRef,
  });
  const dropResult = drag ? resolveBoardDrop(drag.payload, drag.target, assignments) : null;
  const basePreview = dropResult ? describeDropPreview(dropResult) : null;
  const selectionDrop = dropResult?.kind === 'schedule' && selectedCells.length > 1 && selectedCells.includes(boardCellKey(dropResult.athleteId, dropResult.date));
  const groupDrop = dropResult?.kind === 'schedule' && focusIds.length > 1 && focusIds.includes(dropResult.athleteId);
  const preview = basePreview && selectionDrop
    ? { ...basePreview, label: t('Schedule for the {count} selected cells', { count: selectedCells.length }) }
    : basePreview && groupDrop && dropResult?.kind === 'schedule'
      ? { ...basePreview, label: t('Schedule for the {count} athletes in focus on {day}', { count: focusIds.length, day: formatDayLabel(dropResult.date) }) }
      : basePreview;
  // H2: while a Library workout is over an athlete's day, that athlete's distance, main-part pace and week.
  const dragNumbers = useMemo(() => {
    if (drag?.payload.kind !== 'template' || !drag.target) return null;
    const templateId = drag.payload.templateId;
    const template = activeTemplates.find((item) => item.templateId === templateId);
    const athlete = athletes.find((item) => item.athleteId === drag.target?.athleteId);
    if (!template || !athlete?.pace) return null;
    const estimate = estimateWorkoutForAthlete(template.steps, athlete.pace);
    const meters = estimate.status === 'complete' ? estimate.meters : null;
    const week = weekEffect(autofill.results.get(athlete.athleteId), meters);
    const warnings = dropLoadWarnings({
      date: drag.target.date,
      workoutType: libraryItemType(template),
      meters,
      assignments: assignments.filter((item) => item.athleteId === athlete.athleteId),
      afterKm: week?.afterKm ?? null,
      previousWeekKm: autofill.contextByAthlete.get(athlete.athleteId)?.previousWeekTargetKm ?? null,
    });
    return {
      warnings: warnings.map((code) => t(LOAD_WARNING_LABELS[code])),
      workout: meters != null
        ? t('{distance} · main {pace}', { distance: formatPlannedDistance(meters / 1000), pace: formatPace(estimate.parts.main?.avgPace) })
        : '',
      week: week
        ? (week.targetKm != null
          ? t('Week {before} → {after} of {target} km', { before: week.beforeKm, after: week.afterKm, target: week.targetKm })
          : t('Week {before} → {after} km', { before: week.beforeKm, after: week.afterKm }))
        : '',
      over: week?.targetKm != null && week.afterKm > week.targetKm * 1.1,
    };
  }, [activeTemplates, assignments, athletes, autofill.contextByAthlete, autofill.results, drag]);
  const hoverKey = drag?.target ? boardCellKey(drag.target.athleteId, drag.target.date) : '';
  const draggedId = drag?.payload.kind === 'chip' ? drag.payload.assignmentId : '';

  // E2: last week's Library workout on the same weekday, as a dashed echo in a free cell. A click schedules it.
  const visibleIds = useMemo(() => visibleRows.map((row) => row.athleteId), [visibleRows]);
  const templateIds = useMemo(() => new Set(activeTemplates.map((template) => template.templateId)), [activeTemplates]);
  const echo = useLastWeekEchoes({ clubId, weekStart, today, athleteIds: visibleIds, assignments, templateIds });
  const shownEchoes = useMemo(() => {
    const shown = new Map<string, WeekEcho>();
    echo.echoes.forEach((item, key) => {
      if ((autofill.ghosts.get(key) ?? []).length > 0) return;
      if (autofill.restDaysFor(item.athleteId).includes(dayIndex(item.date))) return;
      const away = eventsOnDate(events.filter((event) => event.athleteId === item.athleteId), item.date).some((event) => event.type === 'unavailable');
      if (!away) shown.set(key, item);
    });
    return shown;
  }, [autofill.ghosts, autofill.restDaysFor, echo.echoes, events]);
  const acceptAllEchoes = () => void scheduleBatch(groupEchoes(shownEchoes.values()));

  // E1: Ctrl/⌘-click picks a cell, Shift-click the block from the last picked cell; past days are left out.
  const selectedSet = useMemo(() => new Set(selectedCells), [selectedCells]);
  const futureKeys = (keys: readonly string[]) => keys.filter((key) => (key.split('|')[1] ?? '') >= today);
  const selectCell = (event: ReactMouseEvent, key: string) => {
    if (brush && !(event.ctrlKey || event.metaKey || event.shiftKey)) {
      const control = (event.target as HTMLElement).closest('button, a, input');
      if (control && !control.hasAttribute('data-cell-add')) return;
      const [athleteId = '', date = ''] = key.split('|');
      if (!athleteId || date < today) return;
      event.preventDefault();
      void placeTemplate({ templateId: brush.templateId, name: brush.name, athleteId, date });
      return;
    }
    if (!(event.ctrlKey || event.metaKey || event.shiftKey)) return;
    const control = (event.target as HTMLElement).closest('button, a, input');
    if (control && !control.hasAttribute('data-cell-add')) return;
    event.preventDefault();
    if (event.shiftKey && selectionAnchorRef.current) {
      const block = futureKeys(rectangleKeys(selectionAnchorRef.current, key, visibleIds, board.days));
      setSelectedCells((current) => mergeKeys(current, block));
      return;
    }
    if (futureKeys([key]).length === 0) return;
    setSelectedCells((current) => toggleCellKey(current, key));
    selectionAnchorRef.current = key;
  };
  const toggleColumn = (date: string) => {
    const column = futureKeys(columnKeys(date, visibleIds));
    setSelectedCells((current) => (column.every((key) => current.includes(key))
      ? current.filter((key) => !column.includes(key))
      : mergeKeys(current, column)));
  };
  const selecting = selectedCells.length > 0;
  const toggleBrush = (template: WorkoutTemplate) => {
    clearSelection();
    setCompareId(null);
    setBrush((current) => (current?.templateId === template.templateId ? null : { templateId: template.templateId, name: template.name }));
  };
  useEffect(() => {
    if (!brush) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setBrush(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [brush]);
  // H3: the workout computed for every athlete shown on the board.
  const compareTemplate = compareId ? (activeTemplates.find((template) => template.templateId === compareId) ?? null) : null;
  const compareRows = useMemo(() => {
    if (!compareTemplate) return [];
    const shown = new Set(visibleIds);
    return compareWorkoutForAthletes(
      compareTemplate.steps,
      athletes.filter((athlete) => shown.has(athlete.athleteId)),
      (athleteId) => autofill.results.get(athleteId),
    );
  }, [athletes, autofill.results, compareTemplate, visibleIds]);

  const thisWeek = startOfWeek(today);
  const groupOptions = useMemo(
    () => [{ value: '', label: t('All groups') }, ...groups.map((group) => ({ value: group.groupId, label: group.name }))],
    [groups],
  );
  const dayCount = useMemo(() => countScheduledAthletes(visibleRows, selectedDate), [selectedDate, visibleRows]);
  const rangeLabel = formatWeekRange(weekStart);
  const weekNav = (
    <div className="flex min-w-0 items-center gap-1.5">
      <button type="button" className="g-icon-btn shrink-0" aria-label={t('Previous week')} onClick={() => onWeekChange(shiftWeeks(weekStart, -1))}>
        <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
      </button>
      <button type="button" className="g-icon-btn shrink-0" aria-label={t('Next week')} onClick={() => onWeekChange(shiftWeeks(weekStart, 1))}>
        <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
      </button>
      <span className="g-h3 g-num min-w-0 whitespace-nowrap" aria-live="polite">{rangeLabel}</span>
      {weekStart !== thisWeek ? (
        <button type="button" className="g-btn g-btn-sm shrink-0" onClick={() => onWeekChange(thisWeek)}>{t('This week')}</button>
      ) : null}
    </div>
  );
  const toggleSuggestions = () => {
    if (autofill.hidden) autofill.setShow(true);
    else autofill.setShow(!autofill.show);
  };
  const autofillMenuActions: BoardMenuEntry[] = [
    { key: 'autofill-toggle', label: t('Show suggestions'), pressed: autofill.active, onSelect: toggleSuggestions },
    { key: 'weekly-targets', label: t('Weekly targets'), onSelect: () => setTargetsOpen(true) },
    { key: 'echo-toggle', label: t('Suggest from last week'), pressed: echo.enabled, onSelect: () => echo.setEnabled(!echo.enabled) },
    ...(shownEchoes.size > 0
      ? [{ key: 'echo-accept', label: t('Like last week ({count})', { count: shownEchoes.size }), icon: <History aria-hidden="true" />, onSelect: acceptAllEchoes }]
      : []),
  ];
  const allMenuActions = [...menuActions, ...autofillMenuActions];
  const moreMenu = allMenuActions.length > 0 ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="g-icon-btn shrink-0" aria-label={t('More actions')} title={t('More actions')} data-testid="board-more-menu">
          <MoreHorizontal aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={8} className="z-[60] w-56">
        {allMenuActions.map((entry) => (
          <DropdownMenuItem key={entry.key} onClick={entry.onSelect} aria-pressed={entry.pressed}>
            {entry.icon}
            {entry.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null;
  const athleteChip = athleteFilterLabel ? (
    <button type="button" className="g-btn g-btn-sm shrink-0" onClick={onClearAthleteFilter} aria-label={t('Clear the athlete filter')}>
      {athleteFilterLabel}
      <X aria-hidden="true" />
    </button>
  ) : null;
  const groupSelect = onGroupChange && groups.length > 0 ? (
    <AppSelect value={groupId} onChange={onGroupChange} options={groupOptions} aria-label={t('Group')} className="min-w-0 sm:w-48" data-testid="board-group-select" />
  ) : null;

  const editorGroup = (cell: { athleteId: string; date: string }) =>
    (autofill.results.get(cell.athleteId)?.suggestions ?? []).filter((item) => item.date === cell.date);
  const renderEditor = (athleteId: string, date: string, inSheet = false) => {
    const group = editorGroup({ athleteId, date });
    if (group.length === 0) return null;
    return (
      <SuggestionEditor
        key={`${athleteId}|${date}|${group.map((item) => `${item.slot}${item.km}`).join(',')}`}
        athleteName={athleteName(athleteId)}
        inSheet={inSheet}
        targetKm={autofill.results.get(athleteId)?.targetKm ?? null}
        date={date}
        group={group}
        days={autofill.moveTargets(athleteId, date)}
        onSave={(edit) => { autofill.editSuggestion(athleteId, edit); setEditing(null); }}
        onDelete={() => { autofill.deleteSuggestionDay(athleteId, date); setEditing(null); }}
      />
    );
  };

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-label={t('Board')} data-testid="coach-board">
      {isDesktop ? (
        /* One row: week, group, search, the ⋯ menu, the Library and the Garmin send (C5). */
        <div className="sticky top-2 z-30 flex min-w-0 flex-wrap items-center gap-2 rounded-g-md bg-g-bg/90 py-1 backdrop-blur" data-testid="coach-board-header">
          {weekNav}
          {loading ? <span className="g-small g-muted">{t('Loading…')}</span> : null}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            {groupSelect}
            <label className="g-search h-11 min-w-0 max-w-64 flex-1">
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sr-only">{t('Search athletes')}</span>
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('Search athletes')} data-testid="board-search" />
            </label>
            {athleteChip}
          </div>
          {shownEchoes.size > 0 ? (
            <button
              type="button"
              className="g-btn g-btn-sm shrink-0"
              onClick={acceptAllEchoes}
              title={t('Schedule every dashed workout from last week')}
              data-testid="echo-accept-all"
            >
              <History aria-hidden="true" />
              {t('Like last week ({count})', { count: shownEchoes.size })}
            </button>
          ) : null}
          <button type="button" className="g-btn g-btn-sm shrink-0" onClick={() => setTargetsOpen(true)} data-testid="weekly-targets-button">{t('Weekly targets')}</button>
          {moreMenu}
          <button
            type="button"
            className={`g-icon-btn shrink-0 ${libraryOpen ? 'g-btn-accent' : ''}`}
            aria-expanded={libraryOpen}
            aria-controls="coach-board-library"
            aria-label={t('Library')}
            title={t('Library')}
            onClick={() => setLibraryLayout({ ...libraryLayout, open: !libraryOpen })}
          >
            <Library aria-hidden="true" />
          </button>
          <GarminBulkSend assignments={assignments} today={today} onAssignmentsChange={onAssignmentsChange} onReload={onReload} />
        </div>
      ) : (
        <DayFirstView
          weekStart={weekStart}
          today={today}
          rows={visibleRows}
          selectedDate={selectedDate}
          onSelectedDateChange={(date) => { onSelectedDateChange(date); onToggleRangeDay?.(date); }}
          rangeSelection={rangeSelection}
          events={events}
          onEventClick={onEventClick}
          weekNav={weekNav}
          moreMenu={moreMenu}
          groupSelect={groupSelect}
          athleteChip={athleteChip}
          loading={loading}
          dayCount={dayCount}
          openChipId={openChipId}
          onOpenChipChange={setOpenChipId}
          onAdd={(athleteId, date) => setPicker({ kind: 'place', athleteId, date })}
          onAction={runMenuAction}
          onShowInList={onShowInList}
          onToggleKey={onToggleKey}
          autofill={autofill}
          onEditGhost={(athleteId, date) => setEditing({ athleteId, date })}
          onToggleRestDay={(athleteId, date, rest) => void toggleRestDay(athleteId, date, rest)}
          footer={(
            <div className="flex w-full min-w-0 flex-col gap-2">
              {hasSuggestionsTab ? (
                <button type="button" className="g-btn g-btn-accent w-full" onClick={() => setSuggestionsSheetOpen(true)} data-testid="open-suggestions-sheet">
                  <Sparkles aria-hidden="true" />
                  {suggestionCount > 0 ? t('Suggestions ({count})', { count: suggestionCount }) : t('Suggestions')}
                </button>
              ) : null}
              <GarminBulkSend assignments={assignments} today={today} onAssignmentsChange={onAssignmentsChange} onReload={onReload} className="w-full" />
            </div>
          )}
        />
      )}

      {isDesktop ? (
      <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-start">
        <div
          ref={scrollRef}
          className="g-glass min-w-0 flex-1 overflow-x-auto rounded-g-lg border border-g-hair-soft"
          data-testid="coach-board-scroll"
        >
          {visibleRows.length === 0 ? (
            <p className="g-small g-muted m-0 p-4">{t('No athletes match these filters.')}</p>
          ) : (
            <table className="w-full min-w-[46rem] border-separate border-spacing-0 text-start">
              <caption className="sr-only">{t('Scheduled workouts by athlete and day, {range}', { range: formatWeekRange(weekStart) })}</caption>
              <thead>
                <tr>
                  <th scope="col" className="sticky start-0 z-20 w-48 min-w-48 bg-g-bg px-3 py-2 text-start">
                    <span className="g-label">{t('Athlete')}</span>
                  </th>
                  {board.days.map((date) => {
                    const info = describeBoardDay(date);
                    const picked = isDayInSelection(rangeSelection, date);
                    const sharedEvents = eventsOnDate(events.filter((event) => !event.athleteId), date);
                    return (
                      <th key={date} scope="col" className={`min-w-[5.5rem] px-1.5 py-2 text-start align-top ${picked ? 'bg-g-accent/15' : ''}`}>
                        {selecting && date >= today ? (
                          /* E1: with cells picked, a day header picks (or drops) the whole day. */
                          <button
                            type="button"
                            className={`g-label inline-flex min-h-11 w-full items-center rounded-g-sm px-1 text-start hover:bg-g-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent ${date === today ? 'text-g-accent' : ''}`}
                            aria-label={t('{day}, select the whole day', { day: `${info?.weekday ?? ''} ${info?.day ?? ''}`.trim() })}
                            data-testid="board-day-select"
                            onClick={() => toggleColumn(date)}
                          >
                            {info?.weekday} {info?.day}
                          </button>
                        ) : onToggleRangeDay ? (
                          <button
                            type="button"
                            className={`g-label inline-flex min-h-11 w-full items-center rounded-g-sm px-1 text-start hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent ${date === today ? 'text-g-accent' : ''}`}
                            aria-pressed={picked}
                            aria-label={t('{day}, select for range', { day: `${info?.weekday ?? ''} ${info?.day ?? ''}`.trim() })}
                            onClick={() => onToggleRangeDay(date)}
                          >
                            {info?.weekday} {info?.day}
                          </button>
                        ) : (
                          <span className={`g-label ${date === today ? 'text-g-accent' : ''}`}>
                            {info?.weekday} {info?.day}
                          </span>
                        )}
                        {sharedEvents.length > 0 ? (
                          <span className="mt-1 flex min-w-0 flex-col gap-1">
                            {sharedEvents.map((event) => (
                              <CalendarEventChip key={event.eventId} event={event} today={today} onClick={onEventClick} />
                            ))}
                          </span>
                        ) : null}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr
                    key={row.athleteId}
                    className={hoveredAthleteId === row.athleteId ? '[&>td]:bg-g-accent/[0.06]' : ''}
                    data-hovered={hoveredAthleteId === row.athleteId ? 'true' : undefined}
                  >
                    <th scope="row" className={cn('sticky start-0 z-10 w-48 min-w-48 border-t border-g-hair-soft bg-g-bg px-3 py-2 align-top', hoveredAthleteId === row.athleteId ? 'shadow-[inset_0_0_0_2px_var(--g-accent)]' : '')}>
                      <span className="flex min-w-0 items-center gap-1.5">
                        {focusIds.includes(row.athleteId) ? (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-g-accent" title={t('In Library focus')} aria-label={t('In Library focus')} data-testid="row-focus-mark" />
                        ) : null}
                        <span className="block min-w-0 truncate text-sm font-semibold text-g-text" title={row.name}>{row.name}</span>
                      </span>
                      <span className="g-small g-muted g-num">{tn(row.count, '{count} workout', '{count} workouts')}</span>
                      <AthleteWeekSummary
                        context={autofill.contextByAthlete.get(row.athleteId)}
                        result={autofill.results.get(row.athleteId)}
                        active={autofill.active}
                        busy={autofill.busyIds.includes(row.athleteId)}
                        rebalancing={Boolean(autofill.rebalancing[row.athleteId])}
                        onSaveTarget={(km) => void autofill.saveTarget(row.athleteId, km)}
                        onApprove={() => void autofill.approve([row.athleteId])}
                        onToggleRebalance={() => autofill.toggleRebalance(row.athleteId)}
                      />
                    </th>
                    {row.cells.map((cell) => {
                      const key = boardCellKey(cell.athleteId, cell.date);
                      const hovered = hoverKey === key;
                      const cellEvents = eventsOnDate(events.filter((event) => event.athleteId === cell.athleteId), cell.date);
                      const away = cellEvents.some((event) => event.type === 'unavailable');
                      const cellGhosts = autofill.ghosts.get(key) ?? [];
                      const isRest = cell.chips.length === 0 && cellGhosts.length === 0 && autofill.restDaysFor(cell.athleteId).includes(dayIndex(cell.date));
                      const ghostDragged = drag?.payload.kind === 'ghost' && drag.payload.athleteId === cell.athleteId && drag.payload.fromDate === cell.date;
                      const selected = selectedSet.has(key);
                      const echoItem = cell.chips.length === 0 ? shownEchoes.get(key) : undefined;
                      const cellTone = hovered && preview
                        ? (preview.valid ? 'bg-actual/10 ring-2 ring-inset ring-g-accent' : 'bg-missed/10 ring-2 ring-inset ring-missed/60')
                        : selected ? 'bg-g-accent/15 ring-2 ring-inset ring-g-accent/70' : '';
                      return (
                        <td
                          key={key}
                          data-board-cell={key}
                          data-selected={selected || undefined}
                          onClick={(event) => selectCell(event, key)}
                          className={`min-w-[5.5rem] border-t ${brush && cell.date >= today ? 'cursor-copy' : ''} border-s border-g-hair-soft p-1 align-top transition-colors ${cell.date === today ? 'bg-white/[0.03]' : ''} ${away ? 'bg-white/[0.05]' : ''} ${isDayInSelection(rangeSelection, cell.date) ? 'bg-g-accent/10' : ''} ${cellTone}`}
                        >
                          <div className="flex min-h-24 min-w-0 flex-col gap-1">
                            {cellEvents.map((event) => (
                              <CalendarEventChip key={event.eventId} event={event} today={today} onClick={onEventClick} />
                            ))}
                            {cell.chips.map((chip) => (
                              <BoardChipButton
                                key={chip.id}
                                chip={chip}
                                open={openChipId === chip.id}
                                onOpenChange={(open) => setOpenChipId(open ? chip.id : null)}
                                dimmed={draggedId === chip.id || autofill.replacing.has(chip.id)}
                                isDragging={isActive}
                                onPointerDown={(event) => {
                                  if (!chip.movable) return;
                                  begin({
                                    kind: 'chip',
                                    assignmentId: chip.id,
                                    athleteId: chip.athleteId,
                                    fromDate: chip.date,
                                    name: chip.name,
                                    plannedWorkoutId: chip.assignment.plannedWorkoutId,
                                  }, event);
                                }}
                                consumeDropClick={consumeDropClick}
                                onMoveTo={() => onMoveTo(chip.assignment)}
                                onShowInList={() => onShowInList(chip.assignment)}
                                onToggleKey={() => onToggleKey(chip.assignment)}
                                athleteName={row.name}
                                onAction={(action) => runMenuAction(action, chip.assignment)}
                                previewEnabled={isDesktop && !isActive() && !drag}
                                onQuickEdit={chip.date >= today && canEditAssignmentContent(chip.assignment)
                                  ? (direction) => void quickEdit(chip.assignment, direction, row.name)
                                  : undefined}
                              />
                            ))}
                            {cellGhosts.length > 0 ? (
                              <Popover.Root open={editing?.athleteId === cell.athleteId && editing.date === cell.date} onOpenChange={(open) => { if (!open) setEditing(null); }}>
                                <Popover.Anchor asChild>
                                  <div className="flex min-w-0 flex-col gap-1" data-ghost-cell={key}>
                                    {cellGhosts.map((item) => (
                                      <div key={item.id} className="group relative min-w-0">
                                        <GhostChip
                                          item={item}
                                          athleteName={row.name}
                                          dimmed={ghostDragged}
                                          onPointerDown={(event) => begin({ kind: 'ghost', athleteId: cell.athleteId, fromDate: cell.date, name: ghostLabel(item) }, event)}
                                          onClick={() => { if (consumeDropClick()) return; pointAtCard(cell.athleteId); setEditing({ athleteId: cell.athleteId, date: cell.date }); }}
                                        />
                                        {/* The X on hover rejects this day's run only (it is not moved to another day). */}
                                        <button
                                          type="button"
                                          className="g-solid absolute -top-1.5 -end-1.5 z-10 grid h-6 w-6 place-items-center rounded-full border border-g-hair text-g-muted opacity-0 shadow-sm transition-opacity hover:text-g-text focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent group-hover:opacity-100"
                                          aria-label={t('Reject the run of {day}', { day: formatDayLabel(cell.date) })}
                                          title={t('Reject this run')}
                                          disabled={autofill.busyIds.includes(cell.athleteId)}
                                          onClick={() => void autofill.rejectDay(cell.athleteId, cell.date)}
                                          data-testid="ghost-reject"
                                        >
                                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                </Popover.Anchor>
                                <Popover.Portal>
                                  <Popover.Content
                                    side="bottom"
                                    align="center"
                                    sideOffset={8}
                                    collisionPadding={12}
                                    dir="rtl"
                                    className="g-solid z-[65] w-80 max-w-[calc(100vw-1.5rem)] rounded-g-md border border-g-hair p-3 shadow-lg"
                                  >
                                    {renderEditor(cell.athleteId, cell.date)}
                                  </Popover.Content>
                                </Popover.Portal>
                              </Popover.Root>
                            ) : null}
                            {isRest ? <RestBlock label={t('Cancel rest day on {day}', { day: formatDayLabel(cell.date) })} onCancel={() => void toggleRestDay(cell.athleteId, cell.date, false)} /> : null}
                            {echoItem && !away ? (
                              <button
                                type="button"
                                className="flex min-h-11 w-full min-w-0 flex-col items-start gap-0.5 rounded-g-sm border border-dashed border-g-hair-strong px-2 py-1.5 text-start opacity-75 transition-opacity hover:border-g-accent hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent"
                                aria-label={t('Like last week: {name}. Schedule for {athlete} on {day}', { name: echoItem.name, athlete: row.name, day: formatDayLabel(cell.date) })}
                                title={t('Like last week. Click to schedule')}
                                data-testid="board-echo-chip"
                                onClick={() => void placeTemplate({ templateId: echoItem.templateId, name: echoItem.name, athleteId: cell.athleteId, date: cell.date })}
                              >
                                <span className="line-clamp-2 min-w-0 break-words t-small font-semibold leading-tight text-g-muted">{echoItem.name}</span>
                                <span className="inline-flex min-w-0 items-center gap-1 t-caption g-muted">
                                  <History className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  <span className="truncate">{t('Like last week')}</span>
                                </span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              data-cell-add=""
                              className="mt-auto inline-flex min-h-11 w-full items-center justify-center rounded-g-sm text-g-muted hover:bg-white/5 hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent"
                              aria-label={t('Schedule a workout for {name} on {day}', { name: row.name, day: formatDayLabel(cell.date) })}
                              title={t('Schedule workout')}
                              onClick={(event) => {
                                // Ctrl/⌘ or Shift (or a brush in hand): the cell's own click handler takes it.
                                if (brush || event.ctrlKey || event.metaKey || event.shiftKey) return;
                                clearSelection();
                                setPicker({ kind: 'place', athleteId: cell.athleteId, date: cell.date });
                              }}
                            >
                              <Plus className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <BoardLibraryPanel
          layout={libraryLayout}
          onLayoutChange={setLibraryLayout}
          athletes={athletes}
          focus={libraryFocus}
          templates={activeTemplates}
          folders={folders}
          favorites={prefs.favorites}
          recent={prefs.recent}
          onToggleFavorite={prefs.toggleFavorite}
          isDragging={isActive}
          onBeginDrag={(template, event) => begin({ kind: 'template', templateId: template.templateId, name: template.name }, event)}
          onBrush={toggleBrush}
          brushId={brush?.templateId ?? null}
          onCompare={(template) => setCompareId(template.templateId)}
          suggestions={hasSuggestionsTab ? {
            count: suggestionCount,
            content: (
              <SuggestionsPanel autofill={autofill} rows={visibleRows} highlightedId={highlightedCardId} onHoverAthlete={setHoveredAthleteId} />
            ),
          } : null}
          tab={sideTab}
          onTabChange={setSideTab}
        />
      </div>
      ) : null}

      {isDesktop && brush ? (
        <div
          className="g-solid sticky bottom-3 z-40 flex min-w-0 flex-wrap items-center gap-2 rounded-g-md border border-g-accent/50 px-3 py-2 shadow-lg"
          role="region"
          aria-label={t('Brush')}
          data-testid="board-brush-bar"
        >
          <Paintbrush className="h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate t-small font-semibold text-g-text" aria-live="polite">
            {t('Brush: {name}. Click days to schedule it, Esc to stop.', { name: brush.name })}
          </span>
          <button type="button" className="g-btn g-btn-sm" onClick={() => setBrush(null)} data-testid="board-brush-stop">{t('Stop')}</button>
        </div>
      ) : null}

      <LibraryCompareSheet
        template={compareTemplate}
        rows={compareRows}
        onOpenChange={(open) => { if (!open) setCompareId(null); }}
        onBrush={(template) => toggleBrush(template)}
      />

      {isDesktop && selecting ? (
        <div
          className="g-solid sticky bottom-3 z-40 flex min-w-0 flex-wrap items-center gap-2 rounded-g-md border border-g-accent/50 px-3 py-2 shadow-lg"
          role="region"
          aria-label={t('Selected cells')}
          data-testid="board-selection-bar"
        >
          <span className="g-num min-w-0 flex-1 t-small font-semibold text-g-text" aria-live="polite">
            {tn(selectedCells.length, '{count} cell selected', '{count} cells selected')}
          </span>
          <button type="button" className="g-btn g-btn-sm" onClick={clearSelection} data-testid="board-selection-clear">{t('Clear selection')}</button>
          <button type="button" className="g-btn g-btn-sm g-btn-accent" onClick={() => setPicker({ kind: 'many' })} data-testid="board-selection-pick">
            {t('Choose a workout for all')}
          </button>
        </div>
      ) : null}

      {isDesktop ? (
        <p className="g-small g-muted m-0">
          {t('Drag a workout to another day to move it. Or open it for “Move to…”, and use + to schedule on a day.')}
          {' '}
          {t('Ctrl/⌘-click cells to pick several, Shift-click for a block, then choose one workout for all.')}
        </p>
      ) : null}

      {drag ? (
        <div
          className="pointer-events-none fixed z-[80] max-w-56 rounded-g-md border border-g-hair bg-g-bg/95 px-3 py-2 shadow-lg"
          style={{ left: drag.x + 14, top: drag.y + 14 }}
          aria-hidden="true"
        >
          <span className="block truncate text-sm font-semibold text-g-text">{drag.payload.name}</span>
          {preview?.label ? (
            <span className={`g-small block ${preview.valid ? 'text-g-accent' : 'text-missed'}`}>{preview.label}</span>
          ) : null}
          {dragNumbers?.workout ? <span className="g-small g-num block text-g-text" data-testid="drag-numbers">{dragNumbers.workout}</span> : null}
          {dragNumbers?.week ? (
            <span className={`g-small g-num block ${dragNumbers.over ? 'text-partial' : 'g-muted'}`}>{dragNumbers.week}</span>
          ) : null}
          {dragNumbers?.warnings.map((warning) => (
            <span key={warning} className="g-small block text-partial" data-testid="drag-load-warning">⚠ {warning}</span>
          ))}
        </div>
      ) : null}

      <WorkoutPickerSheet
        open={picker !== null}
        onOpenChange={(open) => { if (!open) setPicker(null); }}
        title={picker?.kind === 'replace' ? t('Replace {name}', { name: picker.assignment.name }) : t('Add a workout')}
        description={picker?.kind === 'replace'
          ? `${athleteName(picker.assignment.athleteId)} · ${formatDayLabel(picker.assignment.scheduledDate.slice(0, 10))}`
          : picker?.kind === 'many'
            ? tn(selectedCells.length, '{count} cell selected', '{count} cells selected')
            : picker ? `${athleteName(picker.athleteId)} · ${formatDayLabel(picker.date)}` : ''}
        templates={activeTemplates}
        folders={folders}
        favorites={prefs.favorites}
        recent={prefs.recent}
        onToggleFavorite={prefs.toggleFavorite}
        onPick={(template) => {
          if (!picker) return;
          if (picker.kind === 'replace') {
            void replaceWorkout(picker.assignment, template);
            return;
          }
          if (picker.kind === 'many') {
            const batch = selectionBatch(template.templateId, template.name);
            setPicker(null);
            clearSelection();
            void scheduleBatch(batch);
            return;
          }
          const target = picker;
          setPicker(null);
          void placeTemplate({ templateId: template.templateId, name: template.name, athleteId: target.athleteId, date: target.date });
        }}
        onMoreOptions={picker?.kind === 'place' ? () => { const target = picker; setPicker(null); onScheduleCell(target.athleteId, target.date); } : undefined}
        onRestDay={picker?.kind === 'place' ? () => { const target = picker; setPicker(null); void toggleRestDay(target.athleteId, target.date, true); } : undefined}
      />
      <DuplicateWorkoutDialog
        open={duplicateTarget !== null}
        name={duplicateTarget?.name ?? ''}
        fromDate={(duplicateTarget?.scheduledDate ?? '').slice(0, 10)}
        today={today}
        busy={actionBusy}
        error={duplicateError}
        onCancel={() => setDuplicateTarget(null)}
        onConfirm={(date) => duplicateTarget && void duplicateWorkout(duplicateTarget, date)}
      />
      <RemoveWorkoutDialog
        open={removeTarget !== null}
        name={removeTarget?.name ?? ''}
        athlete={removeTarget ? athleteName(removeTarget.athleteId) : ''}
        date={(removeTarget?.scheduledDate ?? '').slice(0, 10)}
        busy={actionBusy}
        onCancel={() => setRemoveTarget(null)}
        onConfirm={() => removeTarget && void removeWorkout(removeTarget)}
      />

      {!isDesktop ? (
        <BottomSheet
          open={editing !== null && editorGroup(editing).length > 0}
          onOpenChange={(open) => { if (!open) setEditing(null); }}
          title={editing && editorGroup(editing)[0]?.kind === 'long' ? t('Edit the long run') : t('Edit the suggested run')}
          size="md"
          data-testid="suggestion-editor-sheet"
        >
          {editing ? renderEditor(editing.athleteId, editing.date, true) : null}
        </BottomSheet>
      ) : null}

      {!isDesktop ? (
        <BottomSheet
          open={suggestionsSheetOpen && hasSuggestionsTab}
          onOpenChange={setSuggestionsSheetOpen}
          title={t('Suggestions for this week')}
          size="lg"
          data-testid="suggestions-sheet"
        >
          <SuggestionsPanel autofill={autofill} rows={visibleRows} compact />
        </BottomSheet>
      ) : null}

      <WeeklyTargetsSheet
        open={targetsOpen}
        onOpenChange={setTargetsOpen}
        clubId={clubId}
        coachEmail={coachEmail}
        weekStart={weekStart}
        today={today}
        rows={visibleRows.map((row) => ({ athleteId: row.athleteId, name: row.name }))}
        groupActive={Boolean(groupId)}
        onSaved={(savedWeek) => { if (savedWeek === weekStart) void autofill.reloadContext(); }}
      />

      <BoardToast key={toast?.id ?? 0} toast={toast} onDismiss={dismissToast} />
    </section>
  );
}

type BoardChipButtonProps = {
  chip: BoardChip<AssignedWorkout>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dimmed: boolean;
  isDragging: () => boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  consumeDropClick: () => boolean;
  onShowInList: () => void;
  onToggleKey: () => void;
  athleteName: string;
  onAction: (action: BoardMenuAction) => void;
  /** Hover preview on a mouse; off while dragging and on touch screens. */
  previewEnabled: boolean;
  /** E3: "+ / −" in the preview, for an editable workout today or later. */
  onQuickEdit?: (direction: 1 | -1) => void;
};

function BoardChipButton({
  chip,
  open,
  onOpenChange,
  dimmed,
  isDragging,
  onPointerDown,
  consumeDropClick,
  onShowInList,
  onToggleKey,
  athleteName,
  onAction,
  previewEnabled,
  onQuickEdit,
}: BoardChipButtonProps) {
  const [hovered, setHovered] = useState(false);
  const ref = useTouchDragGuard<HTMLButtonElement>(isDragging);
  const assignment = chip.assignment;
  const steps = assignment.resolvedSteps ?? [];
  // The cell shows the code and the workout's profile; the name stays in the label and the hover preview.
  const code = splitCodeTotal(liveWorkoutCode({ ...assignment, steps }));
  // Enter and Space open the menu through the trigger's own key handling; a click that follows
  // such a key press is skipped. Screen-reader clicks (no key press) still open it.
  const keyToggledRef = useRef(false);
  const onClick = () => {
    if (consumeDropClick()) return;
    if (keyToggledRef.current) {
      keyToggledRef.current = false;
      return;
    }
    onOpenChange(!open);
  };
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
     <HoverCard.Root open={hovered && previewEnabled && !open && !chip.pending} onOpenChange={setHovered} openDelay={350} closeDelay={80}>
      <HoverCard.Trigger asChild>
      <div className="min-w-0">
      <DropdownMenuTrigger asChild>
        <button
          ref={ref}
          type="button"
          disabled={chip.pending}
          className={`@container flex min-h-11 w-full min-w-0 select-none flex-col items-start gap-0.5 rounded-g-sm border border-g-hair bg-white/[0.04] px-2 py-1.5 text-start [-webkit-touch-callout:none] hover:border-g-hair-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent ${chip.movable ? 'cursor-grab active:cursor-grabbing' : ''} ${dimmed ? 'opacity-40' : ''} ${chip.pending ? 'animate-pulse' : ''}`}
          aria-label={chip.isKey ? t('{name}, {status}, key session. Open actions', { name: chip.name, status: chip.statusLabel }) : t('{name}, {status}. Open actions', { name: chip.name, status: chip.statusLabel })}
          onPointerDown={(event) => {
            // Keeps the menu from opening on press, so a press can become a drag; a click opens it.
            event.preventDefault();
            keyToggledRef.current = false;
            onPointerDown(event);
          }}
          onClick={onClick}
          onKeyDown={(event) => {
            keyToggledRef.current = event.key === 'Enter' || event.key === ' ';
          }}
          onContextMenu={(event) => event.preventDefault()}
        >
          <span className="flex w-full min-w-0 items-start gap-1">
            {chip.movable ? <GripVertical className="mt-0.5 h-3 w-3 shrink-0 text-g-muted" aria-hidden="true" /> : null}
            {code.head ? (
              <bdi dir="ltr" className="g-num min-w-0 flex-1 truncate text-start t-small font-semibold leading-tight text-g-text" title={chip.name} data-testid="board-chip-code">
                {code.head}
                {code.total ? <span className="hidden font-normal text-g-muted @[10rem]:inline">{code.total}</span> : null}
              </bdi>
            ) : (
              <span className="line-clamp-2 min-w-0 flex-1 break-words t-small font-semibold leading-tight text-g-text">{chip.name}</span>
            )}
            {chip.isKey ? <Star className="mt-0.5 h-3 w-3 shrink-0 fill-current text-partial" aria-hidden="true" /> : null}
          </span>
          {code.head && steps.length > 0 ? <StepsStructureBar steps={steps} height={14} className="w-full" /> : null}
          <span className={`inline-flex min-w-0 items-center gap-1 t-caption font-medium ${TONE_TEXT[chip.tone]}`}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${TONE_DOT[chip.tone]}`} aria-hidden="true" />
            <span className="truncate">{chip.statusLabel}</span>
            <GarminChipMark assignment={assignment} />
            <ReviewPendingMark assignment={assignment} />
          </span>
        </button>
      </DropdownMenuTrigger>
      </div>
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content
          side="bottom"
          align="center"
          sideOffset={8}
          collisionPadding={12}
          dir="rtl"
          className="g-solid z-[65] w-72 max-w-[calc(100vw-1.5rem)] rounded-g-md border border-g-hair p-3 shadow-lg"
        >
          <BoardChipPreview assignment={assignment} athleteName={athleteName} statusLabel={chip.statusLabel} onQuickEdit={onQuickEdit} />
        </HoverCard.Content>
      </HoverCard.Portal>
     </HoverCard.Root>
      <DropdownMenuContent align="start" sideOffset={6} className="z-[60] w-56" data-testid="board-chip-menu">
        <ChipMenuItems
          assignment={assignment}
          pending={chip.pending}
          onAction={(action) => { onOpenChange(false); onAction(action); }}
          onToggleKey={() => { onOpenChange(false); onToggleKey(); }}
          onShowInList={() => { onOpenChange(false); onShowInList(); }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
