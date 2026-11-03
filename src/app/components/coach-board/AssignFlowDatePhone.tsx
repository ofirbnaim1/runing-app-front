import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Loader2, Pencil, Send, X } from 'lucide-react';
import { ltr, t, tn } from '../../i18n/i18n.ts';
import type { AssignedWorkout, WorkoutStep } from '../../api/planning-contracts';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { BottomSheet } from '../glass';
import { CalendarEventChip } from '../calendar-events/CalendarEventChip';
import { eventsForAthlete, eventsOnDate } from '../calendar-events/calendar-events';
import { cn } from '../ui/utils';
import { addDaysIso, describeBoardDay, formatWeekRange } from '../planning/assignment-board';
import { formatDayLabel, shiftWeeks } from '../planning/schedule-weeks';
import { boardCellKey } from './board-grid';
import { ghostLabel } from './week-autofill-view.ts';
import { isLiveAssignment, type AutofillSuggestion } from './week-autofill';
import { chipTag, dayCheck, type PendingEntry } from './assign-flow';
import { libraryItemType } from './library-search';
import { NAME_COLUMN, dayFill, gridColumns, stepDay, swipeStep, typeColor } from './mobile-board';
import { useIsDesktopShell } from '../shell/ShellSlots';
import { FitOneLine } from '../brand/FitOneLine';

// Assign flow, step 3 (phone and desktop): the board itself. The chosen day is the wide column and shows the new workout
// as a dashed tile per athlete; a swipe moves the day (into the next week at the edges); a tap on a tile shows that
// athlete's paces, moves only that athlete or edits the workout only for them. Saving opens the summary of what waits for Garmin.

/** What the new workout comes to for one athlete (their adjustment and paces): code, km and main pace. */
export type AssignTile = { code: string; km: string; pace: string };

export type AssignFlowDatePhoneProps = {
  weekStart: string;
  today: string;
  athletes: ReadonlyArray<{ athleteId: string; name: string }>;
  assignments: ReadonlyArray<AssignedWorkout>;
  /** The board's races, notes and away days: each row shows the athlete's own, their groups' and club-wide ones. */
  events: ReadonlyArray<CalendarEvent>;
  groups: ReadonlyArray<{ groupId: string; memberAthleteIds?: ReadonlyArray<string> }>;
  /** The board's suggestions by board cell (dashed, not counted by the check). */
  ghosts: ReadonlyMap<string, ReadonlyArray<AutofillSuggestion>>;
  workoutType: string | null | undefined;
  /** The new workout's chip ("INT 8×800"). */
  chipLabel: string;
  dayForAll: string;
  onDayForAll: (date: string) => void;
  overrides: ReadonlyMap<string, string>;
  onOverride: (athleteId: string, date: string | null) => void;
  saving: boolean;
  onSave: () => void;
  /** The button's words: "שיבוץ ל{name} · {day}", "שיבוץ ל־N ספורטאים". */
  saveLabel?: string;
  /** "חזרה": the step before. */
  onBack?: () => void;
  onWeekChange: (weekStart: string) => void;
  tiles: ReadonlyMap<string, AssignTile>;
  /** "15/45 km" per athlete, as on the board. */
  weekKm: ReadonlyMap<string, string>;
  /** The athlete's own paces for the new workout, on top of the sheet a tile opens (2026-11-03). */
  paces?: (athleteId: string) => ReactNode;
  /** "עריכה רק ל{name}" in that sheet. */
  onEditOnly?: (athleteId: string) => void;
};

const typeOf = (item: AssignedWorkout) => libraryItemType({ name: item.name, workoutType: item.workoutType, steps: (item.resolvedSteps ?? []) as WorkoutStep[] });

export function AssignFlowDatePhone({
  weekStart, today, athletes, assignments, events, ghosts, groups, workoutType, chipLabel, dayForAll, onDayForAll, overrides, onOverride,
  saving, onSave, saveLabel, onBack, onWeekChange, tiles, weekKm, paces, onEditOnly,
}: AssignFlowDatePhoneProps) {
  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => addDaysIso(weekStart, index)), [weekStart]);
  const [moving, setMoving] = useState<string | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const live = useMemo(() => assignments.filter((item) => isLiveAssignment(item as never)), [assignments]);
  const weekdayOf = (date: string) => describeBoardDay(date)?.weekday ?? '';
  const dateOf = (athleteId: string) => overrides.get(athleteId) ?? dayForAll;
  const chipsOn = (athleteId: string, date: string) => live.filter((item) => item.athleteId === athleteId && item.scheduledDate.slice(0, 10) === date);
  const placed = athletes.filter((athlete) => dateOf(athlete.athleteId) >= today && dateOf(athlete.athleteId));
  const newType = workoutType ?? null;

  // A day is always chosen on the phone: the first one still ahead in the week.
  const firstOpen = days.find((date) => date >= today) ?? '';
  useEffect(() => {
    if (!dayForAll && firstOpen) onDayForAll(firstOpen);
  }, [dayForAll, firstOpen, onDayForAll]);
  const focusIndex = Math.max(0, days.indexOf(dayForAll || firstOpen));
  // The desktop has room for the whole week: every day wide, the chosen one marked.
  const desk = useIsDesktopShell();
  const columns = desk ? `${NAME_COLUMN} repeat(7, minmax(0,1fr))` : gridColumns(focusIndex);
  const wide = (index: number) => desk || index === focusIndex;

  const step = (direction: -1 | 1) => {
    // Past days are skipped; past an edge the neighbouring week (never back before this one).
    let index = focusIndex;
    for (;;) {
      const next = stepDay(index, direction);
      if (next.week !== 0) {
        if (next.week < 0 && weekStart <= today) return;
        onWeekChange(shiftWeeks(weekStart, next.week));
        return;
      }
      index = next.index;
      if (days[index] >= today) {
        onDayForAll(days[index]);
        return;
      }
    }
  };

  const checkFor = (athleteId: string, date: string) => dayCheck(
    date, workoutType, live.filter((item) => item.athleteId === athleteId), weekdayOf, eventsForAthlete(events, athleteId, groups),
  );
  const onDay = (date: string) => athletes.filter((athlete) => dateOf(athlete.athleteId) === date).length;
  const movingAthlete = athletes.find((athlete) => athlete.athleteId === moving) ?? null;

  return (
    <div className="g-af-pdate" data-testid="assign-flow-date">
      <div className="g-af-pdate-week" role="group" aria-label={t('Week')}>
        <button type="button" disabled={weekStart <= today} onClick={() => onWeekChange(shiftWeeks(weekStart, -1))} aria-label={t('Previous week')}><ChevronRight size={18} /></button>
        <span className="g-num">{t('Week {range}', { range: ltr(formatWeekRange(weekStart)) })}</span>
        <button type="button" onClick={() => onWeekChange(shiftWeeks(weekStart, 1))} aria-label={t('Next week')}><ChevronLeft size={18} /></button>
      </div>
      <p className="g-af-pdate-hint t-caption g-muted m-0">{t('A day for everyone above; a tap on a workout moves only that athlete')}</p>

      <div
        className="g-mboard g-af-pboard"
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
        <div role="grid" aria-label={t('Day and schedule')} className="min-w-0">
          <div role="row" className="g-mboard-head sticky top-[calc(env(safe-area-inset-top)+4rem)] z-20 grid" style={{ gridTemplateColumns: columns }}>
            <div role="columnheader" className="g-mboard-corner flex items-end px-2.5 pb-1.5">
              <span className="t-caption g-muted">{tn(athletes.length, '{count} athlete', '{count} athletes')}</span>
            </div>
            {days.map((date, index) => {
              const info = describeBoardDay(date);
              const focused = index === focusIndex;
              const past = date < today;
              return (
                <div role="columnheader" key={date} aria-selected={focused} className="min-w-0">
                  <button
                    type="button"
                    disabled={past}
                    className={cn('g-mboard-day flex h-full w-full min-w-0 flex-col items-center justify-end gap-0.5 px-0.5 pb-1.5 pt-2', focused && 'is-focused', past && 'opacity-40')}
                    aria-label={t('{day} for everyone', { day: formatDayLabel(date) })}
                    onClick={() => onDayForAll(date)}
                    data-testid="assign-flow-day"
                    data-date={date}
                  >
                    <span className={cn('t-caption font-semibold leading-none', date === today ? 'text-g-accent' : focused ? 'text-g-text' : 'text-g-muted')}>
                      {wide(index) ? info?.weekday : info?.weekday.charAt(0)}
                    </span>
                    <span className={cn('g-num leading-none', focused ? 'text-base font-bold text-g-text' : 't-small text-g-text-2', date === today && 'text-g-accent')}>{wide(index) ? info?.dayMonth : info?.day}</span>
                    <span className="g-mboard-fill" aria-hidden="true"><span style={{ inlineSize: `${Math.round(dayFill(onDay(date), athletes.length) * 100)}%` }} /></span>
                  </button>
                </div>
              );
            })}
          </div>

          {athletes.map((athlete) => {
            const date = dateOf(athlete.athleteId);
            const ownEvents = eventsForAthlete(events, athlete.athleteId, groups);
            const tile = tiles.get(athlete.athleteId);
            const check = checkFor(athlete.athleteId, date);
            return (
              <div role="row" key={athlete.athleteId} className="g-mboard-row grid" style={{ gridTemplateColumns: columns }} data-testid="assign-flow-date-row">
                <div role="rowheader" className="g-mboard-name min-w-0 px-2.5 py-2">
                  <FitOneLine lines={2} className="t-small font-semibold leading-tight text-g-text">{athlete.name}</FitOneLine>
                  {weekKm.get(athlete.athleteId) ? <span className="t-caption g-num text-g-muted">{ltr(weekKm.get(athlete.athleteId) ?? '')}</span> : null}
                </div>
                {days.map((day, index) => {
                  const chips = chipsOn(athlete.athleteId, day);
                  const isNew = day === date;
                  if (!wide(index)) {
                    return (
                      <div role="gridcell" key={day} className="g-mboard-slim min-w-0">
                        <span className="flex h-full min-h-7 w-full items-stretch justify-center gap-[3px] py-1.5">
                          {chips.map((item) => (
                            <span key={item.assignedWorkoutId} className="g-mboard-stripe" style={{ '--type': typeColor(typeOf(item)) } as CSSProperties} />
                          ))}
                          {isNew ? <span className="g-mboard-stripe is-new" style={{ '--type': typeColor(newType) } as CSSProperties} /> : null}
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div role="gridcell" key={day} className={cn('g-mboard-focus flex min-w-0 flex-col gap-1 p-1', desk && index !== focusIndex && 'is-side')}>
                      {eventsOnDate(ownEvents, day).map((event) => (
                        <CalendarEventChip key={event.eventId} event={event} today={today} className="g-af-day-event" />
                      ))}
                      {chips.map((item) => (
                        <span key={item.assignedWorkoutId} className="g-af-pexisting" style={{ '--type': typeColor(typeOf(item)) } as CSSProperties}>{ltr(chipTag(item))}</span>
                      ))}
                      {(ghosts.get(boardCellKey(athlete.athleteId, day)) ?? []).map((item) => (
                        <span key={item.id} className="g-af-pexisting is-suggestion">{ltr(ghostLabel(item))}</span>
                      ))}
                      {isNew ? (
                        <button
                          type="button"
                          className={cn('g-af-ptile', check.tone === 'warn' && 'is-warn')}
                          style={{ '--type': typeColor(newType) } as CSSProperties}
                          onClick={() => setMoving(athlete.athleteId)}
                          aria-label={paces ? t('Paces of {name}', { name: athlete.name }) : t('Move {name}', { name: athlete.name })}
                          data-testid="assign-flow-new-chip"
                        >
                          <span className="g-af-ptile-code">{ltr(tile?.code || chipLabel)}</span>
                          {tile?.km || tile?.pace ? (
                            <span className="g-af-ptile-meta g-num">
                              {tile.km ? <span>{tile.km}</span> : null}
                              {tile.pace ? <span>{tile.pace}</span> : null}
                            </span>
                          ) : null}
                          {check.tone === 'warn' ? <span className="g-af-ptile-warn"><AlertTriangle size={12} />{check.label}</span> : null}
                        </button>
                      ) : date && index === focusIndex ? (
                        <button type="button" className="g-af-pelsewhere" onClick={() => setMoving(athlete.athleteId)} data-testid="assign-flow-elsewhere">
                          {t('Own day')} · {describeBoardDay(date)?.weekday ?? formatDayLabel(date)}
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <div className="g-af-footer g-af-pfooter">
        <div className="g-af-pfooter-actions">
          {onBack ? <button type="button" className="g-btn" onClick={onBack} data-testid="assign-flow-back">{t('Back')}</button> : null}
          <button type="button" className="g-btn g-btn-accent" disabled={saving} onClick={onSave} data-testid="assign-flow-save">
            {saving ? <Loader2 size={14} className="animate-spin" /> : null}
            {saveLabel ?? tn(placed.length, 'Assign to {count} athlete', 'Assign to {count} athletes')}
          </button>
        </div>
      </div>

      <BottomSheet
        open={movingAthlete !== null}
        onOpenChange={(open) => { if (!open) setMoving(null); }}
        title={movingAthlete ? (paces ? t('Paces of {name}', { name: movingAthlete.name }) : t('Move {name}', { name: movingAthlete.name })) : ''}
        description={t('Only this athlete moves; the others stay on {day}', { day: dayForAll ? formatDayLabel(dayForAll) : '—' })}
        data-testid="assign-flow-move"
      >
        {movingAthlete ? (
          <div className="g-af-pmove">
            {paces ? (
              <>
                <div data-testid="assign-flow-move-paces">{paces(movingAthlete.athleteId)}</div>
                <b className="t-small text-g-text">{t('Another day for {name}', { name: movingAthlete.name })}</b>
              </>
            ) : null}
            <div className="g-af-pmove-days">
              {days.map((day) => {
                const check = checkFor(movingAthlete.athleteId, day);
                const on = dateOf(movingAthlete.athleteId) === day;
                const info = describeBoardDay(day);
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={day < today}
                    className={cn('g-af-pmove-day', on && 'is-on', check.tone === 'warn' && 'is-warn')}
                    onClick={() => { onOverride(movingAthlete.athleteId, day === dayForAll ? null : day); setMoving(null); }}
                    aria-pressed={on}
                    data-testid="assign-flow-move-day"
                    data-date={day}
                  >
                    <span className="t-caption">{info?.weekday}</span>
                    <b className="g-num">{info?.day}</b>
                    {check.tone === 'warn' ? <AlertTriangle size={12} aria-label={check.label} /> : <span className="g-af-pmove-dot" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            {(() => {
              const check = checkFor(movingAthlete.athleteId, dateOf(movingAthlete.athleteId));
              return check.label ? (
                <p className={cn('g-af-pmove-check t-small m-0', check.tone === 'warn' && 'is-warn')}>
                  {check.tone === 'warn' ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}{check.label}
                </p>
              ) : null;
            })()}
            {overrides.has(movingAthlete.athleteId) ? (
              <button type="button" className="g-btn w-full" onClick={() => { onOverride(movingAthlete.athleteId, null); setMoving(null); }}>
                {t('Same day as everyone')}
              </button>
            ) : null}
            {onEditOnly ? (
              <button type="button" className="g-btn w-full" onClick={() => { const id = movingAthlete.athleteId; setMoving(null); onEditOnly(id); }} data-testid="assign-flow-move-edit">
                <Pencil size={14} /> {t('Edit only for {name}', { name: movingAthlete.name })}
              </button>
            ) : null}
          </div>
        ) : null}
      </BottomSheet>
    </div>
  );
}

export type AssignPendingSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: ReadonlyArray<PendingEntry>;
  names: ReadonlyMap<string, string>;
  onCancelPending: (entry: PendingEntry) => void;
  sending: boolean;
  onSendGarmin: () => void;
  onAnother: () => void;
  onBackToBoard: () => void;
  /** The sheet's title instead of the count (החלפת אימון: "האימון הוחלף"). */
  title?: string;
};

/** After a save: what this "שיבוץ" placed, by day, each one cancellable, and where to go next. */
export function AssignPendingSheet({ open, onOpenChange, pending, names, onCancelPending, sending, onSendGarmin, onAnother, onBackToBoard, title }: AssignPendingSheetProps) {
  const byDay = useMemo(() => {
    const map = new Map<string, PendingEntry[]>();
    [...pending].sort((a, b) => a.date.localeCompare(b.date)).forEach((entry) => map.set(entry.date, [...(map.get(entry.date) ?? []), entry]));
    return [...map.entries()];
  }, [pending]);
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={title ?? (pending.length > 0 ? t('Waiting to be sent: {count}', { count: pending.length }) : t('Nothing waiting to be sent'))}
      description={t('Sending puts the workouts on each athlete\'s watch and notifies them. You can also send later from the board.')}
      data-testid="assign-flow-summary"
      footer={(
        <div className="g-af-psummary-actions">
          {pending.length > 0 ? (
            <button type="button" className="g-btn g-btn-accent w-full" disabled={sending} onClick={onSendGarmin} data-testid="assign-flow-send-garmin">
              {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {tn(pending.length, 'Send {count} workout to Garmin', 'Send {count} workouts to Garmin')}
            </button>
          ) : null}
          <button type="button" className="g-btn w-full" onClick={onAnother} data-testid="assign-flow-another">{t('Another workout for the same athletes')}</button>
          <button type="button" className="g-btn w-full" onClick={onBackToBoard} data-testid="assign-flow-back-board">{t('Close')}</button>
        </div>
      )}
    >
      <div className="g-af-psummary">
        {byDay.map(([date, entries]) => (
          <section key={date} className="g-af-psummary-day">
            <h3 className="t-caption g-muted m-0">{formatDayLabel(date)}</h3>
            <ul className="g-mboard-list m-0 list-none p-0">
              {entries.map((entry) => (
                <li key={entry.assignedWorkoutId} className="g-af-psummary-row">
                  <span className="min-w-0">
                    <FitOneLine lines={2} className="t-small font-bold" data-testid="assign-flow-summary-name">{names.get(entry.athleteId) ?? entry.athleteEmail}</FitOneLine>
                    <span className="t-caption g-muted block truncate">{ltr(entry.name)}</span>
                  </span>
                  {entry.replaced ? null : <button type="button" className="g-af-pending-cancel" onClick={() => onCancelPending(entry)} aria-label={t('Cancel')}><X size={13} />{t('Cancel')}</button>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </BottomSheet>
  );
}
