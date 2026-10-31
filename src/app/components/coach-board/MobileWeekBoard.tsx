import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from 'react';
import { Check, ChevronLeft, ChevronRight, Flag, Plus, Star } from 'lucide-react';
import type { AssignedWorkout, WorkoutStep } from '../../api/planning-contracts';
import { t, tk } from '../../i18n/i18n.ts';
import { formatPace, formatPlannedDistance } from '../../utils/formatters';
import { CalendarEventChip } from '../calendar-events/CalendarEventChip';
import { eventsForAthlete, eventsOnDate } from '../calendar-events/calendar-events';
import { BottomSheet, GlassCard } from '../glass';
import { canToggleKeySession, getKeySessionMenuLabel, isKeySession } from '../planning/key-session';
import { describeBoardDay, todayIsoDate } from '../planning/assignment-board';
import { formatDayLabel } from '../planning/schedule-weeks';
import { liveWorkoutCode } from '../planning/workout-code';
import { cn } from '../ui/utils';
import type { AthletePaceContext } from './athlete-estimate';
import { availableBoardActions, type BoardMenuAction } from './board-actions';
import { cellSummary } from './board-cell';
import { boardCellKey, type BoardChip, type BoardRow } from './board-grid';
import type { WeekEcho, WeekShadow } from './board-batch';
import { GarminChipMark, LastWeekEchoChip, LastWeekShadows, ReviewPendingMark, TONE_DOT, TONE_TEXT } from './BoardChipParts';
import { BoardChipPreview } from './BoardChipPreview';
import type { DayFirstViewProps } from './DayFirstView';
import { WorkoutTypeTag } from './LibraryRecipeCard';
import { libraryItemType } from './library-search';
import { dayFill, gridColumns, stepDay, swipeStep, typeColor, weekKmText } from './mobile-board';
import { RaceGhostChip, RaceGoalMarker } from './RaceDayParts';
import { AthleteWeekFlags, AthleteWeekSummary, GhostChip, RestBlock } from './WeekAutofillParts';
import { dayIndex } from './week-autofill.ts';
import { ActualTable, PlanTable, type LensTable } from './BoardFitLens';
import { FitOneLine } from '../brand/FitOneLine';

// Board spec option B, the phone: the whole week as a grid. The focused day is one wide column of full cells
// (type, main block, km, main pace, status); the other six days are slim stripes in the workout type's colour.
// A stripe or a day header focuses that day, a swipe moves a day (past the week's edge, to the next week), an
// empty cell of the focused day is picked for "Assign to N", and a workout opens its sheet: the lens's parts table at this athlete's paces with "Edit in the builder",
// move by day chips, duplicate, Garmin, remove.

export type MobileWeekBoardProps = Omit<DayFirstViewProps, 'openChipId' | 'onOpenChipChange'> & {
  /** The athlete's paces, for the cell's distance and main pace. */
  paceOf: (athleteId: string) => AthletePaceContext | undefined;
  /** Past the week's edge: the neighbouring week, focused on `date`. */
  onStepWeek: (step: -1 | 1, date: string) => void;
  onMove: (assignment: AssignedWorkout, date: string) => void;
  /** The board lens's table for one workout: its parts at this athlete's paces, and "Edit in the builder". */
  planTableFor: (chip: BoardChip<AssignedWorkout>) => LensTable;
  /** The workout the sheet shows, so a run already done can load its laps. */
  onSheetAssignment?: (assignment: AssignedWorkout | null) => void;
  /** The phone band's week cell: range text, ±1 week, and a way back when off this week. */
  weekBand: { label: string; onStep: (step: -1 | 1) => void; onThisWeek?: () => void };
  /** Last week's key/Library sessions by cell key, shown dashed in the focused day for comparison. */
  lastWeek?: ReadonlyMap<string, WeekShadow[]>;
  /** Last week's Library workout in a free cell (same as the computer's board): a tap schedules it. */
  echoes?: ReadonlyMap<string, WeekEcho>;
  onPlaceEcho?: (item: WeekEcho) => void;
  /** The athlete search field (the same one the computer's header has). */
  search?: ReactNode;
  /** The days with picked cells: the selection stays while the coach moves between days, like the computer's. */
  pickedDates?: ReadonlySet<string>;
};

type SheetState = { kind: 'workout'; id: string } | { kind: 'athlete'; athleteId: string } | null;

function weekDays(weekStart: string): string[] {
  const start = new Date(`${weekStart}T00:00:00Z`).getTime();
  return Array.from({ length: 7 }, (_, index) => new Date(start + index * 86_400_000).toISOString().slice(0, 10));
}

/** A code may wrap after its joints (+, @, ›, ·), never inside a number: "3×(10m+2m)@T". */
function breakable(code: string): string {
  return code.replace(/([+@›·])/g, '​$1');
}

function chipType(assignment: AssignedWorkout) {
  return libraryItemType({ name: assignment.name, workoutType: assignment.workoutType, steps: (assignment.resolvedSteps ?? []) as WorkoutStep[] });
}

function ScheduledRing({ scheduled, total, loading }: { scheduled: number; total: number; loading: boolean }) {
  const c = 2 * Math.PI * 7;
  const share = !loading && total > 0 ? Math.min(1, scheduled / total) : 0;
  return (
    <span className="g-mband-ring" aria-hidden="true">
      <svg viewBox="0 0 18 18">
        <circle className="g-ring-bg" cx="9" cy="9" r="7" />
        {share > 0 ? <circle className="g-ring-fg" cx="9" cy="9" r="7" strokeDasharray={`${share * c} ${c}`} transform="rotate(-90 9 9)" /> : null}
      </svg>
      {loading ? '…' : <bdi dir="ltr"><b>{scheduled}</b>/{total}</bdi>}
    </span>
  );
}

export function MobileWeekBoard({
  weekStart,
  groups = [],
  today,
  rows,
  selectedDate,
  onSelectedDateChange,
  events,
  onEventClick,
  weekBand,
  moreMenu,
  groupSelect,
  athleteChip,
  loading,
  dayCount,
  onAdd,
  onAction,
  onShowInList,
  onToggleKey,
  footer,
  autofill,
  onEditGhost,
  onEditRace,
  onRaceEvent,
  onToggleRestDay,
  picked,
  onTogglePick,
  onPickAll,
  pickBar,
  pickedDates,
  paceOf,
  onStepWeek,
  onMove,
  planTableFor,
  onSheetAssignment,
  lastWeek,
  echoes,
  onPlaceEcho,
  search,
}: MobileWeekBoardProps) {
  const days = useMemo(() => weekDays(weekStart), [weekStart]);
  const focusIndex = Math.max(0, days.indexOf(selectedDate));
  const [sheet, setSheet] = useState<SheetState>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const cellOf = (row: BoardRow<AssignedWorkout>, date: string) => row.cells.find((cell) => cell.date === date);
  const scheduledOn = (date: string) => rows.filter((row) => (cellOf(row, date)?.chips.length ?? 0) > 0).length;
  const free = rows.filter((row) => (cellOf(row, selectedDate)?.chips.length ?? 0) === 0);
  const allPicked = free.length > 0 && free.every((row) => picked.has(row.athleteId));

  const step = (direction: -1 | 1) => {
    const next = stepDay(focusIndex, direction);
    if (next.week === 0) onSelectedDateChange(days[next.index]);
    else {
      const start = new Date(`${days[0]}T00:00:00Z`).getTime() + next.week * 7 * 86_400_000;
      onStepWeek(next.week, new Date(start + next.index * 86_400_000).toISOString().slice(0, 10));
    }
  };

  const allChips = useMemo(() => rows.flatMap((row) => row.cells.flatMap((cell) => cell.chips)), [rows]);
  const sheetChip = sheet?.kind === 'workout' ? allChips.find((chip) => chip.id === sheet.id) ?? null : null;
  const sheetAssignment = sheetChip?.assignment ?? null;
  useEffect(() => { onSheetAssignment?.(sheetAssignment); }, [onSheetAssignment, sheetAssignment]);
  const sheetRow = sheet?.kind === 'athlete' ? rows.find((row) => row.athleteId === sheet.athleteId) ?? null : null;
  const focusInfo = describeBoardDay(selectedDate);

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="mobile-week-board">
      {/* One segmented capsule: week · group · scheduled ring · more. */}
      <div className="g-mband" data-testid="mobile-board-band">
        <div className="g-seg-cell">
          <button type="button" className="g-ghost-ic" aria-label={t('Previous week')} onClick={() => weekBand.onStep(-1)}>
            <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={cn('g-seg-date g-num', weekBand.onThisWeek && 'is-away')}
            aria-live="polite"
            disabled={!weekBand.onThisWeek}
            title={weekBand.onThisWeek ? t('This week') : undefined}
            onClick={weekBand.onThisWeek}
          >
            {weekBand.label}
          </button>
          <button type="button" className="g-ghost-ic" aria-label={t('Next week')} onClick={() => weekBand.onStep(1)}>
            <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>
        {groupSelect ? <div className="g-seg-cell g-seg-grow">{groupSelect}</div> : <div className="g-seg-grow" />}
        <div
          className="g-seg-cell"
          data-testid="day-count"
          aria-live="polite"
          aria-label={loading ? t('Loading…') : t('{count} of {total} scheduled', { count: dayCount.scheduled, total: dayCount.total })}
        >
          <ScheduledRing scheduled={dayCount.scheduled} total={dayCount.total} loading={loading} />
        </div>
        {moreMenu ? <div className="g-seg-cell g-seg-more">{moreMenu}</div> : null}
      </div>
      {search}
      {athleteChip ? <div className="flex min-w-0">{athleteChip}</div> : null}

      {rows.length === 0 ? (
        <p className="g-small g-muted m-0">{t('No athletes match these filters.')}</p>
      ) : (
        <GlassCard
          as="div"
          padding="none"
          className="g-mboard min-w-0 !p-0 [overflow:clip]"
          onTouchStart={(event: TouchEvent) => { const point = event.touches[0]; touch.current = point ? { x: point.clientX, y: point.clientY } : null; }}
          onTouchEnd={(event: TouchEvent) => {
            const start = touch.current;
            const point = event.changedTouches[0];
            touch.current = null;
            if (!start || !point) return;
            const direction = swipeStep(point.clientX - start.x, point.clientY - start.y, document.documentElement.dir !== 'ltr');
            if (direction !== 0) step(direction);
          }}
        >
          <div role="grid" aria-label={t('Board')} aria-rowcount={rows.length + 1} className="min-w-0">
            {/* Sticky day header: the letter and date of each day and how full it is; the focused day in full. */}
            <div role="row" className="g-mboard-head sticky top-[calc(env(safe-area-inset-top)+4rem)] z-20 grid" style={{ gridTemplateColumns: gridColumns(focusIndex) }}>
              <div role="columnheader" className="g-mboard-corner flex items-end px-2.5 pb-1.5">
                <span className="t-caption g-muted">{t('Athletes')}</span>
              </div>
              {days.map((date, index) => {
                const info = describeBoardDay(date);
                const focused = index === focusIndex;
                const fill = dayFill(scheduledOn(date), rows.length);
                const hasPicks = pickedDates?.has(date) ?? false;
                return (
                  <div role="columnheader" key={date} aria-selected={focused} className="min-w-0">
                    <button
                      type="button"
                      className={cn('g-mboard-day relative flex h-full w-full min-w-0 flex-col items-center justify-end gap-0.5 px-0.5 pb-1.5 pt-2', focused && 'is-focused')}
                      aria-label={focused
                        ? t('{day}: pick every free athlete', { day: formatDayLabel(date) })
                        : t('Show {day}', { day: formatDayLabel(date) })}
                      onClick={() => (focused ? onPickAll() : onSelectedDateChange(date))}
                      data-testid="mboard-day"
                      data-date={date}
                    >
                      <span className={cn('t-caption font-semibold leading-none', date === today ? 'text-g-accent' : focused ? 'text-g-text' : 'text-g-muted')}>
                        {focused ? info?.weekday : info?.weekday.charAt(0)}
                      </span>
                      <span className={cn('g-num leading-none', focused ? 'text-base font-bold text-g-text' : 't-small text-g-text-2', date === today && 'text-g-accent')}>{info?.day}</span>
                      <span className="g-mboard-fill" aria-hidden="true"><span style={{ inlineSize: `${Math.round(fill * 100)}%` }} /></span>
                      {hasPicks ? <span className="absolute end-1 top-1 h-1.5 w-1.5 rounded-full bg-g-accent" data-testid="mboard-day-picked" aria-hidden="true" /> : null}
                    </button>
                  </div>
                );
              })}
            </div>

            {rows.map((row) => {
              const result = autofill.results.get(row.athleteId);
              const km = weekKmText(result);
              const over = result?.targetKm != null && result.targetKm > 0
                && result.plannedQualityKm + result.plannedAutofillKm + result.unplannedKm > result.targetKm * 1.1;
              return (
                <div role="row" key={row.athleteId} className="g-mboard-row grid" style={{ gridTemplateColumns: gridColumns(focusIndex) }} data-day-row={row.athleteId}>
                  <div role="rowheader" className="g-mboard-name min-w-0">
                    <button
                      type="button"
                      className="flex h-full w-full min-w-0 flex-col items-start justify-center gap-0.5 px-2.5 py-2 text-start"
                      onClick={() => setSheet({ kind: 'athlete', athleteId: row.athleteId })}
                      aria-label={t('{name}: the week', { name: row.name })}
                      data-testid="mboard-name"
                    >
                      <FitOneLine lines={2} className="t-small font-semibold leading-tight text-g-text">{row.name}</FitOneLine>
                      {km ? <span className={cn('g-num t-caption', over ? 'text-partial' : 'text-g-muted')} data-testid="mboard-km">{km}</span> : null}
                    </button>
                    <span className="g-mboard-flags">
                      <AthleteWeekFlags
                        result={result}
                        active={autofill.active}
                        rebalancing={Boolean(autofill.rebalancing[row.athleteId])}
                        onToggleRebalance={() => autofill.toggleRebalance(row.athleteId)}
                      />
                    </span>
                  </div>
                  {days.map((date, index) => (index === focusIndex ? (
                    <FocusCell
                      key={date}
                      row={row}
                      date={date}
                      today={today}
                      chips={cellOf(row, date)?.chips ?? []}
                      events={eventsOnDate(eventsForAthlete(events, row.athleteId, groups), date)}
                      onEventClick={onEventClick}
                      autofill={autofill}
                      picked={picked.has(row.athleteId)}
                      onTogglePick={() => onTogglePick(row.athleteId)}
                      onOpen={(chip) => setSheet({ kind: 'workout', id: chip.id })}
                      onEditGhost={() => onEditGhost(row.athleteId, date)}
                      onEditRace={() => onEditRace?.(row.athleteId, date)}
                      onRaceEvent={onRaceEvent}
                      onCancelRest={() => onToggleRestDay(row.athleteId, date, false)}
                      pace={paceOf(row.athleteId)}
                      shadows={lastWeek?.get(boardCellKey(row.athleteId, date))}
                      echo={echoes?.get(boardCellKey(row.athleteId, date))}
                      onPlaceEcho={onPlaceEcho}
                    />
                  ) : (
                    <SlimCell
                      key={date}
                      row={row}
                      date={date}
                      chips={cellOf(row, date)?.chips ?? []}
                      hasEvent={eventsOnDate(eventsForAthlete(events, row.athleteId, groups), date).length > 0}
                      autofill={autofill}
                      onFocus={() => onSelectedDateChange(date)}
                    />
                  )))}
                </div>
              );
            })}
          </div>
        </GlassCard>
      )}

      {rows.length > 0 ? (
        <p className="g-small g-muted m-0 text-center" data-testid="mboard-hint">
          {allPicked
            ? t('Every free athlete on {day} is picked', { day: focusInfo ? `${focusInfo.weekday} ${focusInfo.day}` : '' })
            : t('Tap an empty cell to pick it, a stripe to open that day, swipe for the next day')}
        </p>
      ) : null}

      {/* Sticky above the bottom navigation: the one accent button of the screen. */}
      {/* Suggestions and Garmin send are plain buttons under the board; only the pick bar floats, while athletes are picked. */}
      {picked.size > 0 || (pickedDates?.size ?? 0) > 0 ? (
        <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center" data-testid="day-first-pickbar">{pickBar}</div>
      ) : (
        <div className="flex justify-center" data-testid="day-first-footer">{footer}</div>
      )}

      <WorkoutSheet
        chip={sheetChip}
        days={days}
        today={today}
        athleteName={sheetChip ? rows.find((row) => row.athleteId === sheetChip.athleteId)?.name ?? '' : ''}
        pace={sheetChip ? paceOf(sheetChip.athleteId) : undefined}
        onClose={() => setSheet(null)}
        onAction={(action, assignment) => { setSheet(null); onAction(action, assignment); }}
        onToggleKey={(assignment) => { setSheet(null); onToggleKey(assignment); }}
        onShowInList={(assignment) => { setSheet(null); onShowInList(assignment); }}
        onMove={(assignment, date) => { setSheet(null); onMove(assignment, date); }}
        onAddAnother={(chip) => { setSheet(null); onAdd(chip.athleteId, chip.date); }}
        planTable={sheetChip ? planTableFor(sheetChip) : null}
      />
      <AthleteSheet
        row={sheetRow}
        days={days}
        autofill={autofill}
        onClose={() => setSheet(null)}
        onOpenChip={(chip) => setSheet({ kind: 'workout', id: chip.id })}
        onShowDay={(date) => { setSheet(null); onSelectedDateChange(date); }}
      />
    </div>
  );
}

function FocusCell({
  row, date, today, chips, events, onEventClick, autofill, picked, onTogglePick, onOpen, onEditGhost, onEditRace, onRaceEvent, onCancelRest, pace, shadows, echo, onPlaceEcho,
}: {
  row: BoardRow<AssignedWorkout>;
  date: string;
  today: string;
  chips: Array<BoardChip<AssignedWorkout>>;
  events: DayFirstViewProps['events'];
  onEventClick?: DayFirstViewProps['onEventClick'];
  autofill: DayFirstViewProps['autofill'];
  picked: boolean;
  onTogglePick: () => void;
  onOpen: (chip: BoardChip<AssignedWorkout>) => void;
  onEditGhost: () => void;
  onEditRace: () => void;
  onRaceEvent?: (eventId: string) => void;
  onCancelRest: () => void;
  pace?: AthletePaceContext;
  shadows?: WeekShadow[];
  echo?: WeekEcho;
  onPlaceEcho?: (item: WeekEcho) => void;
}) {
  const ghosts = autofill.ghosts.get(boardCellKey(row.athleteId, date)) ?? [];
  const racePlan = autofill.raceGhosts.get(boardCellKey(row.athleteId, date));
  const isRest = chips.length === 0 && ghosts.length === 0 && autofill.restDaysFor(row.athleteId).includes(dayIndex(date));
  const empty = chips.length === 0 && ghosts.length === 0 && !racePlan && !isRest;
  return (
    <div role="gridcell" className="g-mboard-focus flex min-w-0 flex-col gap-1 p-1">
      {events.map((event) => <CalendarEventChip key={event.eventId} event={event} today={today} onClick={onEventClick} />)}
      {chips.map((chip) => <MobileCell key={chip.id} chip={chip} pace={pace} onOpen={() => onOpen(chip)} />)}
      {racePlan ? (
        racePlan.status === 'ok'
          ? <RaceGhostChip plan={racePlan} athleteName={row.name} onClick={onEditRace} />
          : <RaceGoalMarker plan={racePlan} onAddGoal={onRaceEvent ? () => onRaceEvent(racePlan.eventId) : undefined} />
      ) : null}
      {ghosts.map((item) => <GhostChip key={item.id} item={item} athleteName={row.name} onClick={onEditGhost} />)}
      {isRest ? <RestBlock label={t('Cancel rest day on {day}', { day: formatDayLabel(date) })} onCancel={onCancelRest} /> : null}
      {/* Last week on this weekday: in a free cell a tap schedules it again, as on the computer. */}
      {echo && chips.length === 0 && onPlaceEcho ? <LastWeekEchoChip item={echo} athleteName={row.name} onPlace={() => onPlaceEcho(echo)} /> : <LastWeekShadows items={shadows} />}
      {empty ? (
        <button
          type="button"
          className={cn('g-mboard-empty flex min-h-12 w-full items-center justify-center gap-1 rounded-g-sm', picked && 'is-picked')}
          aria-pressed={picked}
          aria-label={t('Pick {name} on {day}', { name: row.name, day: formatDayLabel(date) })}
          onClick={onTogglePick}
          data-testid="mboard-empty"
        >
          {picked ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
        </button>
      ) : null}
    </div>
  );
}

/** Cell B on the phone: the type, the main block, km and the main pace for this athlete, and the status. */
function MobileCell({ chip, pace, onOpen }: { chip: BoardChip<AssignedWorkout>; pace?: AthletePaceContext; onOpen: () => void }) {
  const assignment = chip.assignment;
  const steps = (assignment.resolvedSteps ?? []) as WorkoutStep[];
  const summary = useMemo(
    () => cellSummary({ steps, code: liveWorkoutCode({ ...assignment, steps }), pace, estimatedMeters: assignment.estimatedDistanceMeters }),
    [assignment, pace, steps],
  );
  const type = chipType(assignment);
  const draft = assignment.deliveryStatus === 'not_sent' && (assignment.status ?? 'assigned') === 'assigned';
  return (
    <button
      type="button"
      disabled={chip.pending}
      className={cn('g-mboard-cell flex w-full min-w-0 flex-col items-start gap-0.5 rounded-g-sm px-2 py-1.5 text-start', chip.pending && 'animate-pulse', draft && 'is-draft')}
      style={{ '--type': typeColor(type) } as CSSProperties}
      aria-label={chip.isKey
        ? t('{name}, {status}, key session. Open actions', { name: chip.name, status: chip.statusLabel })
        : t('{name}, {status}. Open actions', { name: chip.name, status: chip.statusLabel })}
      onClick={onOpen}
      data-testid="mboard-cell"
    >
      <span className="flex w-full min-w-0 items-center gap-1">
        <WorkoutTypeTag workoutType={type} className="g-type-tag-sm g-mboard-type" />
        <span className="flex-1" />
        {chip.isKey ? <Star className="h-3 w-3 shrink-0 fill-current text-partial" aria-hidden="true" /> : null}
        <GarminChipMark assignment={assignment} />
      </span>
      <bdi dir="ltr" className="g-num line-clamp-2 block w-full min-w-0 break-words text-start t-small font-semibold leading-tight text-g-text" data-testid="mboard-code">
        {breakable(summary.block) || chip.name}
      </bdi>
      <span className="g-num flex w-full min-w-0 items-center gap-1.5 t-caption">
        {summary.meters != null ? <span className="shrink-0 text-g-text-2">{formatPlannedDistance(summary.meters / 1000)}</span> : null}
        {summary.mainPace != null ? <span className="min-w-0 truncate text-g-muted">{formatPace(summary.mainPace)}</span> : null}
        <span className="flex-1" />
        <span className={cn('h-2 w-2 shrink-0 rounded-full', TONE_DOT[chip.tone])} role="img" aria-label={chip.statusLabel} title={chip.statusLabel} />
        <ReviewPendingMark assignment={assignment} />
      </span>
    </button>
  );
}

/** Another day of the week: a stripe per workout in its type's colour, a dashed one per suggestion. */
function SlimCell({ row, date, chips, hasEvent, autofill, onFocus }: {
  row: BoardRow<AssignedWorkout>;
  date: string;
  chips: Array<BoardChip<AssignedWorkout>>;
  hasEvent: boolean;
  autofill: DayFirstViewProps['autofill'];
  onFocus: () => void;
}) {
  const ghosts = autofill.ghosts.get(boardCellKey(row.athleteId, date)) ?? [];
  const race = autofill.raceGhosts.get(boardCellKey(row.athleteId, date));
  const rest = chips.length === 0 && ghosts.length === 0 && autofill.restDaysFor(row.athleteId).includes(dayIndex(date));
  const label = chips.length > 0
    ? `${formatDayLabel(date)}: ${chips.map((chip) => `${chip.name}, ${chip.statusLabel}`).join('; ')}`
    : t('Show {day}', { day: formatDayLabel(date) });
  return (
    <div role="gridcell" className="g-mboard-slim min-w-0">
      <button type="button" className="flex h-full w-full min-w-0 flex-col items-center justify-center gap-1 py-1.5" onClick={onFocus} aria-label={label} data-testid="mboard-slim">
        {chips.length > 0 ? (
          <span className="flex min-h-7 w-full flex-1 items-stretch justify-center gap-[3px]">
            {chips.map((chip) => (
              <span
                key={chip.id}
                className={cn('g-mboard-stripe', chip.pending && 'animate-pulse', chip.assignment.deliveryStatus === 'not_sent' && 'is-draft')}
                style={{ '--type': typeColor(chipType(chip.assignment)) } as CSSProperties}
                data-tone={chip.tone}
              />
            ))}
          </span>
        ) : ghosts.length > 0 ? (
          <span
            className="g-mboard-stripe is-ghost min-h-7 flex-1"
            style={ghosts.some((item) => item.kind === 'quality') ? { borderColor: typeColor(ghosts.find((item) => item.kind === 'quality')?.workoutType) } : undefined}
            aria-hidden="true"
          />
        ) : race ? (
          <Flag className="h-3.5 w-3.5 text-missed" aria-hidden="true" />
        ) : rest ? (
          <span className="t-caption leading-none text-g-muted" aria-hidden="true">–</span>
        ) : null}
        {chips.some((chip) => chip.tone !== 'planned' && chip.tone !== 'neutral') ? (
          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', TONE_DOT[chips.find((chip) => chip.tone !== 'planned' && chip.tone !== 'neutral')!.tone])} aria-hidden="true" />
        ) : hasEvent ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-g-accent" aria-hidden="true" /> : null}
      </button>
    </div>
  );
}

const SHEET_ACTION_LABELS: Record<Exclude<BoardMenuAction, 'move'>, string> = {
  open: tk('Workout details'),
  replace: tk('Replace'),
  duplicate: tk('Duplicate'),
  draft: tk('Back to draft (off Garmin)'),
  remove: tk('Remove'),
};

function WorkoutSheet({
  chip, days, today, athleteName, pace, onClose, onAction, onToggleKey, onShowInList, onMove, onAddAnother, planTable,
}: {
  chip: BoardChip<AssignedWorkout> | null;
  days: string[];
  today: string;
  athleteName: string;
  pace?: AthletePaceContext;
  onClose: () => void;
  onAction: (action: BoardMenuAction, assignment: AssignedWorkout) => void;
  onToggleKey: (assignment: AssignedWorkout) => void;
  onShowInList: (assignment: AssignedWorkout) => void;
  onMove: (assignment: AssignedWorkout, date: string) => void;
  onAddAnother: (chip: BoardChip<AssignedWorkout>) => void;
  planTable: LensTable | null;
}) {
  const [moving, setMoving] = useState(false);
  const assignment = chip?.assignment;
  const actions = assignment ? availableBoardActions(assignment, chip.pending, todayIsoDate()) : [];
  const close = () => { setMoving(false); onClose(); };
  const steps = (assignment?.resolvedSteps ?? []) as WorkoutStep[];
  const summary = assignment ? cellSummary({ steps, code: liveWorkoutCode({ ...assignment, steps }), pace, estimatedMeters: assignment.estimatedDistanceMeters }) : null;
  return (
    <BottomSheet
      open={Boolean(chip)}
      onOpenChange={(open) => { if (!open) close(); }}
      title={chip?.name ?? ''}
      description={chip ? `${athleteName} · ${formatDayLabel(chip.date)}` : undefined}
      size="lg"
    >
      {chip && assignment && summary ? (
        <div className="flex min-w-0 flex-col gap-3" data-testid="mboard-workout-sheet">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="inline-flex" style={{ "--type": typeColor(chipType(assignment)) } as CSSProperties}><WorkoutTypeTag workoutType={chipType(assignment)} className="g-mboard-type" /></span>
            <span className={cn('inline-flex items-center gap-1 t-small font-medium', TONE_TEXT[chip.tone])}>
              <span className={cn('h-2 w-2 rounded-full', TONE_DOT[chip.tone])} aria-hidden="true" />
              {chip.statusLabel}
            </span>
            <GarminChipMark assignment={assignment} />
            {summary.meters != null ? <span className="g-num t-small text-g-text-2">{formatPlannedDistance(summary.meters / 1000)}</span> : null}
            {summary.mainPace != null ? <span className="g-num t-small text-g-muted">{formatPace(summary.mainPace)}</span> : null}
          </div>
          <BoardChipPreview assignment={assignment} titled />
          {planTable && !chip.pending ? (planTable.kind === 'actual' ? <ActualTable table={planTable} /> : <PlanTable table={planTable} />) : null}

          {moving ? (
            <div className="flex min-w-0 flex-col gap-2" data-testid="mboard-move">
              <span className="t-small font-semibold text-g-text">{t('To which day?')}</span>
              <div className="grid grid-cols-7 gap-1">
                {days.map((date) => {
                  const info = describeBoardDay(date);
                  const current = date === chip.date;
                  return (
                    <button
                      key={date}
                      type="button"
                      className="g-chip flex min-h-12 flex-col items-center justify-center gap-0 px-0"
                      aria-pressed={current}
                      disabled={current || date < today}
                      onClick={() => onMove(assignment, date)}
                      aria-label={t('Move to {day}', { day: formatDayLabel(date) })}
                      data-testid="mboard-move-day"
                    >
                      <span className="t-caption leading-none">{info?.weekday.charAt(0)}</span>
                      <span className="g-num leading-none">{info?.day}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <ul className="g-mboard-list m-0 list-none p-0" data-testid="mboard-actions">
            {actions.includes('move') ? <SheetRow label={t('Move to another date')} onClick={() => setMoving((value) => !value)} pressed={moving} /> : null}
            {actions.filter((action): action is Exclude<BoardMenuAction, 'move' | 'remove'> => action !== 'move' && action !== 'remove').map((action) => (
              <SheetRow key={action} label={t(SHEET_ACTION_LABELS[action])} onClick={() => onAction(action, assignment)} />
            ))}
            {!chip.pending && canToggleKeySession(assignment) ? (
              <SheetRow label={getKeySessionMenuLabel(isKeySession(assignment))} onClick={() => onToggleKey(assignment)} />
            ) : null}
            <SheetRow label={t('Add another workout on this day')} onClick={() => onAddAnother(chip)} />
            <SheetRow label={t('Show in list')} onClick={() => onShowInList(assignment)} />
            {actions.includes('remove') ? <SheetRow label={t('Remove')} danger onClick={() => onAction('remove', assignment)} /> : null}
          </ul>
        </div>
      ) : null}
    </BottomSheet>
  );
}

function SheetRow({ label, icon, danger = false, pressed, onClick }: { label: string; icon?: ReactNode; danger?: boolean; pressed?: boolean; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        className={cn('g-mboard-action flex min-h-12 w-full items-center gap-2 px-3.5 text-start t-small font-medium', danger ? 'text-missed' : 'text-g-text')}
        aria-pressed={pressed}
        onClick={onClick}
      >
        {icon}
        <span className="flex-1">{label}</span>
        {danger ? null : <ChevronLeft className="h-4 w-4 text-g-muted rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />}
      </button>
    </li>
  );
}

/** The athlete's week: km against the target, the suggestions to approve, and each day's workouts. */
function AthleteSheet({ row, days, autofill, onClose, onOpenChip, onShowDay }: {
  row: BoardRow<AssignedWorkout> | null;
  days: string[];
  autofill: DayFirstViewProps['autofill'];
  onClose: () => void;
  onOpenChip: (chip: BoardChip<AssignedWorkout>) => void;
  onShowDay: (date: string) => void;
}) {
  const result = row ? autofill.results.get(row.athleteId) : undefined;
  return (
    <BottomSheet open={Boolean(row)} onOpenChange={(open) => { if (!open) onClose(); }} title={row?.name ?? ''} description={weekKmText(result) || undefined} size="lg">
      {row ? (
        <div className="flex min-w-0 flex-col gap-3" data-testid="mboard-athlete-sheet">
          <AthleteWeekSummary
            context={autofill.contextByAthlete.get(row.athleteId)}
            result={result}
            active={autofill.active}
            busy={autofill.busyIds.includes(row.athleteId)}
            onApprove={() => void autofill.approve([row.athleteId])}
          />
          <ul className="g-mboard-list m-0 list-none p-0">
            {days.map((date) => {
              const chips = row.cells.find((cell) => cell.date === date)?.chips ?? [];
              const info = describeBoardDay(date);
              return (
                <li key={date} className="flex min-h-12 min-w-0 items-center gap-2 px-3.5 py-1.5">
                  <button type="button" className="g-num w-12 shrink-0 text-start t-small text-g-muted" onClick={() => onShowDay(date)} aria-label={t('Show {day}', { day: formatDayLabel(date) })}>
                    {info?.weekday.charAt(0)} {info?.day}
                  </button>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    {chips.length === 0 ? <span className="t-small text-g-muted">—</span> : chips.map((chip) => (
                      <button key={chip.id} type="button" className="flex min-w-0 items-center gap-2 text-start" onClick={() => onOpenChip(chip)}>
                        <span className="g-mboard-stripe h-5 shrink-0" style={{ '--type': typeColor(chipType(chip.assignment)) } as CSSProperties} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate t-small text-g-text">{chip.name}</span>
                        <span className={cn('h-2 w-2 shrink-0 rounded-full', TONE_DOT[chip.tone])} role="img" aria-label={chip.statusLabel} />
                      </button>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </BottomSheet>
  );
}
