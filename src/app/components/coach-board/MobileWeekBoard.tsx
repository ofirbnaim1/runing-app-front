import { useMemo, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from 'react';
import { Check, ChevronLeft, ChevronRight, Flag, Plus, Star } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { withBackNavigation } from '../../navigation/backNavigation';
import { NoSeasonPlanTag } from './BoardSeasonMark';
import { boardAthletePagePath } from './board-season-mark.ts';
import type { AssignedWorkout, WorkoutStep } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatPace, formatPlannedDistance } from '../../utils/formatters';
import { CalendarEventChip } from '../calendar-events/CalendarEventChip';
import { eventsForAthlete, eventsOnDate } from '../calendar-events/calendar-events';
import { BottomSheet, GlassCard } from '../glass';
import { describeBoardDay } from '../planning/assignment-board';
import { formatDayLabel } from '../planning/schedule-weeks';
import { liveWorkoutCode } from '../planning/workout-code';
import { cn } from '../ui/utils';
import type { AthletePaceContext } from './athlete-estimate';
import { cellSummary } from './board-cell';
import { boardCellKey, type BoardChip, type BoardRow } from './board-grid';
import type { WeekShadow } from './board-batch';
import { GarminChipMark, LastWeekShadows, MovedTraces, PlannedForLine, ReviewPendingMark, TONE_DOT } from './BoardChipParts';
import { MovedByAthleteChip } from '../planning/MovedByAthleteChip';
import type { CalendarEvent } from '../../api/range-events-contracts';
import type { RangeSelection } from '../planning/range-ops';
import type { BoardMenuAction } from './board-actions';
import type { WeekAutofillApi } from './useWeekAutofill';
import { WorkoutTypeTag } from './LibraryRecipeCard';
import { libraryItemType } from './library-search';
import { dayFill, gridColumns, stepDay, swipeStep, typeColor, boardWeekKmFill, boardWeekKmText } from './mobile-board';
import { RaceGhostChip, RaceGoalMarker } from './RaceDayParts';
import { AthleteBoardGoal, AthleteDeloadTag, AthleteWeekFlags, AthleteWeekSummary, GhostChip, RestBlock, WeekKmBar } from './WeekAutofillParts';
import { dayIndex } from './week-autofill.ts';
import { breakAtJoints, FitOneLine } from '../brand/FitOneLine';

// Board spec option B, the phone: the whole week as a grid. The focused day is one wide column of full cells
// (type, main block, km, main pace, status); the other six days are slim stripes in the workout type's colour.
// A stripe or a day header focuses that day, a swipe moves a day (past the week's edge, to the next week), an
// empty cell of the focused day is picked for "Assign to N", and a workout opens the board's one workout card
// (the same as on desktop).

type BoardPhoneBase = {
  weekStart: string;
  /** Group members, so a group's race or note shows on its athletes' rows. */
  groups?: ReadonlyArray<{ groupId: string; memberAthleteIds?: ReadonlyArray<string> }>;
  today: string;
  rows: ReadonlyArray<BoardRow<AssignedWorkout>>;
  /** athleteId -> season plan state (approved / draft / none), for the tag beside the name. */
  seasonPlans?: ReadonlyMap<string, string>;
  selectedDate: string;
  onSelectedDateChange: (date: string) => void;
  rangeSelection: RangeSelection;
  events: ReadonlyArray<CalendarEvent>;
  onEventClick?: (event: CalendarEvent) => void;
  weekNav: ReactNode;
  moreMenu: ReactNode;
  groupSelect: ReactNode;
  athleteChip: ReactNode;
  loading: boolean;
  dayCount: { scheduled: number; total: number };
  openChipId: string | null;
  onOpenChipChange: (id: string | null) => void;
  onAdd: (athleteId: string, date: string) => void;
  onAction: (action: BoardMenuAction, assignment: AssignedWorkout) => void;
  onShowInList: (assignment: AssignedWorkout) => void;
  onToggleKey: (assignment: AssignedWorkout) => void;
  /** The sticky bottom action: "Send to Garmin". */
  footer: ReactNode;
  /** Week autofill: ghost suggestions, the week summary of each athlete, rest days. */
  autofill: WeekAutofillApi;
  onEditGhost: (athleteId: string, date: string) => void;
  /** Opens the race-day plan editor of that athlete and day. */
  onEditRace?: (athleteId: string, date: string) => void;
  /** Opens a race event (by id) to add its goal time or distance. */
  onRaceEvent?: (eventId: string) => void;
  onToggleRestDay: (athleteId: string, date: string, rest: boolean) => void;
  /** Board studio 6, targets first: the athletes picked on the day (a day that has a workout is skipped). */
  picked: ReadonlySet<string>;
  onTogglePick: (athleteId: string) => void;
  onPickAll: () => void;
  /** Shown instead of the footer while athletes are picked: "Assign to N". */
  pickBar: ReactNode;
};

export type MobileWeekBoardProps = Omit<BoardPhoneBase, 'openChipId' | 'onOpenChipChange' | 'onAction' | 'onShowInList' | 'onToggleKey'> & {
  /** The athlete's paces, for the cell's distance and main pace. */
  paceOf: (athleteId: string) => AthletePaceContext | undefined;
  /** Past the week's edge: the neighbouring week, focused on `date`. */
  onStepWeek: (step: -1 | 1, date: string) => void;
  /** A tap on a workout (or on one in the athlete's week): the board's workout card. */
  onOpenWorkout: (chip: BoardChip<AssignedWorkout>) => void;
  /** The phone band's week cell: range text, ±1 week, and a way back when off this week. */
  weekBand: { label: string; onStep: (step: -1 | 1) => void; onThisWeek?: () => void };
  /** Last week's key/Library sessions by cell key, shown dashed in the focused day for comparison. */
  lastWeek?: ReadonlyMap<string, WeekShadow[]>;
  /** The athlete search field (the same one the computer's header has). */
  search?: ReactNode;
  /** The days with picked cells: the selection stays while the coach moves between days, like the computer's. */
  pickedDates?: ReadonlySet<string>;
};

type SheetState = { kind: 'athlete'; athleteId: string } | null;

function weekDays(weekStart: string): string[] {
  const start = new Date(`${weekStart}T00:00:00Z`).getTime();
  return Array.from({ length: 7 }, (_, index) => new Date(start + index * 86_400_000).toISOString().slice(0, 10));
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
  seasonPlans,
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
  onOpenWorkout,
  lastWeek,
  search,
}: MobileWeekBoardProps) {
  const days = useMemo(() => weekDays(weekStart), [weekStart]);
  const focusIndex = Math.max(0, days.indexOf(selectedDate));
  const [sheet, setSheet] = useState<SheetState>(null);
  const location = useLocation();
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
                      <span className={cn('g-num leading-none', focused ? 'text-base font-bold text-g-text' : 't-small text-g-text-2', date === today && 'text-g-accent')}>{focused ? info?.dayMonth : info?.day}</span>
                      <span className="g-mboard-fill" aria-hidden="true"><span style={{ inlineSize: `${Math.round(fill * 100)}%` }} /></span>
                      {hasPicks ? <span className="absolute end-1 top-1 h-1.5 w-1.5 rounded-full bg-g-accent" data-testid="mboard-day-picked" aria-hidden="true" /> : null}
                    </button>
                  </div>
                );
              })}
            </div>

            {rows.map((row) => {
              const result = autofill.results.get(row.athleteId);
              const km = boardWeekKmText(autofill.contextByAthlete.get(row.athleteId)?.completedKm, result);
              const kmFill = boardWeekKmFill(autofill.contextByAthlete.get(row.athleteId)?.completedKm, result);
              const over = result?.targetKm != null && result.targetKm > 0 && !result.targetIsProposal
                && result.plannedQualityKm + result.plannedAutofillKm + result.unplannedKm > result.targetKm * 1.1;
              return (
                <div role="row" key={row.athleteId} className="g-mboard-row grid" style={{ gridTemplateColumns: gridColumns(focusIndex) }} data-day-row={row.athleteId}>
                  <div role="rowheader" className="g-mboard-name min-w-0">
                    {/* Option A of the 2026-12-18 sketch, as on the computer: name, then every state tag in one
                        line, the goal in its frosted box, the km with its bar. The week button lies over the
                        whole cell, so a tap anywhere but the name still opens the athlete's week; "לבדיקה" sits
                        above it and keeps its own tap. */}
                    <div className="flex min-w-0 flex-col items-start gap-1 px-2.5 py-2">
                      {/* 2026-12-25: the name itself opens the athlete page; the rest of the cell still opens the
                          athlete's week (this button covers the cell under the name and the tags). */}
                      <button
                        type="button"
                        className="absolute inset-0 focus-visible:rounded-g-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-g-accent"
                        onClick={() => setSheet({ kind: 'athlete', athleteId: row.athleteId })}
                        aria-label={t('{name}: the week', { name: row.name })}
                        data-testid="mboard-name"
                      />
                      <Link
                        to={boardAthletePagePath(row.athleteId)}
                        state={withBackNavigation({}, { to: `${location.pathname}${location.search}`, label: t('Calendar') })}
                        className="relative z-[1] min-w-0 max-w-full rounded-g-sm text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent"
                        aria-label={t('{name}: athlete page', { name: row.name })}
                        data-testid="mboard-name-link"
                      >
                        <FitOneLine lines={2} className="t-small font-semibold leading-tight text-g-text underline decoration-g-hair underline-offset-2">{row.name}</FitOneLine>
                      </Link>
                      <span className="flex min-w-0 flex-wrap items-center gap-1 empty:hidden" data-testid="mboard-tags">
                        <span className="relative z-[1] inline-flex empty:hidden">
                          <AthleteWeekFlags
                            result={result}
                            active={autofill.active}
                            rebalancing={Boolean(autofill.rebalancing[row.athleteId])}
                            onToggleRebalance={() => autofill.toggleRebalance(row.athleteId)}
                          />
                        </span>
                        <AthleteDeloadTag context={autofill.contextByAthlete.get(row.athleteId)} />
                        <NoSeasonPlanTag state={seasonPlans?.get(row.athleteId)} compact />
                      </span>
                      <AthleteBoardGoal goal={row.goal} today={today} stacked />
                      {km ? (
                        <span className="mt-0.5 flex w-full min-w-0 flex-col gap-1">
                          <span className={cn('g-num t-caption', over ? 'text-partial' : 'text-g-text-2')} data-testid="mboard-km">{km}</span>
                          {kmFill != null ? <WeekKmBar fill={kmFill} over={over} className="w-full flex-none" /> : null}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {days.map((date, index) => (index === focusIndex ? (
                    <FocusCell
                      key={date}
                      row={row}
                      date={date}
                      today={today}
                      chips={cellOf(row, date)?.chips ?? []}
                      moved={cellOf(row, date)?.moved ?? []}
                      events={eventsOnDate(eventsForAthlete(events, row.athleteId, groups), date)}
                      onEventClick={onEventClick}
                      autofill={autofill}
                      picked={picked.has(row.athleteId)}
                      onTogglePick={() => onTogglePick(row.athleteId)}
                      onOpen={onOpenWorkout}
                      onEditGhost={() => onEditGhost(row.athleteId, date)}
                      onEditRace={() => onEditRace?.(row.athleteId, date)}
                      onRaceEvent={onRaceEvent}
                      onCancelRest={() => onToggleRestDay(row.athleteId, date, false)}
                      pace={paceOf(row.athleteId)}
                      shadows={lastWeek?.get(boardCellKey(row.athleteId, date))}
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

      <AthleteSheet
        row={sheetRow}
        days={days}
        autofill={autofill}
        onClose={() => setSheet(null)}
        onOpenChip={(chip) => { setSheet(null); onOpenWorkout(chip); }}
        onShowDay={(date) => { setSheet(null); onSelectedDateChange(date); }}
      />
    </div>
  );
}

function FocusCell({
  row, date, today, chips, moved, events, onEventClick, autofill, picked, onTogglePick, onOpen, onEditGhost, onEditRace, onRaceEvent, onCancelRest, pace, shadows,
}: {
  row: BoardRow<AssignedWorkout>;
  date: string;
  today: string;
  chips: Array<BoardChip<AssignedWorkout>>;
  moved: Array<BoardChip<AssignedWorkout>>;
  events: BoardPhoneBase['events'];
  onEventClick?: BoardPhoneBase['onEventClick'];
  autofill: BoardPhoneBase['autofill'];
  picked: boolean;
  onTogglePick: () => void;
  onOpen: (chip: BoardChip<AssignedWorkout>) => void;
  onEditGhost: () => void;
  onEditRace: () => void;
  onRaceEvent?: (eventId: string) => void;
  onCancelRest: () => void;
  pace?: AthletePaceContext;
  shadows?: WeekShadow[];
}) {
  const ghosts = autofill.ghosts.get(boardCellKey(row.athleteId, date)) ?? [];
  const racePlan = autofill.raceGhosts.get(boardCellKey(row.athleteId, date));
  const isRest = chips.length === 0 && ghosts.length === 0 && autofill.restDaysFor(row.athleteId).includes(dayIndex(date));
  const empty = chips.length === 0 && ghosts.length === 0 && !racePlan && !isRest;
  return (
    <div role="gridcell" className="g-mboard-focus flex min-w-0 flex-col gap-1 p-1">
      {events.map((event) => <CalendarEventChip key={event.eventId} event={event} today={today} onClick={onEventClick} />)}
      {chips.map((chip) => <MobileCell key={chip.id} chip={chip} pace={pace} athleteName={row.name} onOpen={() => onOpen(chip)} />)}
      <MovedTraces chips={moved} onOpen={onOpen} />
      {racePlan ? (
        racePlan.status === 'ok'
          ? <RaceGhostChip plan={racePlan} athleteName={row.name} onClick={onEditRace} />
          : <RaceGoalMarker plan={racePlan} onAddGoal={onRaceEvent ? () => onRaceEvent(racePlan.eventId) : undefined} />
      ) : null}
      {ghosts.map((item) => <GhostChip key={item.id} item={item} athleteName={row.name} onClick={onEditGhost} />)}
      {isRest ? <RestBlock label={t('Cancel rest day on {day}', { day: formatDayLabel(date) })} onCancel={onCancelRest} /> : null}
      <LastWeekShadows items={shadows} />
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
function MobileCell({ chip, pace, onOpen, athleteName }: { chip: BoardChip<AssignedWorkout>; pace?: AthletePaceContext; onOpen: () => void; athleteName?: string }) {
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
        ? t('{name}, {status}, key session. Open the workout', { name: chip.name, status: chip.statusLabel })
        : t('{name}, {status}. Open the workout', { name: chip.name, status: chip.statusLabel })}
      onClick={onOpen}
      data-testid="mboard-cell"
    >
      <span className="flex w-full min-w-0 items-center gap-1">
        <WorkoutTypeTag workoutType={type} className="g-type-tag-sm g-mboard-type" />
        <span className="flex-1" />
        {chip.isKey ? <Star className="h-3 w-3 shrink-0 fill-current text-partial" aria-hidden="true" /> : null}
        <GarminChipMark assignment={assignment} />
      </span>
      <FitOneLine dir="ltr" minPx={10} className="g-num w-full text-start t-small font-semibold leading-tight text-g-text" data-testid="mboard-code">
        {breakAtJoints(summary.block || chip.name)}
      </FitOneLine>
      <span className="g-num flex w-full min-w-0 items-center gap-1.5 t-caption">
        {summary.meters != null ? <span className="shrink-0 text-g-text-2">{formatPlannedDistance(summary.meters / 1000)}</span> : null}
        {summary.mainPace != null ? <span className="min-w-0 truncate text-g-muted">{formatPace(summary.mainPace)}</span> : null}
        <span className="flex-1" />
        <span className={cn('h-2 w-2 shrink-0 rounded-full', TONE_DOT[chip.tone])} role="img" aria-label={chip.statusLabel} title={chip.statusLabel} />
        <ReviewPendingMark assignment={assignment} />
      </span>
      {assignment.movedByAthleteAt ? <MovedByAthleteChip assignment={assignment} athleteName={athleteName} className="mt-0.5" /> : null}
      <PlannedForLine chip={chip} />
    </button>
  );
}

/** Another day of the week: a stripe per workout in its type's colour, a dashed one per suggestion. */
function SlimCell({ row, date, chips, hasEvent, autofill, onFocus }: {
  row: BoardRow<AssignedWorkout>;
  date: string;
  chips: Array<BoardChip<AssignedWorkout>>;
  hasEvent: boolean;
  autofill: BoardPhoneBase['autofill'];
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

/** The athlete's week: km against the target, the suggestions to approve, and each day's workouts. */
function AthleteSheet({ row, days, autofill, onClose, onOpenChip, onShowDay }: {
  row: BoardRow<AssignedWorkout> | null;
  days: string[];
  autofill: BoardPhoneBase['autofill'];
  onClose: () => void;
  onOpenChip: (chip: BoardChip<AssignedWorkout>) => void;
  onShowDay: (date: string) => void;
}) {
  const result = row ? autofill.results.get(row.athleteId) : undefined;
  return (
    <BottomSheet open={Boolean(row)} onOpenChange={(open) => { if (!open) onClose(); }} title={row?.name ?? ''} description={boardWeekKmText(row ? autofill.contextByAthlete.get(row.athleteId)?.completedKm : undefined, result) || undefined} size="lg">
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
