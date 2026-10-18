import { useCallback, useMemo, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent } from 'react';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, CloudUpload, GripVertical, Library, Plus, Star } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { describeBoardDay, formatWeekRange } from '../planning/assignment-board';
import { formatDayLabel, shiftWeeks, startOfWeek } from '../planning/schedule-weeks';
import { canToggleKeySession, getKeySessionMenuLabel, isKeySession } from '../planning/key-session';
import { t, tn } from '../../i18n/i18n.ts';
import { assignWorkoutTemplate, cancelAssignment, rescheduleAssignment } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { AssignedWorkout, WorkoutTemplate } from '../../api/planning-contracts';
import {
  boardCellKey,
  buildCoachBoard,
  isPendingId,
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

// B15: the coach board in Scheduled workouts. Rows are athletes, columns the 7 days of a Sunday
// week. Chips drag to another day of the same athlete (PUT assignments/{id}/schedule); Library
// workouts drag from the side panel onto any cell (POST workout-templates/{id}/assignments).
// Both apply at once and roll back on an error; the toast offers Undo. Keyboard and screen
// readers use each chip's menu ("Move to…") and each cell's "+" (the schedule dialog).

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
  /** Extra toolbar buttons (the screen's "Copy this week to…"). */
  actions?: ReactNode;
  /** Races, notes and unavailable spans of the week: an athlete's own show in their cells, club-wide and group ones in the day header. */
  events?: ReadonlyArray<CalendarEvent>;
  onEventClick?: (event: CalendarEvent) => void;
  /** "Select days" mode: tapping a day header picks the range (first and last day). */
  rangeSelection?: RangeSelection;
  onToggleRangeDay?: (date: string) => void;
};

const TONE_DOT: Record<BoardChipTone, string> = {
  actual: 'bg-actual',
  partial: 'bg-partial',
  missed: 'bg-missed',
  planned: 'bg-planned',
  neutral: 'bg-g-muted',
};

const TONE_TEXT: Record<BoardChipTone, string> = {
  actual: 'text-actual',
  partial: 'text-partial',
  missed: 'text-missed',
  planned: 'text-g-text-2',
  neutral: 'text-g-muted',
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
  actions,
  events = [],
  onEventClick,
  rangeSelection = null,
  onToggleRangeDay,
}: CoachBoardProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [openChipId, setOpenChipId] = useState<string | null>(null);
  const [toast, setToast] = useState<BoardToastState | null>(null);
  const board = useMemo(() => buildCoachBoard(athletes, assignments, weekStart), [assignments, athletes, weekStart]);
  const athleteName = useCallback(
    (athleteId: string) => athletes.find((athlete) => athlete.athleteId === athleteId)?.name ?? t('the athlete'),
    [athletes],
  );
  const activeTemplates = useMemo(
    () => templates.filter((template) => template.status !== 'archived').sort((a, b) => a.name.localeCompare(b.name)),
    [templates],
  );
  const owner = useMemo(() => ({ clubId, coachEmail }), [clubId, coachEmail]);

  const showToast = useCallback((next: Omit<BoardToastState, 'id'>) => {
    toastCounter += 1;
    setToast({ ...next, id: toastCounter });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);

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

  const handleDrop = useCallback(async (payload: DragPayload, target: DropTarget | null) => {
    const result = resolveBoardDrop(payload, target, assignments);
    if (result.kind === 'none') return;
    if (result.kind === 'invalid') {
      showToast({ message: t(result.reason), tone: 'error' });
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
    const pending = createPendingAssignment({ templateId: result.templateId, name: payload.name, athleteId: result.athleteId, date: result.date });
    onAssignmentsChange((current) => [...current, pending as unknown as AssignedWorkout]);
    try {
      const response = await assignWorkoutTemplate(result.templateId, { ...owner, scheduledDate: result.date, athleteId: result.athleteId });
      const created = response.items ?? [];
      onAssignmentsChange((current) => resolvePending(current, pending.assignedWorkoutId, created));
      const undo: BoardUndo = { kind: 'schedule', assignmentIds: created.map((item) => item.assignedWorkoutId), name: payload.name };
      showToast({
        message: describeBoardChange(undo, athleteName(result.athleteId)),
        tone: 'success',
        onUndo: created.length > 0 ? () => void undoChange(undo) : undefined,
      });
    } catch (err) {
      onAssignmentsChange((current) => resolvePending(current, pending.assignedWorkoutId, []));
      showToast({ message: t('Could not schedule {name}: {message}', { name: payload.name, message: toApiError(err).message }), tone: 'error' });
    }
  }, [assignments, athleteName, onAssignmentsChange, owner, showToast, undoChange]);

  const { drag, begin, consumeDropClick, isActive } = useBoardDrag({
    onDrop: (payload, target) => void handleDrop(payload, target),
    scrollRef,
  });
  const dropResult = drag ? resolveBoardDrop(drag.payload, drag.target, assignments) : null;
  const preview = dropResult ? describeDropPreview(dropResult) : null;
  const hoverKey = drag?.target ? boardCellKey(drag.target.athleteId, drag.target.date) : '';
  const draggedId = drag?.payload.kind === 'chip' ? drag.payload.assignmentId : '';

  const thisWeek = startOfWeek(today);

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-label={t('Board')} data-testid="coach-board">
      <div className="sticky top-2 z-30 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-g-md bg-g-bg/90 py-1 backdrop-blur" data-testid="coach-board-header">
        <div className="flex items-center gap-2">
          <button type="button" className="g-icon-btn" aria-label={t('Previous week')} onClick={() => onWeekChange(shiftWeeks(weekStart, -1))}>
            <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
          </button>
          <button type="button" className="g-icon-btn" aria-label={t('Next week')} onClick={() => onWeekChange(shiftWeeks(weekStart, 1))}>
            <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
          </button>
          <span className="g-h3 g-num" aria-live="polite">{formatWeekRange(weekStart)}</span>
          {loading ? <span className="g-small g-muted">{t('Loading…')}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GarminBulkSend assignments={assignments} today={today} onAssignmentsChange={onAssignmentsChange} onReload={onReload} />
          {actions}
          {weekStart !== thisWeek ? (
            <button type="button" className="g-btn" onClick={() => onWeekChange(thisWeek)}>{t('This week')}</button>
          ) : null}
          <button
            type="button"
            className={`g-btn ${libraryOpen ? 'g-btn-accent' : ''}`}
            aria-expanded={libraryOpen}
            aria-controls="coach-board-library"
            onClick={() => setLibraryOpen((open) => !open)}
          >
            <Library aria-hidden="true" />
            {t('Library')}
          </button>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-start">
        <div
          ref={scrollRef}
          className="g-glass min-w-0 flex-1 overflow-x-auto rounded-g-lg border border-g-hair-soft"
          data-testid="coach-board-scroll"
        >
          {board.rows.length === 0 ? (
            <p className="g-small g-muted m-0 p-4">{t('No athletes match these filters.')}</p>
          ) : (
            <table className="w-full min-w-[46rem] border-separate border-spacing-0 text-start">
              <caption className="sr-only">{t('Scheduled workouts by athlete and day, {range}', { range: formatWeekRange(weekStart) })}</caption>
              <thead>
                <tr>
                  <th scope="col" className="sticky start-0 z-20 w-36 min-w-36 bg-g-bg px-3 py-2 text-start">
                    <span className="g-label">{t('Athlete')}</span>
                  </th>
                  {board.days.map((date) => {
                    const info = describeBoardDay(date);
                    const picked = isDayInSelection(rangeSelection, date);
                    const sharedEvents = eventsOnDate(events.filter((event) => !event.athleteId), date);
                    return (
                      <th key={date} scope="col" className={`min-w-[5.5rem] px-1.5 py-2 text-start align-top ${picked ? 'bg-g-accent/15' : ''}`}>
                        {onToggleRangeDay ? (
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
                {board.rows.map((row) => (
                  <tr key={row.athleteId}>
                    <th scope="row" className="sticky start-0 z-10 w-36 min-w-36 border-t border-g-hair-soft bg-g-bg px-3 py-2 align-top">
                      <span className="block truncate text-sm font-semibold text-g-text" title={row.name}>{row.name}</span>
                      <span className="g-small g-muted g-num">{tn(row.count, '{count} workout', '{count} workouts')}</span>
                    </th>
                    {row.cells.map((cell) => {
                      const key = boardCellKey(cell.athleteId, cell.date);
                      const hovered = hoverKey === key;
                      const cellEvents = eventsOnDate(events.filter((event) => event.athleteId === cell.athleteId), cell.date);
                      const away = cellEvents.some((event) => event.type === 'unavailable');
                      const cellTone = hovered && preview
                        ? (preview.valid ? 'bg-actual/10 ring-2 ring-inset ring-g-accent' : 'bg-missed/10 ring-2 ring-inset ring-missed/60')
                        : '';
                      return (
                        <td
                          key={key}
                          data-board-cell={key}
                          className={`min-w-[5.5rem] border-t border-s border-g-hair-soft p-1 align-top transition-colors ${cell.date === today ? 'bg-white/[0.03]' : ''} ${away ? 'bg-white/[0.05]' : ''} ${isDayInSelection(rangeSelection, cell.date) ? 'bg-g-accent/10' : ''} ${cellTone}`}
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
                                dimmed={draggedId === chip.id}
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
                              />
                            ))}
                            <button
                              type="button"
                              className="mt-auto inline-flex min-h-11 w-full items-center justify-center rounded-g-sm text-g-muted hover:bg-white/5 hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent"
                              aria-label={t('Schedule a workout for {name} on {day}', { name: row.name, day: formatDayLabel(cell.date) })}
                              title={t('Schedule workout')}
                              onClick={() => onScheduleCell(cell.athleteId, cell.date)}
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

        {libraryOpen ? (
          <aside
            id="coach-board-library"
            className="g-glass flex min-w-0 flex-col gap-2 rounded-g-lg border border-g-hair-soft p-3 lg:sticky lg:top-4 lg:w-60 lg:shrink-0"
            aria-label={t('Library')}
          >
            <span className="g-h3">{t('Library')}</span>
            <p className="g-small g-muted m-0">{t('Drag a workout onto a day. On a phone, press and hold first. Or use + in a day.')}</p>
            {activeTemplates.length === 0 ? (
              <p className="g-small g-sub m-0">{t('Your Library is empty.')}</p>
            ) : (
              <ul className="m-0 flex min-w-0 list-none gap-1.5 overflow-x-auto p-0 lg:max-h-[60vh] lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden">
                {activeTemplates.map((template) => (
                  <li key={template.templateId} className="shrink-0 lg:shrink">
                    <LibraryItem
                      name={template.name}
                      isDragging={isActive}
                      onPointerDown={(event) => begin({ kind: 'template', templateId: template.templateId, name: template.name }, event)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </aside>
        ) : null}
      </div>

      <p className="g-small g-muted m-0">
        {t('Drag a workout to another day to move it. Or open it for “Move to…”, and use + to schedule on a day.')}
      </p>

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
        </div>
      ) : null}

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
  onMoveTo: () => void;
  onShowInList: () => void;
  onToggleKey: () => void;
};

function BoardChipButton({
  chip,
  open,
  onOpenChange,
  dimmed,
  isDragging,
  onPointerDown,
  consumeDropClick,
  onMoveTo,
  onShowInList,
  onToggleKey,
}: BoardChipButtonProps) {
  const ref = useTouchDragGuard<HTMLButtonElement>(isDragging);
  const assignment = chip.assignment;
  const canToggleKey = !chip.pending && canToggleKeySession(assignment);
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
      <DropdownMenuTrigger asChild>
        <button
          ref={ref}
          type="button"
          disabled={chip.pending}
          className={`flex min-h-11 w-full min-w-0 select-none flex-col items-start gap-0.5 rounded-g-sm border border-g-hair bg-white/[0.04] px-2 py-1.5 text-start [-webkit-touch-callout:none] hover:border-g-hair-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent ${chip.movable ? 'cursor-grab active:cursor-grabbing' : ''} ${dimmed ? 'opacity-40' : ''} ${chip.pending ? 'animate-pulse' : ''}`}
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
            <span className="line-clamp-2 min-w-0 flex-1 break-words text-[12.5px] font-semibold leading-tight text-g-text">{chip.name}</span>
            {chip.isKey ? <Star className="mt-0.5 h-3 w-3 shrink-0 fill-current text-partial" aria-hidden="true" /> : null}
          </span>
          <span className={`inline-flex min-w-0 items-center gap-1 text-[12px] font-medium ${TONE_TEXT[chip.tone]}`}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${TONE_DOT[chip.tone]}`} aria-hidden="true" />
            <span className="truncate">{chip.statusLabel}</span>
            <GarminChipMark assignment={assignment} />
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className="z-[60] w-52">
        {chip.movable ? (
          <DropdownMenuItem onClick={() => { onOpenChange(false); onMoveTo(); }}>
            {t('Move to…')}
          </DropdownMenuItem>
        ) : null}
        {canToggleKey ? (
          <DropdownMenuItem onClick={() => { onOpenChange(false); onToggleKey(); }}>
            {getKeySessionMenuLabel(isKeySession(assignment))}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={() => { onOpenChange(false); onShowInList(); }}>
          {t('Show in list')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function LibraryItem({
  name,
  isDragging,
  onPointerDown,
}: {
  name: string;
  isDragging: () => boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const ref = useTouchDragGuard<HTMLDivElement>(isDragging);
  return (
    <div
      ref={ref}
      className="flex min-h-11 min-w-36 cursor-grab select-none items-center gap-2 rounded-g-sm border border-g-hair bg-white/[0.04] px-2.5 py-2 text-sm text-g-text [-webkit-touch-callout:none] hover:border-g-hair-strong active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      <GripVertical className="h-3.5 w-3.5 shrink-0 text-g-muted" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate" title={name}>{name}</span>
    </div>
  );
}

/** Garmin delivery of a board chip: waiting to be sent, on Garmin, or failed. Nothing for cancelled or finished ones. */
function GarminChipMark({ assignment }: { assignment: AssignedWorkout }) {
  if ((assignment.status ?? 'assigned') !== 'assigned' || isPendingId(assignment.assignedWorkoutId)) return null;
  if (assignment.deliveryStatus === 'not_sent') {
    return <CloudUpload className="h-3.5 w-3.5 shrink-0 text-g-muted" aria-label={t('Waiting to be sent to Garmin')} data-garmin-mark="not_sent" />;
  }
  if (assignment.deliveryStatus === 'failed') {
    return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-missed" aria-label={t('Sending to Garmin failed')} data-garmin-mark="failed" />;
  }
  if (assignment.deliveryStatus === 'sent') {
    return <Check className="h-3.5 w-3.5 shrink-0 text-actual" aria-label={t('Sent to Garmin')} data-garmin-mark="sent" />;
  }
  return null;
}
