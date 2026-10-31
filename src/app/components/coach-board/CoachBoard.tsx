import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useNavigate } from 'react-router';
import * as HoverCard from '@radix-ui/react-hover-card';
import * as Popover from '@radix-ui/react-popover';
import { ChevronLeft, ChevronRight, GripVertical, History, Library, Megaphone, MoreHorizontal, Paintbrush, Plus, Search, Sparkles, Star, X } from 'lucide-react';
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
  applyWeekAutofill,
  assignPlannedWorkout,
  assignWorkoutTemplate,
  cancelAssignment,
  createWorkoutTemplate,
  getWorkoutTemplatesLastScheduled,
  returnAssignmentToDraft,
  getWorkoutTemplateFolders,
  renameWorkoutTemplateFolder,
  rescheduleAssignment,
  sendAssignmentToGarmin,
  updateAssignmentContent,
} from '../../api/coach';
import { formatCoachDeliveryFailure } from '../../utils/garminDelivery';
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
import { eventsForAthlete, eventsOnDate } from '../calendar-events/calendar-events';
import { isDayInSelection, type RangeSelection } from '../planning/range-ops';
import { GarminBulkSend } from './GarminBulkSend';
import { AppSelect, BottomSheet, GlassAvatar, GlassCard } from '../glass';
import { BoardLibraryPanel, useLibraryLayout, type SidePanelTab } from './BoardLibraryPanel';
import { SuggestionsPanel, useSuggestionCards } from './SuggestionsPanel';
import { panelCount } from './suggestions-panel.ts';
import { LIBRARY_PATH, buildAssignFlowPath, buildAssignWorkoutPath, buildCardActionPath, libraryActionState, readAssignFlowPreset } from '../planning/assign-athlete-link';
import { EMPTY_SELECTION, FamilyBrowser, type BrowserSelection } from '../planning/FamilyBrowser';
import { CELL_DRAG_TYPE, TEMPLATE_DRAG_TYPE, type CellChoice } from '../planning/FamilyMatrixPane';
import { CellBuilderDialog } from '../planning/CellBuilderDialog';
import type { CatalogCell, CatalogForm } from '../planning/workout-catalog';
import { toPlanSteps } from '../planning/workout-builder-state';
import { blocksCode, blocksToSteps, type WorkoutBlock } from '../planning/workout-blocks';
import { lastUseByTemplate, referencePace } from './assign-flow';
import { boardRunsByAthlete, catalogEntry, cellTemplate, templateUsage, typeFolderId, type ScheduledHistoryItem } from './assign-families';
import { BoardFitLens, PlanTable, useLensSize, type LensPlanTable, type LensTable } from './BoardFitLens';
import { NameColumnResizer, useNameColumnWidth } from './name-column';
import { BoardCommandPalette } from './BoardCommandPalette';
import { cellSummary } from './board-cell';
import { WorkoutTypeTag } from './LibraryRecipeCard';
import type { AthletePaceContext } from './athlete-estimate';
import { isPaletteShortcut, lastWeekTemplateIds, shiftCellKeys } from './command-palette';
import { groupLensRows, lensColumns, lensFooter, lensRow, type LensRow } from './fit-lens';
import { actualLens, type ActualLensCell } from './fit-lens-actual';
import { fetchWorkoutDetails } from '../../api/runcompare';
import type { WorkoutStep } from '../../api/planning-contracts';
import { estimateWorkoutForAthlete } from './athlete-estimate';
import { weekEffect } from './library-focus';
import { libraryItemType } from './library-search';
import { dropLoadWarnings, LOAD_WARNING_LABELS } from './load-warnings';
import { readAddressParam, replaceAddressParam } from '../../utils/addressParam';
import { formatPace, formatPlannedDistance } from '../../utils/formatters';
import { cn } from '../ui/utils';
import { WorkoutPickerSheet } from './WorkoutPickerSheet';
import { DuplicateWorkoutDialog } from './BoardActionDialogs';
import { BoardProposalCard, BoardWorkoutCard } from './BoardWorkoutCard';
import { BoardChipPreview } from './BoardChipPreview';
import { GarminChipMark, LastWeekShadows, ReviewPendingMark, TONE_DOT, TONE_TEXT } from './BoardChipParts';
import { MobileWeekBoard } from './MobileWeekBoard';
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
import { describeContentSave, isOnAthleteWatch, replaceAssignment as mergeAssignment } from '../planning/assignment-edit';
import { liveWorkoutCode } from '../planning/workout-code';
import { useWeekAutofill } from './useWeekAutofill';
import { AthleteWeekFlags, AthleteWeekSummary, GhostChip, RestBlock, SuggestionEditor } from './WeekAutofillParts';
import { RaceDayEditor, RaceGhostChip, RaceGoalMarker } from './RaceDayParts';
import { WeeklyTargetsSheet } from './WeeklyTargetsSheet';
import { ghostLabel } from './week-autofill-view.ts';
import { dayIndex, type AutofillSuggestion } from './week-autofill.ts';
import type { ProposalTemplate } from './week-proposal.ts';
import { proposalPool, proposalWorkoutSteps } from './week-proposal-catalog.ts';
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
import { AssignFlow } from './AssignFlow';
import { PlanReadyComposer } from './PlanReadyComposer';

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
  /** Training groups; with their members the fit lens groups its rows by group. */
  groups?: ReadonlyArray<{ groupId: string; name: string; memberAthleteIds?: ReadonlyArray<string> }>;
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
  /** Open this athlete's race-day plan once the board has it (the coach inbox's "Race-day plan"). */
  openRacePlan?: { athleteId: string; date: string } | null;
  /** "Select days" mode: tapping a day header picks the range (first and last day). */
  rangeSelection?: RangeSelection;
  onToggleRangeDay?: (date: string) => void;
  /** The coach's שיבוץ tab: only the assign flow, as a page (its data and toasts come from the board). */
  assignPage?: boolean;
};

let toastCounter = 0;

// The seven days share the width the athletes column leaves (fixed table layout, so a long workout name truncates
// instead of widening its day). The board scrolls sideways only when a day would drop below this.
const BOARD_DAY_MIN = 64;

const OPEN_CARD_PARAM = 'card';
/** The open workout card (its assignment id): a reload, back, or the end of החלפת אימון / שכפול opens it again. */
const OPEN_WORKOUT_PARAM = 'workout';

/** A click on a link leaves the board: the open card stays in the address, so back returns to it. */
function keepCardOnLeave(event: { target: EventTarget | null; preventDefault: () => void }) {
  if ((event.target as Element | null)?.closest?.('a[href]')) event.preventDefault();
}
export function parseOpenCard(value: string | null): { athleteId: string; date: string } | null {
  const match = /^(\d{4}-\d{2}-\d{2})~(.+)$/.exec(value ?? '');
  return match ? { date: match[1], athleteId: match[2] } : null;
}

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
  openRacePlan,
  rangeSelection = null,
  onToggleRangeDay,
  assignPage = false,
}: CoachBoardProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const isDesktop = useIsDesktopShell();
  // S7-05: the Library panel is open on desktop from the start; on a phone it opens on demand.
  const { layout: libraryLayout, setLayout: setLibraryLayout } = useLibraryLayout(isDesktop);
  const libraryOpen = libraryLayout.open;
  const [folders, setFolders] = useState<WorkoutTemplateFolder[]>([]);
  // The שיבוץ tab opened from the Library (a workout) or from a board day (an athlete and a day).
  const [assignPreset] = useState(() => (assignPage ? readAssignFlowPreset(window.location.search) : null));
  // The week the flow opened on: החלפת אימון / שכפול close back onto the card there.
  const [openedWeek] = useState(weekStart);
  const prefs = useLibraryPrefs();
  // S7-07 / S7-06: the picker sheet serves "+" in a cell (place) and the menu's "Replace".
  // Several selected cells take their workout from the command palette (board studio 4).
  const [picker, setPicker] = useState<{ kind: 'place'; athleteId: string; date: string } | { kind: 'replace'; assignment: AssignedWorkout } | { kind: 'targets' } | null>(null);
  // Board studio 4: the command palette (/ or Ctrl/⌘+K).
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [selectedCells, setSelectedCells] = useState<string[]>([]);
  // Brush mode: a Library workout "in hand"; each click on a day (today or later) schedules it there.
  const [brush, setBrush] = useState<{ templateId: string; name: string } | null>(null);
  // Board studio 3: the open Library card is the workout "armed" for the targets (Enter assigns it); the one
  // pointed at shows as ghosts on them. The fit lens shows that workout, or a day / workout picked on the board.
  const [openTemplate, setOpenTemplate] = useState<WorkoutTemplate | null>(null);
  const [hoverTemplate, setHoverTemplate] = useState<WorkoutTemplate | null>(null);
  const [lensPick, setLensPick] = useState<{ kind: 'day'; date: string } | { kind: 'assignment'; id: string } | null>(null);
  const [actuals, setActuals] = useState<ReadonlyMap<string, 'loading' | 'none' | { columns: string[]; cells: ActualLensCell[] }>>(new Map());
  const lensSize = useLensSize();
  // The athletes column keeps the width the coach dragged it to; the lines under a name wrap inside it.
  const nameColumn = useNameColumnWidth();
  const nameColumnStyle = { width: nameColumn.width, minWidth: nameColumn.width, maxWidth: nameColumn.width };
  const selectionAnchorRef = useRef('');
  const [duplicateTarget, setDuplicateTarget] = useState<AssignedWorkout | null>(null);
  const [duplicateError, setDuplicateError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  // The one workout card: a click, a right-click or a tap on a workout opens it (phone and desktop alike).
  const [cardId, setCardId] = useState<string | null>(() => (assignPage ? null : readAddressParam(OPEN_WORKOUT_PARAM)));
  useEffect(() => { if (!assignPage) replaceAddressParam(OPEN_WORKOUT_PARAM, cardId); }, [assignPage, cardId]);
  const [toast, setToast] = useState<BoardToastState | null>(null);
  // "The plan is ready" composer (the assign flow is its own page, reached from the Library).
  const [planReadyOpen, setPlanReadyOpen] = useState(false);
  const board = useMemo(() => buildCoachBoard(athletes, assignments, weekStart), [assignments, athletes, weekStart]);
  const [search, setSearch] = useState('');
  const visibleRows = useMemo(() => filterRowsByName(board.rows, search), [board.rows, search]);
  // The open card's workout, live: a save, a send or a move shows in it at once; gone from the week, it closes.
  const cardChip = useMemo(() => {
    if (!cardId) return null;
    for (const row of board.rows) {
      for (const cell of row.cells) {
        const found = cell.chips.find((chip) => chip.id === cardId);
        if (found) return found;
      }
    }
    return null;
  }, [board.rows, cardId]);
  // Week autofill: ghost suggestions, the week summary per athlete, approval. Only the coach's approval saves.
  // The open suggestion card is kept in the address (`?card=date~athlete`): back from a workout page reopens it.
  const [editing, setEditing] = useState<{ athleteId: string; date: string } | null>(() => parseOpenCard(readAddressParam(OPEN_CARD_PARAM)));
  useEffect(() => { replaceAddressParam(OPEN_CARD_PARAM, editing ? `${editing.date}~${editing.athleteId}` : null); }, [editing]);
  const [raceEditing, setRaceEditing] = useState<{ athleteId: string; date: string } | null>(null);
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
  const notifyFlow = useCallback((message: string, tone: 'success' | 'error') => showToast({ message, tone }), [showToast]);
  const favoriteSet = useMemo(() => new Set(prefs.favorites), [prefs.favorites]);
  // The families tab beside the board: the Library's families and matrix; a cell drags onto an athlete's day.
  const [familySelection, setFamilySelection] = useState<BrowserSelection>(EMPTY_SELECTION);
  const [cellCreated, setCellCreated] = useState<WorkoutTemplate[]>([]);
  const [cellBusy, setCellBusy] = useState(false);
  // "Edit" on an unsaved cell in the families tab: the block builder, to add another set.
  const [builderCell, setBuilderCell] = useState<CellChoice | null>(null);
  const [cellDropKey, setCellDropKey] = useState<string | null>(null);
  // Right click on a day: "assign from the Library" opens the שיבוץ tab with that athlete and day.
  const [cellMenu, setCellMenu] = useState<{ athleteId: string; date: string; x: number; y: number } | null>(null);
  const [history, setHistory] = useState<ScheduledHistoryItem[]>([]);
  useEffect(() => {
    if (assignPage) return undefined;
    let cancelled = false;
    getWorkoutTemplatesLastScheduled(clubId)
      .then((response) => { if (!cancelled) setHistory(response.items ?? []); })
      .catch(() => { /* The families still show; only the usage line stays empty. */ });
    return () => { cancelled = true; };
  }, [assignPage, clubId]);
  const familyTemplates = useMemo(() => {
    const known = new Set(activeTemplates.map((template) => template.templateId));
    return [...activeTemplates, ...cellCreated.filter((template) => !known.has(template.templateId))];
  }, [activeTemplates, cellCreated]);
  const familyUsage = useMemo(() => templateUsage(history, lastUseByTemplate(assignments)), [assignments, history]);
  const familyReference = useMemo(() => referencePace(athletes), [athletes]);
  // The week proposal picks quality from the Library and the catalog (ה7), sized for each athlete's paces.
  const addCreatedTemplates = useCallback((saved: WorkoutTemplate[]) => setCellCreated((current) => [...current, ...saved]), []);
  const proposalTemplates = useMemo(() => {
    const paces = new Map(athletes.map((athlete) => [athlete.athleteId, athlete.pace]));
    const cache = new Map<string, ProposalTemplate[]>();
    return (athleteId: string) => {
      const cached = cache.get(athleteId);
      if (cached) return cached;
      const sized = proposalPool(activeTemplates, paces.get(athleteId) ?? familyReference);
      cache.set(athleteId, sized);
      return sized;
    };
  }, [activeTemplates, athletes, familyReference]);
  const autofill = useWeekAutofill({
    clubId, coachEmail, weekStart, today, rows: visibleRows, assignments, onAssignmentsChange, showToast, onReload, events, proposalTemplates,
    folders, onTemplatesCreated: addCreatedTemplates,
  });
  /** A race's goal time or distance is added in the race's own dialog. */
  const openRaceEvent = onEventClick
    ? (eventId: string) => {
      const event = events.find((item) => item.eventId === eventId);
      if (event) onEventClick(event);
    }
    : undefined;
  // The suggestions tab beside the Library (a bottom sheet on a phone): always there, so easy runs can be
  // filled for any week the board shows.
  const suggestionCards = useSuggestionCards(autofill, visibleRows);
  const weekPlanOf = useCallback((athleteId: string) => autofill.results.get(athleteId), [autofill.results]);
  const suggestionCount = panelCount(suggestionCards);
  const [sideTab, setSideTab] = useState<SidePanelTab>('library');
  const [suggestionsSheetOpen, setSuggestionsSheetOpen] = useState(false);
  const [hoveredAthleteId, setHoveredAthleteId] = useState<string | null>(null);
  const [highlightedCardId, setHighlightedCardId] = useState<string | null>(null);
  const pointAtCard = (athleteId: string) => {
    setHighlightedCardId(athleteId);
    if (isDesktop) setSideTab('suggestions');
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
  const scheduleBatch = useCallback(async (items: ReadonlyArray<BatchItem>, skipped = 0) => {
    const requests = items.filter((item) => item.athleteIds.length > 0);
    const skippedNote = skipped > 0 ? ` · ${tn(skipped, '{count} day with a workout skipped', '{count} days with a workout skipped')}` : '';
    if (requests.length === 0) {
      if (skipped > 0) showToast({ message: tn(skipped, 'The day already has a workout: skipped', 'All {count} days already have a workout: skipped'), tone: 'error' });
      return;
    }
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
      showToast({ message: `${tn(created.length, '{count} workout scheduled', '{count} workouts scheduled')}${skippedNote}`, tone: 'success', onUndo });
    } else if (created.length > 0) {
      const failed = requests.reduce((sum, item, index) => sum + (results[index].status === 'rejected' ? item.athleteIds.length : 0), 0);
      showToast({ message: t('{count} scheduled, {failed} failed: {message}', { count: created.length, failed, message: toApiError(failure.reason).message }), tone: 'error', onUndo });
    } else {
      showToast({ message: t('Could not schedule: {message}', { message: toApiError(failure.reason).message }), tone: 'error' });
    }
  }, [onAssignmentsChange, owner, prefs.markUsed, showToast, undoChange]);

  // E1: the selected cells (today and later) as one request per day. A day that already has a workout is
  // skipped (board studio: group assignment never stacks a second workout on a day).
  const takenKeys = useMemo(() => new Set(board.rows.flatMap((row) => row.cells
    .filter((cell) => cell.chips.length > 0)
    .map((cell) => boardCellKey(cell.athleteId, cell.date)))), [board.rows]);
  const selectionSkipped = useMemo(() => selectedCells.filter((key) => takenKeys.has(key)).length, [selectedCells, takenKeys]);
  const selectionBatch = useCallback((templateId: string, name: string): BatchItem[] =>
    groupCellsByDate(cellsFromKeys(selectedCells.filter((key) => !takenKeys.has(key))), today)
      .map((group) => ({ templateId, name, ...group })), [selectedCells, takenKeys, today]);
  const clearSelection = useCallback(() => {
    setSelectedCells([]);
    selectionAnchorRef.current = '';
  }, []);

  useEffect(() => { clearSelection(); }, [clearSelection, groupId, weekStart]);

  // The Library card's action row: assign to the selected targets, edit or duplicate in the Library, rename folders.
  const assignToSelection = useCallback((template: WorkoutTemplate) => {
    if (selectedCells.length === 0) return;
    const batch = selectionBatch(template.templateId, template.name);
    const skipped = selectionSkipped;
    clearSelection();
    void scheduleBatch(batch, skipped);
  }, [clearSelection, scheduleBatch, selectedCells.length, selectionBatch, selectionSkipped]);
  const openInLibrary = useCallback((kind: 'edit' | 'duplicate', template: WorkoutTemplate) => {
    navigate(LIBRARY_PATH, {
      state: withBackNavigation(libraryActionState(kind, template.templateId), { to: `${window.location.pathname}${window.location.search}`, label: t('Calendar') }),
    });
  }, [navigate]);
  const renameFolder = useCallback(async (folderId: string, name: string) => {
    try {
      const saved = await renameWorkoutTemplateFolder(folderId, { ...owner, name });
      setFolders((current) => current.map((folder) => (folder.folderId === folderId ? { ...folder, ...saved, name: saved?.name ?? name } : folder)));
      return true;
    } catch (error) {
      showToast({ message: toApiError(error).message, tone: 'error' });
      return false;
    }
  }, [owner, showToast]);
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
      const skipped = selectionSkipped;
      clearSelection();
      await scheduleBatch(batch, skipped);
      return;
    }
    await placeTemplate({ templateId: result.templateId, name: payload.name, athleteId: result.athleteId, date: result.date });
  }, [assignments, autofill.moveSuggestion, clearSelection, selectionSkipped, onAssignmentsChange, owner, placeTemplate, scheduleBatch, selectedCells, selectionBatch, showToast, undoChange]);

  // A matrix cell nobody saved yet: created in its type's folder, then scheduled like any Library workout.
  const createCellWorkout = useCallback(async (form: CatalogForm, cell: CatalogCell): Promise<WorkoutTemplate | null> => {
    setCellBusy(true);
    try {
      const saved = await createWorkoutTemplate({
        ...owner,
        clientRequestId: crypto.randomUUID(),
        name: cell.code,
        code: cell.code,
        notes: '',
        workoutType: form.type,
        folderId: typeFolderId(folders, form.type),
        steps: toPlanSteps(cell.steps),
      });
      setCellCreated((current) => [...current, saved]);
      return saved;
    } catch (err) {
      showToast({ message: t('Could not create the workout: {message}', { message: toApiError(err).message }), tone: 'error' });
      return null;
    } finally {
      setCellBusy(false);
    }
  }, [folders, owner, showToast]);

  // Easy and recovery cells are board runs (the week plan), not Library workouts.
  const placeCellRun = useCallback(async (form: CatalogForm, cell: CatalogCell, athleteId: string, date: string) => {
    const stand = cellTemplate(form, cell, owner);
    const runs = boardRunsByAthlete(stand, [{ athleteId, date }]);
    try {
      const response = await applyWeekAutofill({ ...owner, weekStart, athletes: [...runs.entries()].map(([id, list]) => ({ athleteId: id, runs: list })) });
      const created = response.items ?? [];
      onAssignmentsChange((current) => {
        const known = new Set(current.map((item) => item.assignedWorkoutId));
        return [...current, ...created.filter((item) => !known.has(item.assignedWorkoutId))];
      });
      const undo: BoardUndo = { kind: 'schedule', assignmentIds: created.map((item) => item.assignedWorkoutId), name: stand.name };
      showToast({
        message: t('{name} placed on the board for {athlete}', { name: stand.name, athlete: athleteName(athleteId) }),
        tone: 'success',
        onUndo: created.length > 0 ? () => void undoChange(undo) : undefined,
      });
    } catch (err) {
      showToast({ message: t('Could not schedule {name}: {message}', { name: stand.name, message: toApiError(err).message }), tone: 'error' });
    }
  }, [athleteName, onAssignmentsChange, owner, showToast, undoChange, weekStart]);

  // A matrix cell dropped on a day: its saved workout, a board run, or a new workout created on the way.
  const dropCatalogCell = useCallback(async (cellKey: string, saved: string, athleteId: string, date: string) => {
    const [templateId, name] = saved.split('\n');
    if (templateId) {
      await placeTemplate({ templateId, name: name || templateId, athleteId, date });
      return;
    }
    const entry = catalogEntry(cellKey);
    if (!entry) return;
    if (entry.form.boardOnly) {
      await placeCellRun(entry.form, entry.cell, athleteId, date);
      return;
    }
    const created = await createCellWorkout(entry.form, entry.cell);
    if (created) await placeTemplate({ templateId: created.templateId, name: created.name, athleteId, date });
  }, [createCellWorkout, placeCellRun, placeTemplate]);

  // "Assign to athletes" from the families tab: the flow opens at "עריכה" with this workout (this week); a catalog
  // shape reaches the Library only on "שיבוץ".
  const assignFromFamily = useCallback((choice: CellChoice) => {
    if (choice.template) {
      navigate(buildAssignFlowPath({ week: weekStart, templateId: choice.template.templateId }));
      return;
    }
    if (choice.family.form) navigate(buildAssignFlowPath({ week: weekStart, cellKey: choice.cell.key }));
  }, [navigate, weekStart]);

  useEffect(() => {
    const clear = () => setCellDropKey(null);
    window.addEventListener('dragend', clear);
    window.addEventListener('drop', clear);
    return () => {
      window.removeEventListener('dragend', clear);
      window.removeEventListener('drop', clear);
    };
  }, []);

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

  // Another copy of a workout on the given day: from its Library workout (or its planned snapshot), with its own content.
  const copyAssignment = useCallback(async (assignment: AssignedWorkout, date: string): Promise<AssignedWorkout[]> => {
    const source = duplicateSource(assignment);
    if (!source) throw new Error(t('This workout cannot be copied.'));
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
    return created;
  }, [onAssignmentsChange, owner]);

  const duplicateWorkout = useCallback(async (assignment: AssignedWorkout, date: string) => {
    if (!duplicateSource(assignment)) {
      setDuplicateError(t('This workout cannot be copied.'));
      return;
    }
    setActionBusy(true);
    setDuplicateError('');
    try {
      const created = await copyAssignment(assignment, date);
      setDuplicateTarget(null);
      const undo: BoardUndo = { kind: 'schedule', assignmentIds: created.map((item) => item.assignedWorkoutId), name: assignment.name };
      showToast({ message: describeDuplicated(assignment.name, date), tone: 'success', onUndo: created.length > 0 ? () => void undoChange(undo) : undefined });
    } catch (err) {
      setDuplicateError(toApiError(err).message);
    } finally {
      setActionBusy(false);
    }
  }, [copyAssignment, showToast, undoChange]);

  // הסרה from the card: at once, with an undo in the toast that puts the same workout back on its day.
  const removeWorkout = useCallback(async (assignment: AssignedWorkout) => {
    const day = assignment.scheduledDate.slice(0, 10);
    const wasOnWatch = isOnAthleteWatch(assignment);
    setActionBusy(true);
    try {
      await cancelAssignment(assignment.assignedWorkoutId, owner);
      onAssignmentsChange((current) => removeAssignments(current, [assignment.assignedWorkoutId]));
      showToast({
        message: describeRemoved(assignment.name),
        tone: 'success',
        onUndo: duplicateSource(assignment) ? () => {
          setToast((current) => (current ? { ...current, busy: true } : current));
          copyAssignment(assignment, day)
            .then(() => showToast({
              message: wasOnWatch
                ? t('{name} is back on {day}. Send it to Garmin again.', { name: assignment.name, day: formatDayLabel(day) })
                : t('{name} is back on {day}.', { name: assignment.name, day: formatDayLabel(day) }),
              tone: 'success',
            }))
            .catch((err) => {
              showToast({ message: t('Could not undo: {message}', { message: toApiError(err).message }), tone: 'error' });
              onReload();
            });
        } : undefined,
      });
    } catch (err) {
      showToast({ message: t('Could not remove {name}: {message}', { name: assignment.name, message: toApiError(err).message }), tone: 'error' });
    } finally {
      setActionBusy(false);
    }
  }, [copyAssignment, onAssignmentsChange, onReload, owner, showToast]);

  // עריכה from the card: the one editor's blocks, saved to this athlete's workout only (the watch follows).
  const saveBoardEdit = useCallback(async (assignment: AssignedWorkout, blocks: WorkoutBlock[]): Promise<string> => {
    const code = blocksCode(assignment.workoutType ?? '', blocks);
    try {
      const updated = await updateAssignmentContent(assignment.assignedWorkoutId, {
        ...assignmentContentPayload(assignment, owner),
        name: code || assignment.name,
        code,
        steps: toPlanSteps(blocksToSteps(blocks)),
      });
      onAssignmentsChange((current) => mergeAssignment(current, updated));
      const outcome = describeContentSave(updated, isOnAthleteWatch(assignment), athleteName(assignment.athleteId), null);
      showToast({ message: [outcome.message, outcome.garminWarning].filter(Boolean).join(' '), tone: outcome.garminWarning ? 'error' : 'success' });
      return '';
    } catch (err) {
      return toApiError(err).message;
    }
  }, [athleteName, onAssignmentsChange, owner, showToast]);

  // שליחה ל-Garmin from the card: one workout; a failure reads in the coach's words.
  const sendOne = useCallback(async (assignment: AssignedWorkout) => {
    try {
      const response = await sendAssignmentToGarmin(assignment.assignedWorkoutId);
      onAssignmentsChange((current) => current.map((item) => (item.assignedWorkoutId === assignment.assignedWorkoutId
        ? {
          ...item,
          deliveryStatus: response.deliveryStatus,
          lastDeliveryErrorCode: response.lastDeliveryErrorCode ?? null,
          garminWorkoutId: response.garminWorkoutId ?? item.garminWorkoutId,
          garminScheduleId: response.garminScheduleId ?? item.garminScheduleId,
        }
        : item)));
      if (response.deliveryStatus === 'failed') showToast({ message: formatCoachDeliveryFailure(response.lastDeliveryErrorCode), tone: 'error' });
      else showToast({ message: response.message || t('Garmin delivery updated.'), tone: 'success' });
    } catch (err) {
      showToast({ message: toApiError(err).message, tone: 'error' });
    }
  }, [onAssignmentsChange, showToast]);

  const returnToDraft = useCallback(async (assignment: AssignedWorkout) => {
    setActionBusy(true);
    try {
      const updated = await returnAssignmentToDraft(assignment.assignedWorkoutId, owner);
      onAssignmentsChange((current) => mergeAssignment(current, updated));
      showToast({ message: t('{name} is back to draft and off Garmin. Send it again when ready.', { name: assignment.name }), tone: 'success' });
    } catch (err) {
      showToast({ message: t('Could not return {name} to draft: {message}', { name: assignment.name, message: toApiError(err).message }), tone: 'error' });
    } finally {
      setActionBusy(false);
    }
  }, [onAssignmentsChange, owner, showToast]);

  const runMenuAction = (action: BoardMenuAction, assignment: AssignedWorkout) => {
    if (action === 'open') openAssignment(assignment);
    else if (action === 'replace') navigate(buildCardActionPath('replace', assignment, weekStart));
    else if (action === 'move') onMoveTo(assignment);
    else if (action === 'duplicate') navigate(buildCardActionPath('duplicate', assignment, weekStart));
    else if (action === 'draft') void returnToDraft(assignment);
    else void removeWorkout(assignment);
  };

  const { drag, begin, consumeDropClick, isActive } = useBoardDrag({
    onDrop: (payload, target) => void handleDrop(payload, target),
    scrollRef,
  });
  const dropResult = drag ? resolveBoardDrop(drag.payload, drag.target, assignments) : null;
  const basePreview = dropResult ? describeDropPreview(dropResult) : null;
  const selectionDrop = dropResult?.kind === 'schedule' && selectedCells.length > 1 && selectedCells.includes(boardCellKey(dropResult.athleteId, dropResult.date));
  const preview = basePreview && selectionDrop
    ? { ...basePreview, label: t('Schedule for the {count} selected cells', { count: selectedCells.length }) }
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
      // A race day suggests nothing but the race plan; a day the athlete is away suggests nothing.
      const blocked = eventsOnDate(eventsForAthlete(events, item.athleteId, groups), item.date)
        .some((event) => event.type === 'unavailable' || event.type === 'race');
      if (!blocked) shown.set(key, item);
    });
    return shown;
  }, [autofill.ghosts, autofill.restDaysFor, echo.echoes, events, groups]);
  const acceptAllEchoes = () => void scheduleBatch(groupEchoes(shownEchoes.values()));

  // Targets first: a click picks a cell, Ctrl/⌘-click adds one, Shift-click the block from the last picked cell;
  // past days are left out.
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
    const adding = event.ctrlKey || event.metaKey || event.shiftKey;
    const control = (event.target as HTMLElement).closest('button, a, input, [role="button"]');
    if (control && (!adding || !control.hasAttribute('data-cell-add'))) return;
    event.preventDefault();
    if (event.shiftKey && selectionAnchorRef.current) {
      const block = futureKeys(rectangleKeys(selectionAnchorRef.current, key, visibleIds, board.days));
      setSelectedCells((current) => mergeKeys(current, block));
      return;
    }
    if (futureKeys([key]).length === 0) return;
    setSelectedCells((current) => (adding
      ? toggleCellKey(current, key)
      : current.length === 1 && current[0] === key ? [] : [key]));
    selectionAnchorRef.current = key;
  };
  // A day header picks that day for everyone shown (Ctrl/⌘ adds it to the picked cells) and shows the day in the
  // lens; a past day is only shown.
  const toggleColumn = (date: string, adding = false) => {
    const column = futureKeys(columnKeys(date, visibleIds));
    setLensPick(openTemplate && column.length > 0 ? null : { kind: 'day', date });
    if (column.length === 0) return;
    setSelectedCells((current) => {
      const all = column.every((key) => current.includes(key));
      if (adding) return all ? current.filter((key) => !column.includes(key)) : mergeKeys(current, column);
      return all && current.length === column.length ? [] : column;
    });
  };
  // "The whole group": every athlete shown, on the days already picked (or the first day from today on).
  const selectWholeGroup = () => {
    const picked = [...new Set(cellsFromKeys(selectedCells).map((cell) => cell.date))];
    const days = picked.length > 0 ? picked : board.days.filter((date) => date >= today).slice(0, 1);
    setSelectedCells(futureKeys(days.flatMap((date) => columnKeys(date, visibleIds))));
  };
  const selecting = selectedCells.length > 0;
  const toggleBrush = (template: WorkoutTemplate) => {
    clearSelection();
    setBrush((current) => (current?.templateId === template.templateId ? null : { templateId: template.templateId, name: template.name }));
  };
  useEffect(() => {
    if (!brush) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setBrush(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [brush]);
  // Enter assigns the open Library workout to the picked targets (not while typing or on a button).
  useEffect(() => {
    if (!openTemplate || selectedCells.length === 0) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, button, a, [role="button"], [contenteditable="true"], [role="dialog"]')) return;
      event.preventDefault();
      assignToSelection(openTemplate);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [assignToSelection, openTemplate, selectedCells.length]);

  // / or Ctrl/⌘+K opens the command palette (/ not while typing).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target?.closest('input, textarea, select, [contenteditable="true"]'));
      if (!isPaletteShortcut(event, typing)) return;
      event.preventDefault();
      setPaletteOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const paletteLastWeek = useMemo(
    () => (paletteOpen ? lastWeekTemplateIds(assignments, cellsFromKeys(selectedCells)) : []),
    [assignments, paletteOpen, selectedCells],
  );
  // Enter: assign to the targets (none: the workout becomes the brush); Shift+Enter: assign, then the same
  // targets a day later, and the palette stays open for that day.
  const chooseFromPalette = (template: WorkoutTemplate, next: boolean) => {
    if (selectedCells.length === 0) {
      setBrush({ templateId: template.templateId, name: template.name });
      setPaletteOpen(false);
      return;
    }
    const batch = selectionBatch(template.templateId, template.name);
    void scheduleBatch(batch, selectionSkipped);
    if (next) {
      const moved = futureKeys(shiftCellKeys(selectedCells, 1));
      setSelectedCells(moved);
      selectionAnchorRef.current = moved[moved.length - 1] ?? null;
      return;
    }
    clearSelection();
    setPaletteOpen(false);
  };
  const paletteDays = [...new Set(cellsFromKeys(selectedCells).map((cell) => cell.date))];
  const paletteTargets = selectedCells.length > 0
    ? `${tn(selectedCells.length - selectionSkipped, '{count} target', '{count} targets')} · ${paletteDays.length === 1 ? formatDayLabel(paletteDays[0]) : tn(paletteDays.length, '{count} day', '{count} days')}${selectionSkipped > 0 ? ` · ${tn(selectionSkipped, '{count} will be skipped', '{count} will be skipped')}` : ''}`
    : t('No targets picked: Enter picks the workout up, then click days on the board to place it.');

  // ---- The fit lens ----------------------------------------------------------------------------------------
  const athleteById = useMemo(() => new Map(athletes.map((athlete) => [athlete.athleteId, athlete])), [athletes]);
  const isAway = useCallback((athleteId: string, date: string) => Boolean(date) && eventsOnDate(eventsForAthlete(events, athleteId, groups), date)
    .some((event) => event.type === 'unavailable'), [events, groups]);
  const lensTemplate = hoverTemplate ?? (lensPick ? null : openTemplate);
  const ghostTemplate = hoverTemplate ?? openTemplate;
  const planRows = useCallback((
    steps: ReadonlyArray<WorkoutStep>,
    workoutType: string | null | undefined,
    cells: ReadonlyArray<{ athleteId: string; date: string; excludeId?: string }>,
    onBoard: boolean,
  ): LensRow[] => {
    const days = new Set(cells.map((cell) => cell.date));
    return cells.map((cell) => {
      const athlete = athleteById.get(cell.athleteId);
      const name = athlete?.name ?? athleteName(cell.athleteId);
      return lensRow({
        athlete: { athleteId: cell.athleteId, name: days.size > 1 && cell.date ? `${name} · ${formatDayLabel(cell.date)}` : name, pace: athlete?.pace },
        steps,
        workoutType,
        date: cell.date,
        skipped: !onBoard && takenKeys.has(boardCellKey(cell.athleteId, cell.date)),
        unavailable: isAway(cell.athleteId, cell.date),
        assignments: cell.date ? assignments.filter((item) => item.athleteId === cell.athleteId && item.assignedWorkoutId !== cell.excludeId) : [],
        week: autofill.results.get(cell.athleteId),
        previousWeekKm: autofill.contextByAthlete.get(cell.athleteId)?.previousWeekTargetKm ?? null,
        alreadyInWeek: onBoard,
      });
    });
  }, [assignments, athleteById, athleteName, autofill.contextByAthlete, autofill.results, isAway, takenKeys]);
  const lensAssignments = useMemo(() => {
    if (lensTemplate || !lensPick) return [];
    const shown = new Set(visibleIds);
    return lensPick.kind === 'assignment'
      ? assignments.filter((item) => item.assignedWorkoutId === lensPick.id)
      : assignments.filter((item) => shown.has(item.athleteId) && item.scheduledDate.slice(0, 10) === lensPick.date);
  }, [assignments, lensPick, lensTemplate, visibleIds]);
  // A Library workout for the given targets: the fit lens table under the board, and the workout card.
  const planLensTable = useCallback((template: WorkoutTemplate, cells: ReadonlyArray<{ athleteId: string; date: string }>): LensPlanTable => {
    const rows = planRows(template.steps, libraryItemType(template), cells, false);
    const columns = lensColumns(template.steps);
    const days = [...new Set(cells.map((cell) => cell.date).filter(Boolean))];
    return {
      kind: 'plan',
      key: template.templateId,
      title: template.name,
      subtitle: days.length === 1 ? formatDayLabel(days[0]) : days.length === 0 ? t('No day picked yet') : tn(days.length, '{count} day', '{count} days'),
      columns,
      groups: groupLensRows(rows, groups, t('Other athletes')),
      footer: lensFooter(rows, columns.length),
      steps: template.steps,
      paces: new Map(cells.map((cell) => [cell.athleteId, athleteById.get(cell.athleteId)?.pace])),
    };
  }, [athleteById, groups, planRows]);
  const lensTables = useMemo<LensTable[]>(() => {
    if (lensTemplate) {
      const cells = selectedCells.length > 0
        ? cellsFromKeys(selectedCells)
        : visibleIds.map((athleteId) => ({ athleteId, date: '' }));
      return [planLensTable(lensTemplate, cells)];
    }
    // Workouts on the board: one table per workout; a run already done shows its laps against the target.
    const byWorkout = new Map<string, AssignedWorkout[]>();
    lensAssignments.forEach((item) => {
      const key = `${item.garminActivityId ? 'done' : 'plan'}|${item.sourceTemplateId ?? item.plannedWorkoutId ?? item.name}`;
      byWorkout.set(key, [...(byWorkout.get(key) ?? []), item]);
    });
    return [...byWorkout.entries()].map(([key, items]): LensTable => {
      const first = items[0];
      const subtitle = lensPick?.kind === 'assignment' ? `${athleteName(first.athleteId)} · ${formatDayLabel(first.scheduledDate.slice(0, 10))}` : formatDayLabel(first.scheduledDate.slice(0, 10));
      if (key.startsWith('done|')) {
        const loaded = items.map((item) => actuals.get(item.assignedWorkoutId));
        const shape = loaded.find((value): value is { columns: string[]; cells: ActualLensCell[] } => typeof value === 'object');
        return {
          kind: 'actual',
          key,
          title: first.name,
          subtitle: `${subtitle} · ${t('Done')}`,
          columns: shape?.columns ?? [],
          rows: items.map((item, index) => {
            const value = loaded[index];
            return {
              athleteId: item.athleteId,
              name: athleteName(item.athleteId),
              state: value === undefined || value === 'loading' ? 'loading' : value === 'none' ? 'none' : 'ready',
              cells: typeof value === 'object' ? value.cells : [],
            };
          }),
        };
      }
      const steps = (first.resolvedSteps ?? []) as WorkoutStep[];
      const rows = planRows(steps, first.workoutType, items.map((item) => ({ athleteId: item.athleteId, date: item.scheduledDate.slice(0, 10), excludeId: item.assignedWorkoutId })), true);
      const columns = lensColumns(steps);
      const paces = new Map(items.map((item) => [item.athleteId, athleteById.get(item.athleteId)?.pace]));
      return { kind: 'plan', key, title: first.name, subtitle, columns, groups: groupLensRows(rows, groups, t('Other athletes')), footer: lensFooter(rows, columns.length), steps, paces };
    });
  }, [actuals, athleteById, athleteName, groups, lensAssignments, lensPick, lensTemplate, planLensTable, planRows, selectedCells, visibleIds]);
  // The workout card: the lens's very table for its athlete, so phone and desktop read the same.
  const planTableFor = useCallback((chip: BoardChip<AssignedWorkout>): LensPlanTable => {
    const steps = (chip.assignment.resolvedSteps ?? []) as WorkoutStep[];
    const rows = planRows(steps, chip.assignment.workoutType, [{ athleteId: chip.athleteId, date: chip.date, excludeId: chip.id }], true);
    const columns = lensColumns(steps);
    return {
      kind: 'plan',
      key: chip.id,
      title: chip.name,
      subtitle: '',
      columns,
      groups: [{ id: '', label: '', rows }],
      footer: lensFooter(rows, columns.length),
      steps,
      paces: new Map([[chip.athleteId, athleteById.get(chip.athleteId)?.pace]]),
    };
  }, [athleteById, planRows]);
  // Board studio 6, the phone: pick a day, then the athletes (chips), then one workout for them all.
  const dayPicked = useMemo(
    () => new Set(cellsFromKeys(selectedCells).filter((cell) => cell.date === selectedDate).map((cell) => cell.athleteId)),
    [selectedCells, selectedDate],
  );
  const toggleDayPick = useCallback((athleteId: string) => {
    const key = boardCellKey(athleteId, selectedDate);
    setSelectedCells((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
  }, [selectedDate]);
  const pickWholeDay = useCallback(() => {
    const free = visibleIds.map((athleteId) => boardCellKey(athleteId, selectedDate)).filter((key) => !takenKeys.has(key));
    setSelectedCells((current) => (free.length > 0 && free.every((key) => current.includes(key)) ? [] : free));
  }, [selectedDate, takenKeys, visibleIds]);
  const freeTargets = cellsFromKeys(selectedCells.filter((key) => !takenKeys.has(key)));
  // The laps of the runs the lens shows, fetched once each.
  useEffect(() => {
    const missing = lensAssignments.filter((item) => item.garminActivityId && !actuals.has(item.assignedWorkoutId));
    if (missing.length === 0) return;
    setActuals((current) => new Map([...current, ...missing.map((item) => [item.assignedWorkoutId, 'loading'] as const)]));
    missing.forEach((item) => {
      fetchWorkoutDetails(item.athleteEmail, item.garminActivityId as string)
        .then((details) => actualLens(details))
        .catch(() => null)
        .then((value) => setActuals((current) => new Map(current).set(item.assignedWorkoutId, value ?? 'none')));
    });
  }, [actuals, lensAssignments]);
  const lensTargets = useMemo(() => {
    const ids = [...new Set(cellsFromKeys(selectedCells).map((cell) => cell.athleteId))];
    return ids.map((athleteId) => athleteById.get(athleteId)).filter((athlete): athlete is NonNullable<typeof athlete> => Boolean(athlete))
      .map((athlete) => ({ athleteId: athlete.athleteId, name: athlete.name, pace: athlete.pace ?? { anchors: null } }));
  }, [athleteById, selectedCells]);
  const lensStatus = lensTemplate
    ? (selectedCells.length > 0
      ? `${tn(selectedCells.length - selectionSkipped, '{count} target', '{count} targets')}${selectionSkipped > 0 ? ` · ${tn(selectionSkipped, '{count} will be skipped', '{count} will be skipped')}` : ''}${openTemplate && !hoverTemplate ? ` · ${t('Enter assigns')}` : ''}`
      : t('Every athlete shown. Pick days or athletes on the board to assign.'))
    : '';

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
  // A proposed key session's steps: the builder's version, else its Library or catalog workout.
  const pickSteps = (run: AutofillSuggestion): WorkoutStep[] => run.custom?.steps ?? proposalWorkoutSteps(activeTemplates, run.templateId);
  // The athlete's planned paces for it: the very table of the lens and the assign flow.
  const pickTable = (athleteId: string, run: AutofillSuggestion): LensPlanTable => {
    const steps = pickSteps(run);
    const rows = planRows(steps, run.workoutType, [{ athleteId, date: run.date }], true);
    const columns = lensColumns(steps);
    return {
      kind: 'plan',
      key: run.id,
      title: run.code || run.name || '',
      subtitle: '',
      columns,
      groups: [{ id: '', label: '', rows }],
      footer: lensFooter(rows, columns.length),
      steps,
      paces: new Map([[athleteId, athleteById.get(athleteId)?.pace]]),
    };
  };
  // The system's key session opens the one workout card (from its dotted ghost or its row in the panel).
  const isProposalPick = (item: AutofillSuggestion) => item.kind === 'quality' && Boolean(item.templateId);
  const proposalPick = editing ? editorGroup(editing).find(isProposalPick) : undefined;
  // אישור ההצעה: this day only; the card then shows the new workout, waiting to be sent.
  const approveProposal = async (athleteId: string, date: string) => {
    const ids = await autofill.approveRun(athleteId, date);
    if (ids.length === 0) return;
    setEditing(null);
    setCardId(ids[0]);
  };

  // An easy or long run suggested by kilometres: its own small editor.
  const renderEditor = (athleteId: string, date: string, inSheet = false) => {
    const group = editorGroup({ athleteId, date });
    if (group.length === 0 || group.some(isProposalPick)) return null;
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

  const racePlanAt = (cell: { athleteId: string; date: string }) => autofill.raceGhosts.get(boardCellKey(cell.athleteId, cell.date));
  // Opened once, as soon as the plan is built; a race still missing its goal time stays a marker on the board.
  const racePlanOpened = useRef(false);
  const pendingRacePlan = openRacePlan ? autofill.raceGhosts.get(boardCellKey(openRacePlan.athleteId, openRacePlan.date)) : undefined;
  useEffect(() => {
    if (!openRacePlan || racePlanOpened.current || pendingRacePlan?.status !== 'ok') return;
    racePlanOpened.current = true;
    setRaceEditing({ athleteId: openRacePlan.athleteId, date: openRacePlan.date });
  }, [openRacePlan, pendingRacePlan]);
  const renderRaceEditor = (athleteId: string, date: string, inSheet = false) => {
    const plan = racePlanAt({ athleteId, date });
    if (!plan || plan.status !== 'ok') return null;
    return (
      <RaceDayEditor
        key={`${athleteId}|${date}|${plan.goalSeconds}|${plan.segments.map((item) => `${item.distanceKm}@${item.paceSeconds}`).join(',')}`}
        plan={plan}
        edit={autofill.raceEditOf(athleteId, date)}
        athleteName={athleteName(athleteId)}
        inSheet={inSheet}
        busy={autofill.busyIds.includes(athleteId)}
        onChange={(edit) => { autofill.editRacePlan(athleteId, date, edit); setRaceEditing(null); }}
        onApprove={(plan) => { setRaceEditing(null); void autofill.approveRace(athleteId, plan); }}
        onReject={() => { setRaceEditing(null); void autofill.rejectDay(athleteId, date); }}
      />
    );
  };

  const assignFlow = (
    <AssignFlow
      layout="page"
      preset={assignPreset}
      owner={owner}
      weekStart={weekStart}
      today={today}
      onWeekChange={onWeekChange}
      athletes={athletes}
      groups={groups}
      assignments={assignments}
      events={events}
      ghosts={autofill.ghosts}
      onAssignmentsChange={onAssignmentsChange}
      templates={familyTemplates}
      folders={folders}
      onLibrarySaved={(template, folder) => {
        addCreatedTemplates([template]);
        if (folder) setFolders((current) => [...current, folder]);
      }}
      pace={familyReference}
      onUsed={prefs.markUsed}
      weekPlan={weekPlanOf}
      notify={notifyFlow}
      onClose={() => {
        const card = assignPreset?.from === 'card' ? assignPreset.replace || assignPreset.duplicate : '';
        if (card) navigate(`/planning/assignments?week=${openedWeek}&${OPEN_WORKOUT_PARAM}=${encodeURIComponent(card)}`);
        else navigate(assignPreset?.from === 'library' ? LIBRARY_PATH : `/planning/assignments?week=${weekStart}`);
      }}
    />
  );
  if (assignPage) {
    return (
      <>
        {assignFlow}
        <BoardToast key={toast?.id ?? 0} toast={toast} onDismiss={dismissToast} />
      </>
    );
  }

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
          <button type="button" className="g-btn g-btn-sm g-btn-good-outline shrink-0" onClick={() => setPlanReadyOpen(true)} data-testid="plan-ready-button">
            <Megaphone aria-hidden="true" />{t('The plan is ready')}
          </button>
          <button type="button" className="g-btn g-btn-sm g-btn-accent shrink-0" onClick={() => navigate(buildAssignWorkoutPath(null, null, weekStart))} data-testid="assign-flow-button">
            {t('Schedule a workout')}<Plus aria-hidden="true" />
          </button>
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
        <MobileWeekBoard
          weekStart={weekStart}
          groups={groups}
          today={today}
          rows={visibleRows}
          selectedDate={selectedDate}
          onSelectedDateChange={(date) => { clearSelection(); onSelectedDateChange(date); onToggleRangeDay?.(date); }}
          rangeSelection={rangeSelection}
          events={events}
          onEventClick={onEventClick}
          weekNav={weekNav}
          weekBand={{
            label: rangeLabel,
            onStep: (step) => onWeekChange(shiftWeeks(weekStart, step)),
            onThisWeek: weekStart !== thisWeek ? () => onWeekChange(thisWeek) : undefined,
          }}
          moreMenu={moreMenu}
          groupSelect={groupSelect}
          athleteChip={athleteChip}
          loading={loading}
          dayCount={dayCount}
          onAdd={(athleteId, date) => navigate(buildAssignWorkoutPath(athleteId, date, weekStart))}
          paceOf={(athleteId) => athleteById.get(athleteId)?.pace}
          onStepWeek={(step, date) => { clearSelection(); onWeekChange(shiftWeeks(weekStart, step)); onSelectedDateChange(date); }}
          onOpenWorkout={(chip) => setCardId(chip.id)}
          lastWeek={echo.shadows}
          autofill={autofill}
          onEditGhost={(athleteId, date) => setEditing({ athleteId, date })}
          onEditRace={(athleteId, date) => setRaceEditing({ athleteId, date })}
          onRaceEvent={openRaceEvent}
          onToggleRestDay={(athleteId, date, rest) => void toggleRestDay(athleteId, date, rest)}
          picked={dayPicked}
          onTogglePick={toggleDayPick}
          onPickAll={pickWholeDay}
          pickBar={(
            <GlassCard padding="sm" className="flex w-full min-w-0 items-center gap-2" data-testid="day-pick-bar" role="region" aria-label={t('Assign to {count}', { count: freeTargets.length })}>
              <button type="button" className="g-btn" onClick={clearSelection} data-testid="day-pick-clear">{t('Clear selection')}</button>
              <button type="button" className="g-btn g-btn-accent flex-1" disabled={freeTargets.length === 0} onClick={() => setPicker({ kind: 'targets' })} data-testid="day-pick-assign">
                {t('Assign to {count}', { count: freeTargets.length })}
              </button>
            </GlassCard>
          )}
          footer={(
            <div className="flex w-full min-w-0 items-center gap-2" data-testid="day-first-actions">
              <button type="button" className={cn('g-btn min-w-0 flex-1', suggestionCount > 0 ? 'g-btn-accent' : '')} onClick={() => setSuggestionsSheetOpen(true)} data-testid="open-suggestions-sheet">
                <Sparkles aria-hidden="true" />
                {suggestionCount > 0 ? t('Suggestions ({count})', { count: suggestionCount }) : t('Suggestions')}
              </button>
              <GarminBulkSend assignments={assignments} today={today} onAssignmentsChange={onAssignmentsChange} onReload={onReload} className="min-w-0 flex-1" />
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
            <table className="w-full table-fixed border-separate border-spacing-0 text-start" style={{ minWidth: nameColumn.width + board.days.length * BOARD_DAY_MIN }}>
              <caption className="sr-only">{t('Scheduled workouts by athlete and day, {range}', { range: formatWeekRange(weekStart) })}</caption>
              <thead>
                <tr>
                  <th scope="col" className="sticky start-0 z-20 bg-g-bg px-3 py-2 text-start" style={nameColumnStyle}>
                    <span className="g-label">{t('Athlete')}</span>
                    <NameColumnResizer width={nameColumn.width} onChange={nameColumn.setWidth} />
                  </th>
                  {board.days.map((date) => {
                    const info = describeBoardDay(date);
                    const picked = isDayInSelection(rangeSelection, date);
                    return (
                      <th key={date} scope="col" className={`px-1.5 py-2 text-start align-top ${picked ? 'bg-g-accent/15' : ''}`}>
                        {!onToggleRangeDay || selecting ? (
                          /* Targets first: a day header picks the whole day (Ctrl/⌘ adds it) and shows it in the lens. */
                          <button
                            type="button"
                            className={`g-label inline-flex min-h-11 w-full items-center rounded-g-sm px-1 text-start hover:bg-g-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent ${date === today ? 'text-g-accent' : ''}`}
                            aria-label={t('{day}, select the whole day', { day: `${info?.weekday ?? ''} ${info?.day ?? ''}`.trim() })}
                            data-testid="board-day-select"
                            onClick={(event) => toggleColumn(date, event.ctrlKey || event.metaKey)}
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
                    <th scope="row" className={cn('sticky start-0 z-10 border-t border-g-hair-soft bg-g-bg px-3 py-2 align-top', hoveredAthleteId === row.athleteId ? 'shadow-[inset_0_0_0_2px_var(--g-accent)]' : '')} style={nameColumnStyle}>
                      <span className="flex min-w-0 items-start gap-1.5">
                        <span className="block min-w-0 break-words text-sm font-semibold text-g-text" title={row.name}>{row.name}</span>
                        <AthleteWeekFlags
                          result={autofill.results.get(row.athleteId)}
                          active={autofill.active}
                          rebalancing={Boolean(autofill.rebalancing[row.athleteId])}
                          onToggleRebalance={() => autofill.toggleRebalance(row.athleteId)}
                        />
                      </span>
                      <AthleteWeekSummary
                        context={autofill.contextByAthlete.get(row.athleteId)}
                        result={autofill.results.get(row.athleteId)}
                        active={autofill.active}
                        busy={autofill.busyIds.includes(row.athleteId)}
                        onApprove={() => void autofill.approve([row.athleteId])}
                      />
                    </th>
                    {row.cells.map((cell) => {
                      const key = boardCellKey(cell.athleteId, cell.date);
                      const hovered = hoverKey === key;
                      const cellEvents = eventsOnDate(eventsForAthlete(events, cell.athleteId, groups), cell.date);
                      const away = cellEvents.some((event) => event.type === 'unavailable');
                      const cellGhosts = autofill.ghosts.get(key) ?? [];
                      const isRest = cell.chips.length === 0 && cellGhosts.length === 0 && !racePlanAt(cell) && autofill.restDaysFor(cell.athleteId).includes(dayIndex(cell.date));
                      const ghostDragged = drag?.payload.kind === 'ghost' && drag.payload.athleteId === cell.athleteId && drag.payload.fromDate === cell.date;
                      const selected = selectedSet.has(key);
                      const echoItem = cell.chips.length === 0 ? shownEchoes.get(key) : undefined;
                      const cellTone = (hovered && preview) || cellDropKey === key
                        ? (cellDropKey === key || preview?.valid ? 'bg-actual/10 ring-2 ring-inset ring-g-accent' : 'bg-missed/10 ring-2 ring-inset ring-missed/60')
                        : selected ? 'bg-g-accent/15 ring-2 ring-inset ring-g-accent/70' : '';
                      return (
                        <td
                          key={key}
                          data-board-cell={key}
                          data-selected={selected || undefined}
                          onClick={(event) => selectCell(event, key)}
                          onContextMenu={(event) => {
                            // A workout's own right click opens its menu; anywhere else in the day offers the Library.
                            if (event.defaultPrevented) return;
                            event.preventDefault();
                            setCellMenu({ athleteId: cell.athleteId, date: cell.date, x: event.clientX, y: event.clientY });
                          }}
                          onDragOver={(event) => {
                            if (!event.dataTransfer.types.includes(CELL_DRAG_TYPE) || cell.date < today) return;
                            event.preventDefault();
                            event.dataTransfer.dropEffect = 'copy';
                            if (cellDropKey !== key) setCellDropKey(key);
                          }}
                          onDragLeave={(event) => {
                            if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                            setCellDropKey((current) => (current === key ? null : current));
                          }}
                          onDrop={(event) => {
                            const cellKey = event.dataTransfer.getData(CELL_DRAG_TYPE);
                            if (!cellKey || cell.date < today) return;
                            event.preventDefault();
                            setCellDropKey(null);
                            void dropCatalogCell(cellKey, event.dataTransfer.getData(TEMPLATE_DRAG_TYPE), cell.athleteId, cell.date);
                          }}
                          className={`border-t ${brush && cell.date >= today ? 'cursor-copy' : ''} border-s border-g-hair-soft p-1 align-top transition-colors ${cell.date === today ? 'bg-white/[0.03]' : ''} ${away ? 'bg-white/[0.05]' : ''} ${isDayInSelection(rangeSelection, cell.date) ? 'bg-g-accent/10' : ''} ${cellTone}`}
                        >
                          <div className="flex min-h-24 min-w-0 flex-col gap-1">
                            {cellEvents.map((event) => (
                              <CalendarEventChip key={event.eventId} event={event} today={today} onClick={onEventClick} />
                            ))}
                            {cell.chips.map((chip) => (
                              <BoardChipButton
                                key={chip.id}
                                chip={chip}
                                open={cardId === chip.id}
                                onOpen={() => {
                                  setCardId(chip.id);
                                  setLensPick({ kind: 'assignment', id: chip.id });
                                }}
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
                                previewEnabled={isDesktop && !isActive() && !drag}
                                pace={athleteById.get(row.athleteId)?.pace}
                                athleteRow={() => planRows(
                                  (chip.assignment.resolvedSteps ?? []) as WorkoutStep[],
                                  chip.assignment.workoutType,
                                  [{ athleteId: row.athleteId, date: chip.date, excludeId: chip.id }],
                                  true,
                                )[0] ?? null}
                              />
                            ))}
                            {(() => {
                              const plan = racePlanAt(cell);
                              if (!plan) return null;
                              if (plan.status !== 'ok') return <RaceGoalMarker plan={plan} onAddGoal={openRaceEvent ? () => openRaceEvent(plan.eventId) : undefined} />;
                              const chip = (
                                <RaceGhostChip
                                  plan={plan}
                                  athleteName={row.name}
                                  preview={isDesktop && !drag && !(raceEditing?.athleteId === cell.athleteId && raceEditing.date === cell.date)}
                                  onClick={() => { pointAtCard(cell.athleteId); setRaceEditing({ athleteId: cell.athleteId, date: cell.date }); }}
                                />
                              );
                              if (!isDesktop) return chip;
                              return (
                                <Popover.Root open={raceEditing?.athleteId === cell.athleteId && raceEditing.date === cell.date} onOpenChange={(open) => { if (!open) setRaceEditing(null); }}>
                                  <Popover.Anchor asChild>
                                    <div className="min-w-0" data-race-cell={key}>{chip}</div>
                                  </Popover.Anchor>
                                  <Popover.Portal>
                                    <Popover.Content
                                      side="bottom"
                                      align="center"
                                      sideOffset={8}
                                      collisionPadding={12}
                                      dir="rtl"
                                      className="g-solid z-[65] w-[24rem] max-w-[calc(100vw-1.5rem)] rounded-g-md border border-g-hair p-3 shadow-lg"
                                    >
                                      {renderRaceEditor(cell.athleteId, cell.date)}
                                    </Popover.Content>
                                  </Popover.Portal>
                                </Popover.Root>
                              );
                            })()}
                            {cellGhosts.length > 0 ? (
                              <Popover.Root open={editing?.athleteId === cell.athleteId && editing.date === cell.date && !proposalPick} onOpenChange={(open) => { if (!open) setEditing(null); }}>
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
                                    onInteractOutside={keepCardOnLeave}
                                    className="g-solid z-[65] w-80 max-w-[calc(100vw-1.5rem)] rounded-g-md border border-g-hair p-3 shadow-lg"
                                  >
                                    {renderEditor(cell.athleteId, cell.date)}
                                  </Popover.Content>
                                </Popover.Portal>
                              </Popover.Root>
                            ) : null}
                            {selected && ghostTemplate ? (
                              cell.chips.length > 0 ? (
                                <span className="g-lens-badge self-start" data-testid="board-target-skip">{t('Will be skipped')}</span>
                              ) : (
                                <span className="g-target-ghost" aria-hidden="true" data-testid="board-target-ghost">{ghostTemplate.name}</span>
                              )
                            ) : null}
                            {isRest ? <RestBlock label={t('Cancel rest day on {day}', { day: formatDayLabel(cell.date) })} onCancel={() => void toggleRestDay(cell.athleteId, cell.date, false)} /> : null}
                            {/* Last week on this weekday, dashed, for comparison; the echo chip already shows it in a free cell. */}
                            {echoItem && !away ? null : <LastWeekShadows items={echo.shadows.get(key)} />}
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
                                navigate(buildAssignWorkoutPath(cell.athleteId, cell.date, weekStart));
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
          targets={lensTargets}
          templates={activeTemplates}
          folders={folders}
          favorites={prefs.favorites}
          recent={prefs.recent}
          onToggleFavorite={prefs.toggleFavorite}
          isDragging={isActive}
          onBeginDrag={(template, event) => begin({ kind: 'template', templateId: template.templateId, name: template.name }, event)}
          onBrush={toggleBrush}
          brushId={brush?.templateId ?? null}
          onOpenTemplate={(template) => { setOpenTemplate(template); if (template) setLensPick(null); }}
          onHoverTemplate={setHoverTemplate}
          assignCount={selectedCells.length - selectionSkipped}
          onAssign={assignToSelection}
          onEdit={(template) => openInLibrary('edit', template)}
          onDuplicate={(template) => openInLibrary('duplicate', template)}
          onRenameFolder={renameFolder}
          families={(
            <div className="flex min-w-0 flex-col gap-2" data-testid="board-families">
              <p className="g-small g-muted m-0">{t('Drag a cell onto an athlete\'s day. Double-click opens the athletes.')}</p>
              <FamilyBrowser
                compact
                templates={familyTemplates}
                folders={folders}
                usage={familyUsage}
                favorites={favoriteSet}
                athletes={athletes}
                referencePace={familyReference}
                selection={familySelection}
                onSelectionChange={setFamilySelection}
                assignLabel={t('Assign to athletes')}
                onAssign={assignFromFamily}
                onCreate={(choice) => {
                  if (!choice.family.form) return;
                  void createCellWorkout(choice.family.form, choice.cell).then((saved) => {
                    if (saved) showToast({ message: t('{name} was added to the Library', { name: saved.name }), tone: 'success' });
                  });
                }}
                onEditCell={(choice) => setBuilderCell(choice.family.form ? choice : null)}
                onDetails={(template) => openInLibrary('edit', template)}
                busy={cellBusy}
              />
              {builderCell ? (
                <CellBuilderDialog
                  choice={builderCell}
                  owner={owner}
                  folders={folders}
                  library={familyTemplates}
                  saveLabel={t('Save and continue')}
                  onSaved={(saved) => {
                    setCellCreated((current) => [...current, saved]);
                    setBuilderCell(null);
                    showToast({ message: t('{name} was added to the Library', { name: saved.name }), tone: 'success' });
                    navigate(buildAssignFlowPath({ week: weekStart, templateId: saved.templateId }));
                  }}
                  onClose={() => setBuilderCell(null)}
                />
              ) : null}
            </div>
          )}
          suggestions={{
            count: suggestionCount,
            content: (
              <SuggestionsPanel autofill={autofill} rows={visibleRows} highlightedId={highlightedCardId} onHoverAthlete={setHoveredAthleteId} onRaceEvent={openRaceEvent} onOpenPick={(athleteId, date) => setEditing({ athleteId, date })} />
            ),
          }}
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
          <button type="button" className="g-btn g-btn-sm" onClick={selectWholeGroup} data-testid="board-select-group">{t('The whole group')}</button>
          <button type="button" className="g-btn g-btn-sm" onClick={clearSelection} data-testid="board-selection-clear">{t('Clear selection')}</button>
          <button type="button" className="g-btn g-btn-sm g-btn-accent" onClick={() => setPaletteOpen(true)} data-testid="board-selection-pick">
            {t('Choose a workout for all')}
          </button>
        </div>
      ) : null}

      {isDesktop ? (
        <BoardFitLens
          lens={lensSize}
          tables={lensTables}
          status={lensStatus}
          hint={t('Pick days or athletes, then open a workout in the Library: its paces for each of them show here. Or click a day or a workout on the board.')}
        />
      ) : null}

      {isDesktop ? (
        <p className="g-small g-muted m-0">
          {t('Drag a workout to another day to move it. Or open it for “Move to…”, and use + to schedule on a day.')}
          {' '}
          {t('Click a day or a cell to pick it, Ctrl/⌘-click to add more, Shift-click for a block; then open a workout and press Enter.')}
          {' '}
          {t('Press / or Ctrl+K to find a workout by typing.')}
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

      <BoardCommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        templates={activeTemplates}
        favorites={prefs.favorites}
        recent={prefs.recent}
        lastWeek={paletteLastWeek}
        targetLabel={paletteTargets}
        hasTargets={selectedCells.length > 0}
        onChoose={chooseFromPalette}
      />

      <WorkoutPickerSheet
        open={picker !== null}
        onOpenChange={(open) => { if (!open) setPicker(null); }}
        title={picker?.kind === 'replace' ? t('Replace {name}', { name: picker.assignment.name }) : t('Add a workout')}
        description={picker?.kind === 'replace'
          ? `${athleteName(picker.assignment.athleteId)} · ${formatDayLabel(picker.assignment.scheduledDate.slice(0, 10))}`
          : picker?.kind === 'targets' ? `${tn(freeTargets.length, '{count} target', '{count} targets')} · ${formatDayLabel(selectedDate)}`
          : picker ? `${athleteName(picker.athleteId)} · ${formatDayLabel(picker.date)}` : ''}
        templates={activeTemplates}
        folders={folders}
        favorites={prefs.favorites}
        recent={prefs.recent}
        onToggleFavorite={prefs.toggleFavorite}
        onPick={(template) => {
          if (!picker || picker.kind === 'targets') return;
          if (picker.kind === 'replace') {
            void replaceWorkout(picker.assignment, template);
            return;
          }
          const target = picker;
          setPicker(null);
          void placeTemplate({ templateId: template.templateId, name: template.name, athleteId: target.athleteId, date: target.date });
        }}
        onMoreOptions={picker?.kind === 'place' ? () => { const target = picker; setPicker(null); onScheduleCell(target.athleteId, target.date); } : undefined}
        onRestDay={picker?.kind === 'place' ? () => { const target = picker; setPicker(null); void toggleRestDay(target.athleteId, target.date, true); } : undefined}
        targets={picker?.kind === 'targets' ? {
          count: freeTargets.length,
          renderLens: (template) => <PlanTable table={planLensTable(template, freeTargets)} />,
          onAssign: (template) => { setPicker(null); assignToSelection(template); },
        } : undefined}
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
      <BoardWorkoutCard
        chip={cardChip}
        athleteName={cardChip ? athleteName(cardChip.athleteId) : ''}
        pace={cardChip ? athleteById.get(cardChip.athleteId)?.pace : undefined}
        today={today}
        planTable={cardChip ? planTableFor(cardChip) : null}
        onClose={() => setCardId(null)}
        onAction={(action, assignment) => {
          // Back to draft keeps the card open (its status changes in place); the rest leave it.
          if (action !== 'draft') setCardId(null);
          runMenuAction(action, assignment);
        }}
        onMove={(assignment, date) => void handleDrop(
          { kind: 'chip', assignmentId: assignment.assignedWorkoutId, athleteId: assignment.athleteId, fromDate: assignment.scheduledDate.slice(0, 10), name: assignment.name, plannedWorkoutId: assignment.plannedWorkoutId },
          { athleteId: assignment.athleteId, date },
        )}
        onSaveEdit={saveBoardEdit}
        onSend={sendOne}
        onToggleKey={onToggleKey}
        onShowInList={(assignment) => { setCardId(null); onShowInList(assignment); }}
        onAddAnother={(chip) => { setCardId(null); navigate(buildAssignWorkoutPath(chip.athleteId, chip.date, weekStart)); }}
      />
      <BoardProposalCard
        run={proposalPick ?? null}
        athleteName={editing ? athleteName(editing.athleteId) : ''}
        pace={editing ? athleteById.get(editing.athleteId)?.pace : undefined}
        steps={proposalPick ? pickSteps(proposalPick) : []}
        planTable={editing && proposalPick ? pickTable(editing.athleteId, proposalPick) : null}
        days={editing && proposalPick ? autofill.moveTargets(editing.athleteId, editing.date) : []}
        today={today}
        busy={editing ? autofill.busyIds.includes(editing.athleteId) : false}
        onClose={() => setEditing(null)}
        onSaveEdit={(custom) => { if (editing) autofill.editQuality(editing.athleteId, editing.date, { custom }); }}
        onMove={(date) => {
          if (!editing) return;
          autofill.editQuality(editing.athleteId, editing.date, { date });
          setEditing({ athleteId: editing.athleteId, date });
        }}
        onApprove={() => { if (editing) void approveProposal(editing.athleteId, editing.date); }}
        onReject={() => {
          if (!editing) return;
          setEditing(null);
          void autofill.rejectDay(editing.athleteId, editing.date);
        }}
      />

      {!isDesktop ? (
        <BottomSheet
          open={editing !== null && editorGroup(editing).length > 0 && !proposalPick}
          onOpenChange={(open) => { if (!open) setEditing(null); }}
          title={(() => {
            const first = editing ? editorGroup(editing)[0] : undefined;
            return first?.kind === 'long' ? t('Edit the long run') : t('Edit the suggested run');
          })()}
          size="md"
          data-testid="suggestion-editor-sheet"
        >
          {editing ? renderEditor(editing.athleteId, editing.date, true) : null}
        </BottomSheet>
      ) : null}

      {!isDesktop ? (
        <BottomSheet
          open={raceEditing !== null && racePlanAt(raceEditing)?.status === 'ok'}
          onOpenChange={(open) => { if (!open) setRaceEditing(null); }}
          title={t('Race-day plan')}
          size="md"
          data-testid="race-editor-sheet"
        >
          {raceEditing ? renderRaceEditor(raceEditing.athleteId, raceEditing.date, true) : null}
        </BottomSheet>
      ) : null}

      {!isDesktop ? (
        <BottomSheet
          open={suggestionsSheetOpen}
          onOpenChange={setSuggestionsSheetOpen}
          title={t('Suggestions for this week')}
          size="lg"
          data-testid="suggestions-sheet"
        >
          <SuggestionsPanel autofill={autofill} rows={visibleRows} compact onRaceEvent={openRaceEvent} onOpenPick={(athleteId, date) => setEditing({ athleteId, date })} />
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

      <PlanReadyComposer
        open={planReadyOpen}
        onOpenChange={setPlanReadyOpen}
        weekStart={weekStart}
        athletes={athletes}
        assignments={assignments}
        notify={notifyFlow}
      />
      {cellMenu ? (
        <DropdownMenu open onOpenChange={(open) => { if (!open) setCellMenu(null); }}>
          <DropdownMenuTrigger asChild>
            <span aria-hidden="true" className="pointer-events-none fixed h-0 w-0" style={{ left: cellMenu.x, top: cellMenu.y }} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-[12rem]" data-testid="board-cell-menu">
            <DropdownMenuItem
              onSelect={() => navigate(buildAssignWorkoutPath(cellMenu.athleteId, cellMenu.date, weekStart))}
              data-testid="board-cell-assign-from-library"
            >
              <Library className="h-4 w-4" aria-hidden="true" /> {t('Assign from the Library')}
            </DropdownMenuItem>
            {cellMenu.date >= today ? (
              <DropdownMenuItem onSelect={() => setPicker({ kind: 'place', athleteId: cellMenu.athleteId, date: cellMenu.date })}>
                <Plus className="h-4 w-4" aria-hidden="true" /> {t('Schedule workout')}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <BoardToast key={toast?.id ?? 0} toast={toast} onDismiss={dismissToast} />
    </section>
  );
}

type BoardChipButtonProps = {
  chip: BoardChip<AssignedWorkout>;
  /** Its workout card is open (the hover card stays away). */
  open: boolean;
  /** A click, a right-click, Enter / Space or a tap: the workout card (and the workout in the lens below). */
  onOpen: () => void;
  dimmed: boolean;
  isDragging: () => boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  consumeDropClick: () => boolean;
  /** Hover preview on a mouse; off while dragging and on touch screens. */
  previewEnabled: boolean;
  /** The athlete's paces: the cell shows the main pace for them. */
  pace?: AthletePaceContext;
  /** The athlete's numbers for the hover card, computed when it opens. */
  athleteRow?: () => LensRow | null;
};

function BoardChipButton({
  chip,
  open,
  onOpen,
  dimmed,
  isDragging,
  onPointerDown,
  consumeDropClick,
  previewEnabled,
  pace,
  athleteRow,
}: BoardChipButtonProps) {
  const [hovered, setHovered] = useState(false);
  const ref = useTouchDragGuard<HTMLButtonElement>(isDragging);
  const assignment = chip.assignment;
  const steps = assignment.resolvedSteps ?? [];
  // Board studio 5 (cell B): the type, the main block, the distance and the main pace for this athlete, and an
  // edge in the workout's intensity. No chart: the structure is in the hover card (after half a second).
  const summary = useMemo(
    () => cellSummary({ steps, code: liveWorkoutCode({ ...assignment, steps }), pace, estimatedMeters: assignment.estimatedDistanceMeters }),
    [assignment, pace, steps],
  );
  const type = libraryItemType({ name: assignment.name, workoutType: assignment.workoutType, steps });
  return (
     <HoverCard.Root open={hovered && previewEnabled && !open && !chip.pending} onOpenChange={setHovered} openDelay={500} closeDelay={80}>
      <HoverCard.Trigger asChild>
      <div className="min-w-0">
        <button
          ref={ref}
          type="button"
          disabled={chip.pending}
          data-edge={summary.edge}
          className={`g-board-cell @container flex min-h-11 w-full min-w-0 select-none flex-col items-start gap-0.5 rounded-g-sm border border-g-hair bg-white/[0.04] px-2 py-1.5 text-start [-webkit-touch-callout:none] hover:border-g-hair-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent ${chip.movable ? 'cursor-grab active:cursor-grabbing' : ''} ${dimmed ? 'opacity-40' : ''} ${chip.pending ? 'animate-pulse' : ''}`}
          aria-label={chip.isKey ? t('{name}, {status}, key session. Open the workout', { name: chip.name, status: chip.statusLabel }) : t('{name}, {status}. Open the workout', { name: chip.name, status: chip.statusLabel })}
          aria-haspopup="dialog"
          onPointerDown={(event) => {
            // A press can become a drag; the click after it (when it did not) opens the card.
            event.preventDefault();
            onPointerDown(event);
          }}
          onClick={() => {
            if (consumeDropClick()) return;
            onOpen();
          }}
          onContextMenu={(event) => {
            // The same card as a click (the day's own menu stays for an empty spot).
            event.preventDefault();
            if (chip.pending || consumeDropClick()) return;
            onOpen();
          }}
        >
          <span className="flex w-full min-w-0 items-center gap-1">
            {chip.movable ? <GripVertical className="h-3 w-3 shrink-0 text-g-muted" aria-hidden="true" /> : null}
            <WorkoutTypeTag workoutType={type} className="g-type-tag-sm" />
            <span className="flex-1" />
            {chip.isKey ? <Star className="h-3 w-3 shrink-0 fill-current text-partial" aria-hidden="true" /> : null}
          </span>
          {summary.block ? (
            <bdi dir="ltr" className="g-num block w-full min-w-0 truncate text-start t-small font-semibold leading-tight text-g-text" title={chip.name} data-testid="board-chip-code">
              {summary.block}
            </bdi>
          ) : (
            <span className="block w-full min-w-0 truncate t-small font-semibold leading-tight text-g-text" title={chip.name}>{chip.name}</span>
          )}
          {summary.meters != null || summary.mainPace != null ? (
            <span className="g-num flex w-full min-w-0 items-center gap-1.5 t-caption text-g-text-2" data-testid="board-chip-numbers">
              {summary.meters != null ? <span className="shrink-0">{formatPlannedDistance(summary.meters / 1000)}</span> : null}
              {summary.mainPace != null ? <span className="min-w-0 truncate text-g-muted">{formatPace(summary.mainPace)}</span> : null}
            </span>
          ) : null}
          <span className={`inline-flex min-w-0 items-center gap-1 t-caption font-medium ${TONE_TEXT[chip.tone]}`}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${TONE_DOT[chip.tone]}`} aria-hidden="true" />
            <span className="truncate">{chip.statusLabel}</span>
            <GarminChipMark assignment={assignment} />
            <ReviewPendingMark assignment={assignment} />
          </span>
        </button>
      </div>
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content
          side="bottom"
          align="center"
          sideOffset={8}
          collisionPadding={12}
          dir="rtl"
          className="g-solid z-[65] w-80 max-w-[calc(100vw-1.5rem)] rounded-g-md border border-g-hair p-3 shadow-lg"
        >
          <BoardChipPreview assignment={assignment} athleteRow={athleteRow?.()} />
        </HoverCard.Content>
      </HoverCard.Portal>
     </HoverCard.Root>
  );
}
