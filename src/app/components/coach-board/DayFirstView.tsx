import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';
import type { AssignedWorkout } from '../../api/planning-contracts';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { t } from '../../i18n/i18n.ts';
import { CalendarEventChip } from '../calendar-events/CalendarEventChip';
import { eventsOnDate } from '../calendar-events/calendar-events';
import { GlassAvatar, GlassCard } from '../glass';
import { describeBoardDay } from '../planning/assignment-board';
import { formatDayLabel } from '../planning/schedule-weeks';
import { isDayInSelection, type RangeSelection } from '../planning/range-ops';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '../ui/dropdown-menu';
import type { BoardMenuAction } from './board-actions';
import type { BoardChip, BoardRow } from './board-grid';
import { ChipMenuItems, GarminChipMark, ReviewPendingMark, TONE_DOT, TONE_TEXT } from './BoardChipParts';
import { boardCellKey } from './board-grid';
import { AthleteWeekFlags, AthleteWeekSummary, GhostChip, RestBlock } from './WeekAutofillParts';
import { RaceGhostChip, RaceGoalMarker } from './RaceDayParts';
import { dayIndex } from './week-autofill.ts';
import type { WeekAutofillApi } from './useWeekAutofill';

// C5: the phone's board is day-first. A week strip picks the day; below it a row per athlete shows that
// day's workout or a "+". The "+" opens the Library sheet and a pick places the workout at once (the
// toast offers Undo), so placing one workout is: day, "+", workout.

export type DayFirstViewProps = {
  weekStart: string;
  today: string;
  rows: ReadonlyArray<BoardRow<AssignedWorkout>>;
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

function weekDays(weekStart: string): string[] {
  const days: string[] = [];
  const start = new Date(`${weekStart}T00:00:00Z`);
  for (let index = 0; index < 7; index += 1) {
    const day = new Date(start.getTime() + index * 86_400_000);
    days.push(day.toISOString().slice(0, 10));
  }
  return days;
}

export function DayFirstView({
  weekStart,
  today,
  rows,
  selectedDate,
  onSelectedDateChange,
  rangeSelection,
  events,
  onEventClick,
  weekNav,
  moreMenu,
  groupSelect,
  athleteChip,
  loading,
  dayCount,
  openChipId,
  onOpenChipChange,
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
}: DayFirstViewProps) {
  const days = weekDays(weekStart);
  const sharedEvents = eventsOnDate(events.filter((event) => !event.athleteId), selectedDate);
  const taken = (row: BoardRow<AssignedWorkout>) => (row.cells.find((cell) => cell.date === selectedDate)?.chips.length ?? 0) > 0;
  const free = rows.filter((row) => !taken(row));
  const allPicked = free.length > 0 && free.every((row) => picked.has(row.athleteId));
  const hasWork = (date: string) => rows.some((row) => (row.cells.find((cell) => cell.date === date)?.chips.length ?? 0) > 0)
    || eventsOnDate(events, date).length > 0;
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="day-first-view">
      <GlassCard padding="sm" className="flex min-w-0 flex-col gap-2">
        <div className="flex min-w-0 items-center justify-between gap-2">
          {weekNav}
          {moreMenu}
        </div>
        <div className="grid grid-cols-7 gap-1" role="radiogroup" aria-label={t('Day')}>
          {days.map((date) => {
            const info = describeBoardDay(date);
            const checked = date === selectedDate;
            const picked = isDayInSelection(rangeSelection, date);
            return (
              <button
                key={date}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={`${info?.weekday ?? ''} ${info?.day ?? ''}`.trim()}
                onClick={() => onSelectedDateChange(date)}
                className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-g-md text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent ${checked ? 'bg-[image:var(--g-grad)] text-g-on-accent' : picked ? 'bg-g-accent/20 text-g-text' : 'text-g-text-2 hover:bg-white/5'}`}
              >
                <span className="t-caption font-semibold">{info?.weekday.charAt(0)}</span>
                <span className={`g-num text-lg leading-none ${date === today && !checked ? 'text-g-accent' : ''}`}>{info?.day}</span>
                <span className={`h-1 w-1 rounded-full ${hasWork(date) ? (checked ? 'bg-g-on-accent' : 'bg-g-accent') : 'bg-transparent'}`} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </GlassCard>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {groupSelect}
          {athleteChip}
        </div>
        <span className="g-small g-muted g-num" data-testid="day-count" aria-live="polite">
          {loading ? t('Loading…') : t('{count} of {total} scheduled', { count: dayCount.scheduled, total: dayCount.total })}
        </span>
      </div>

      {rows.length > 0 ? (
        <div className="-mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label={t('Athletes on {day}', { day: formatDayLabel(selectedDate) })} data-testid="day-pick-chips">
          <button type="button" className="g-chip g-chip-sm shrink-0" aria-pressed={allPicked} disabled={free.length === 0} onClick={onPickAll} data-testid="day-pick-all">
            {t('The whole group')}
          </button>
          {rows.map((row) => {
            const busy = taken(row);
            return (
              <button
                key={row.athleteId}
                type="button"
                className="g-chip g-chip-sm shrink-0"
                aria-pressed={picked.has(row.athleteId)}
                disabled={busy}
                title={busy ? t('Already has a workout on this day') : undefined}
                onClick={() => onTogglePick(row.athleteId)}
                data-testid="day-pick-chip"
              >
                {row.name}
              </button>
            );
          })}
        </div>
      ) : null}

      {sharedEvents.length > 0 ? (
        <div className="flex min-w-0 flex-col gap-1.5">
          {sharedEvents.map((event) => (
            <CalendarEventChip key={event.eventId} event={event} today={today} onClick={onEventClick} />
          ))}
        </div>
      ) : null}

      {rows.length === 0 ? (
        <p className="g-small g-muted m-0">{t('No athletes match these filters.')}</p>
      ) : (
        <GlassCard as="div" padding="none" className="min-w-0 overflow-hidden">
          <ul className="m-0 flex list-none flex-col p-0" aria-label={t('Athletes on {day}', { day: formatDayLabel(selectedDate) })}>
            {rows.map((row, index) => {
              const cell = row.cells.find((item) => item.date === selectedDate);
              const chips = cell?.chips ?? [];
              const athleteEvents = eventsOnDate(events.filter((event) => event.athleteId === row.athleteId), selectedDate);
              const ghosts = autofill.ghosts.get(boardCellKey(row.athleteId, selectedDate)) ?? [];
              const racePlan = autofill.raceGhosts.get(boardCellKey(row.athleteId, selectedDate));
              const isRest = chips.length === 0 && ghosts.length === 0 && autofill.restDaysFor(row.athleteId).includes(dayIndex(selectedDate));
              return (
                <li
                  key={row.athleteId}
                  className={`flex min-w-0 flex-col gap-2 px-3.5 py-2.5 ${index > 0 ? 'border-t border-g-hair-soft' : ''}`}
                  data-day-row={row.athleteId}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                  <GlassAvatar name={row.name} size="sm" className="max-[380px]:hidden" />
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                    <span className="min-w-0 break-words text-start font-semibold text-g-text">{row.name}</span>
                    <AthleteWeekFlags
                      result={autofill.results.get(row.athleteId)}
                      active={autofill.active}
                      rebalancing={Boolean(autofill.rebalancing[row.athleteId])}
                      onToggleRebalance={() => autofill.toggleRebalance(row.athleteId)}
                    />
                  </span>
                  <div className="flex min-w-0 max-w-[58%] shrink-0 flex-col items-end gap-1.5">
                    {athleteEvents.map((event) => (
                      <CalendarEventChip key={event.eventId} event={event} today={today} compact onClick={onEventClick} />
                    ))}
                    {chips.map((chip, chipIndex) => (
                      <div key={chip.id} className="flex min-w-0 items-center gap-1.5">
                        {chipIndex === chips.length - 1 ? <AddButton name={row.name} date={selectedDate} compact onAdd={() => onAdd(row.athleteId, selectedDate)} /> : null}
                        <DayChip
                          chip={chip}
                          open={openChipId === chip.id}
                          onOpenChange={(open) => onOpenChipChange(open ? chip.id : null)}
                          onAction={(action) => onAction(action, chip.assignment)}
                          onToggleKey={() => onToggleKey(chip.assignment)}
                          onShowInList={() => onShowInList(chip.assignment)}
                        />
                      </div>
                    ))}
                    {racePlan ? (
                      racePlan.status === 'ok'
                        ? <RaceGhostChip plan={racePlan} athleteName={row.name} onClick={() => onEditRace?.(row.athleteId, selectedDate)} />
                        : <RaceGoalMarker plan={racePlan} onAddGoal={onRaceEvent ? () => onRaceEvent(racePlan.eventId) : undefined} />
                    ) : null}
                    {ghosts.length > 0 ? (
                      <div className="flex min-w-0 flex-col items-stretch gap-1.5" data-testid="day-ghosts">
                        {ghosts.map((item) => (
                          <GhostChip key={item.id} item={item} athleteName={row.name} onClick={() => onEditGhost(row.athleteId, selectedDate)} />
                        ))}
                      </div>
                    ) : null}
                    {isRest ? <RestBlock label={t('Cancel rest day on {day}', { day: formatDayLabel(selectedDate) })} onCancel={() => onToggleRestDay(row.athleteId, selectedDate, false)} /> : null}
                    {chips.length === 0 ? <AddButton name={row.name} date={selectedDate} onAdd={() => onAdd(row.athleteId, selectedDate)} /> : null}
                  </div>
                  </div>
                  <AthleteWeekSummary
                    context={autofill.contextByAthlete.get(row.athleteId)}
                    result={autofill.results.get(row.athleteId)}
                    active={autofill.active}
                    busy={autofill.busyIds.includes(row.athleteId)}
                    onApprove={() => void autofill.approve([row.athleteId])}
                  />
                </li>
              );
            })}
          </ul>
        </GlassCard>
      )}

      {/* Sticky above the bottom navigation: the one accent button of the screen. */}
      <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center" data-testid="day-first-footer">
        {picked.size > 0 ? pickBar : footer}
      </div>
    </div>
  );
}

function AddButton({ name, date, compact = false, onAdd }: { name: string; date: string; compact?: boolean; onAdd: () => void }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 shrink-0 items-center justify-center rounded-g-md text-g-text-2 hover:bg-white/5 hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent ${compact ? 'min-w-11' : 'min-w-24 border border-dashed border-g-hair-strong px-4'}`}
      aria-label={t('Schedule a workout for {name} on {day}', { name, day: formatDayLabel(date) })}
      title={t('Schedule workout')}
      onClick={onAdd}
      data-testid="day-row-add"
    >
      <Plus className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

function DayChip({
  chip,
  open,
  onOpenChange,
  onAction,
  onToggleKey,
  onShowInList,
}: {
  chip: BoardChip<AssignedWorkout>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAction: (action: BoardMenuAction) => void;
  onToggleKey: () => void;
  onShowInList: () => void;
}) {
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={chip.pending}
          className={`flex min-h-11 w-full min-w-0 flex-col items-end justify-center gap-0.5 rounded-g-md border border-g-hair bg-white/[0.04] px-3 py-1.5 text-end hover:border-g-hair-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent ${chip.pending ? 'animate-pulse' : ''}`}
          aria-label={t('{name}, {status}. Open actions', { name: chip.name, status: chip.statusLabel })}
        >
          <span className="line-clamp-2 min-w-0 break-words t-small font-semibold leading-tight text-g-text">{chip.name}</span>
          <span className={`inline-flex min-w-0 items-center gap-1 t-caption font-medium ${TONE_TEXT[chip.tone]}`}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${TONE_DOT[chip.tone]}`} aria-hidden="true" />
            <span className="truncate">{chip.statusLabel}</span>
            <GarminChipMark assignment={chip.assignment} />
            <ReviewPendingMark assignment={chip.assignment} />
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className="z-[60] w-56" data-testid="board-chip-menu">
        <ChipMenuItems
          assignment={chip.assignment}
          pending={chip.pending}
          onAction={(action) => { onOpenChange(false); onAction(action); }}
          onToggleKey={() => { onOpenChange(false); onToggleKey(); }}
          onShowInList={() => { onOpenChange(false); onShowInList(); }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
