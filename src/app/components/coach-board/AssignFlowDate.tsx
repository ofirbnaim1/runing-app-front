import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, GripVertical, Loader2, Send, X } from 'lucide-react';
import { ltr, t, tn } from '../../i18n/i18n.ts';
import type { AssignedWorkout } from '../../api/planning-contracts';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { CalendarEventChip } from '../calendar-events/CalendarEventChip';
import { eventsForAthlete, eventsOnDate } from '../calendar-events/calendar-events';
import { boardCellKey } from './board-grid';
import { ghostLabel } from './week-autofill-view.ts';
import { cn } from '../ui/utils';
import { addDaysIso, describeBoardDay } from '../planning/assignment-board';
import { formatDayLabel } from '../planning/schedule-weeks';
import { isLiveAssignment, type AutofillSuggestion } from './week-autofill';
import { chipTag, dayCheck, pendingSummary, type PendingEntry } from './assign-flow';

// Assign flow, step 3: one day for everyone, or drag the new workout along an athlete's row to move only them.
// Saving schedules the workouts as pending; they go to Garmin together from the pending bar (any number of weeks).

export type AssignFlowDateProps = {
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
  onSave: (andNext: boolean) => void;
  onBack: () => void;
  pending: ReadonlyArray<PendingEntry>;
  onCancelPending: (entry: PendingEntry) => void;
  sending: boolean;
  onSendGarmin: () => void;
};

const DRAG_TYPE = 'application/x-rc-assign-day';

export function AssignFlowDate({
  weekStart, today, athletes, assignments, events, ghosts, groups, workoutType, chipLabel, dayForAll, onDayForAll, overrides, onOverride,
  saving, onSave, onBack, pending, onCancelPending, sending, onSendGarmin,
}: AssignFlowDateProps) {
  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => addDaysIso(weekStart, index)), [weekStart]);
  const [drag, setDrag] = useState<{ athleteId: string; from: string } | null>(null);
  const [over, setOver] = useState<{ athleteId: string; date: string } | null>(null);
  const [pendingOpen, setPendingOpen] = useState(false);
  const shortDay = (date: string) => {
    const info = describeBoardDay(date);
    return info ? `${info.weekday} ${info.day}` : date;
  };
  const weekdayOf = (date: string) => describeBoardDay(date)?.weekday ?? '';
  const dateOf = (athleteId: string) => overrides.get(athleteId) ?? dayForAll;
  const live = useMemo(() => assignments.filter((item) => isLiveAssignment(item as never)), [assignments]);
  const chipsOn = (athleteId: string, date: string) => live.filter((item) => item.athleteId === athleteId && item.scheduledDate.slice(0, 10) === date);
  const placed = athletes.filter((athlete) => dateOf(athlete.athleteId));
  const summary = pendingSummary(pending);

  const drop = (athleteId: string, date: string) => {
    setDrag(null);
    setOver(null);
    if (date < today) return;
    onOverride(athleteId, date === dayForAll ? null : date);
  };

  return (
    <div className="g-af-date" data-testid="assign-flow-date">
      <div className="g-af-days">
        <span className="g-af-quick-label">{t('One day for everyone')}</span>
        {days.map((date) => (
          <button
            key={date}
            type="button"
            className={cn('g-af-day-chip', dayForAll === date && 'is-on')}
            disabled={date < today}
            onClick={() => onDayForAll(date)}
            data-testid="assign-flow-day"
          >
            {shortDay(date)}
          </button>
        ))}
        <span className="g-af-hint">{t('Drag the workout along a row to move only that athlete')}</span>
      </div>

      <div className="g-af-table-wrap">
        <table className="g-af-table g-af-weekgrid">
          <thead>
            <tr>
              <th>{t('Athlete')}</th>
              {days.map((date) => <th key={date} className={cn(date === today && 'is-today')}>{shortDay(date)}</th>)}
              <th>{t('Day check')}</th>
            </tr>
          </thead>
          <tbody>
            {athletes.map((athlete) => {
              const date = dateOf(athlete.athleteId);
              const others = live.filter((item) => item.athleteId === athlete.athleteId);
              const ownEvents = eventsForAthlete(events, athlete.athleteId, groups);
              const target = over?.athleteId === athlete.athleteId ? over.date : '';
              const check = dayCheck(target || date, workoutType, others, weekdayOf, ownEvents);
              const dragging = drag?.athleteId === athlete.athleteId;
              return (
                <tr key={athlete.athleteId} data-testid="assign-flow-date-row">
                  <td className="g-af-athlete">
                    <b>{athlete.name}</b>
                    {overrides.has(athlete.athleteId) ? <div className="g-af-athlete-meta"><span className="g-af-adjusted">{t('Own day')}</span></div> : null}
                  </td>
                  {days.map((day) => {
                    const isNew = day === date;
                    const past = day < today;
                    return (
                      <td
                        key={day}
                        className={cn('g-af-day-cell', past && 'is-past', dragging && target === day && 'is-drop', dragging && isNew && 'is-source')}
                        onDragOver={(event) => {
                          if (!dragging || past) return;
                          event.preventDefault();
                          if (target !== day) setOver({ athleteId: athlete.athleteId, date: day });
                        }}
                        onDrop={(event) => { event.preventDefault(); if (dragging) drop(athlete.athleteId, day); }}
                        onClick={() => { if (!past && !isNew) onOverride(athlete.athleteId, day === dayForAll ? null : day); }}
                      >
                        {eventsOnDate(ownEvents, day).map((event) => (
                          <CalendarEventChip key={event.eventId} event={event} today={today} className="g-af-day-event" />
                        ))}
                        {chipsOn(athlete.athleteId, day).map((item) => (
                          <span key={item.assignedWorkoutId} className="g-af-day-existing" title={item.name}>{ltr(chipTag(item))}</span>
                        ))}
                        {(ghosts.get(boardCellKey(athlete.athleteId, day)) ?? []).map((item) => (
                          <span key={item.id} className="g-af-day-existing is-suggestion" title={t('Suggestions')}>{ltr(ghostLabel(item))}</span>
                        ))}
                        {isNew ? (
                          dragging ? (
                            <span className="g-af-day-ghost">{t('Dragging…')}</span>
                          ) : (
                            <span
                              className="g-af-day-new"
                              draggable
                              onDragStart={(event) => {
                                event.dataTransfer.setData(DRAG_TYPE, athlete.athleteId);
                                event.dataTransfer.effectAllowed = 'move';
                                setDrag({ athleteId: athlete.athleteId, from: day });
                              }}
                              onDragEnd={() => { setDrag(null); setOver(null); }}
                              data-testid="assign-flow-new-chip"
                            >
                              <GripVertical size={12} />{ltr(chipLabel)}
                            </span>
                          )
                        ) : null}
                      </td>
                    );
                  })}
                  <td className={cn('g-af-check-cell', check.tone === 'ok' && 'is-ok', check.tone === 'warn' && 'is-warn')}>
                    {dragging && target ? (
                      <span>{t('Drop here = {day}', { day: formatDayLabel(target) })} {check.tone === 'warn' ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}</span>
                    ) : check.label ? (
                      <span>{check.tone === 'warn' ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />} {check.label}</span>
                    ) : <span className="g-muted">{t('Pick a day')}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {summary.count > 0 ? (
        <div className="g-af-pending" data-testid="assign-flow-pending">
          <button type="button" className="g-af-pending-head" onClick={() => setPendingOpen((open) => !open)} aria-expanded={pendingOpen}>
            <b>{t('Waiting to be sent: {count}', { count: summary.count })}</b>
            <span className="g-muted"> · {tn(summary.weeks, '{count} week', '{count} weeks')}</span>
            <span className="g-af-pending-toggle">{pendingOpen ? t('Hide') : t('Show')}</span>
          </button>
          {pendingOpen ? (
            <ul className="g-af-pending-list">
              {pending.map((entry) => {
                const name = athletes.find((athlete) => athlete.athleteId === entry.athleteId)?.name;
                return (
                  <li key={entry.assignedWorkoutId}>
                    <span>{formatDayLabel(entry.date)}</span>
                    <b>{entry.name}</b>
                    <span className="g-muted">{name ?? entry.athleteEmail}</span>
                    <button type="button" className="g-af-pending-cancel" onClick={() => onCancelPending(entry)} aria-label={t('Cancel')}><X size={13} />{t('Cancel')}</button>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <button type="button" className="g-btn g-btn-sm g-btn-accent" disabled={sending} onClick={onSendGarmin} data-testid="assign-flow-send-garmin">
            {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            {t('Send to Garmin · {count} workouts in {weeks}', { count: summary.count, weeks: tn(summary.weeks, '{count} week', '{count} weeks') })}
          </button>
        </div>
      ) : null}

      <div className="g-af-footer">
        <button type="button" className="g-btn" onClick={onBack}><ChevronRight size={16} />{t('Back to paces')}</button>
        <span className="g-small g-muted">
          {placed.length < athletes.length ? tn(athletes.length - placed.length, '{count} athlete without a day', '{count} athletes without a day') : ''}
        </span>
        <div className="flex gap-2">
          <button type="button" className="g-btn" disabled={saving || placed.length === 0} onClick={() => onSave(true)} data-testid="assign-flow-save-next">
            {t('Schedule and continue to the next workout')}
          </button>
          <button type="button" className="g-btn g-btn-accent" disabled={saving || placed.length === 0} onClick={() => onSave(false)} data-testid="assign-flow-save">
            {saving ? <Loader2 size={14} className="animate-spin" /> : null}
            {tn(placed.length, 'Assign to {count} athlete', 'Assign to {count} athletes')}
            <ChevronLeft size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
