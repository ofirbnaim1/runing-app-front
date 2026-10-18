import type { CSSProperties } from 'react';
import type { ExecutionStatus } from '../../api/execution-status';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { getLocale, t } from '../../i18n/i18n.ts';
import type { WeekDay, WeekEntry } from '../../utils/athleteWeek.ts';
import { getExecutionStatusMeaning, STATUS_TONES } from '../../utils/statusTone.ts';
import { CalendarEventIcon } from '../calendar-events/CalendarEventChip';
import { eventChipText } from '../calendar-events/calendar-events';
import { getStatusChipLabel } from '../glass/status-chip.ts';
import { cn } from '../ui/utils';
import { getDayDots, getEntryStatus, kmText } from './calendar-week-model.ts';

/**
 * A workout mark: outline = still planned, filled = it happened. Colour by meaning from statusTone
 * (the word travels in the aria-label of the cell, so colour is never the only carrier).
 */
export function CalendarDot({ status, filled, className }: { status: ExecutionStatus; filled: boolean; className?: string }) {
  const color = STATUS_TONES[getExecutionStatusMeaning(status)].color;
  const style = { '--dot': color } as CSSProperties;
  return (
    <span
      aria-hidden="true"
      data-dot={filled ? 'filled' : 'outline'}
      data-status={status}
      className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-full', filled ? 'bg-[var(--dot)]' : 'border-2 border-[var(--dot)] bg-transparent', className)}
      style={style}
    />
  );
}

/** Title of an entry; an unnamed unplanned run reads "Unplanned" (one tag only, never a second one). */
export function getEntryTitle(entry: Pick<WeekEntry, 'title' | 'state'>): string {
  const title = (entry.title || '').trim();
  if (title && title !== '—') return title;
  return entry.state === 'extra' ? t('Unplanned') : t('Workout');
}

/** Km of an entry: what was run, else what is planned ("~" marks an estimate). '' without a distance. */
export function getEntryKmText(entry: Pick<WeekEntry, 'actual' | 'plannedKm'>): string {
  if (entry.actual && entry.actual.km > 0) return `${kmText(entry.actual.km)} ${t('km')}`;
  if (entry.plannedKm && entry.plannedKm > 0) return `~${kmText(entry.plannedKm)} ${t('km')}`;
  return '';
}

function describeDay(day: WeekDay, events: CalendarEvent[]) {
  const [year, month, date] = day.dayKey.split('-').map(Number);
  const parts = [new Intl.DateTimeFormat(getLocale(), { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(year, month - 1, date))];
  if (day.isToday) parts.push(t('today'));
  parts.push(
    day.entries.length === 0
      ? t('no workouts')
      : day.entries.map((entry) => `${getEntryTitle(entry)}, ${getStatusChipLabel(getEntryStatus(entry))}`).join('; '),
  );
  if (events.length > 0) {
    parts.push(events.map((event) => `${t(event.type === 'race' ? 'Race' : event.type === 'unavailable' ? 'Unavailable' : 'Note')}: ${eventChipText(event)}`).join('; '));
  }
  return parts.join(', ');
}

const MAX_TEXT_ROWS = 3;

type TrainingCalendarCellProps = {
  day: WeekDay;
  inMonth: boolean;
  isSelected: boolean;
  onSelectDay: (dayKey: string) => void;
  /** Races, notes and away days that fall on this day. */
  events?: CalendarEvent[];
};

/**
 * One day of the month grid; the whole tile selects the day. Phones: day number and one dot per workout.
 * From `lg`: the same dots become rows of workout name and distance, wrapped (never cut) so the text is
 * readable at 100% zoom. A race day carries a flag.
 */
export function TrainingCalendarCell({ day, inMonth, isSelected, onSelectDay, events = [] }: TrainingCalendarCellProps) {
  const dots = getDayDots(day);
  const rows = day.entries.slice(0, MAX_TEXT_ROWS);
  const hidden = Math.max(day.entries.length - rows.length, 0);
  const dayNumber = Number(day.dayKey.slice(8, 10));
  const race = events.find((event) => event.type === 'race');

  return (
    <div
      className={cn(
        'relative flex w-full min-w-0 flex-col overflow-hidden rounded-g-md border text-start transition-colors',
        'min-h-[52px] items-center gap-1 px-1 py-1.5 lg:min-h-[116px] lg:items-stretch lg:gap-1.5 lg:p-2',
        isSelected
          ? 'border-g-accent/70 bg-g-accent/15'
          : day.isToday
            ? 'border-g-accent/40 bg-white/[0.045]'
            : 'border-g-hair bg-white/[0.025] hover:border-white/15 hover:bg-white/[0.05]',
        !inMonth && 'opacity-45',
      )}
      data-day={day.dayKey}
    >
      <button
        type="button"
        onClick={() => onSelectDay(day.dayKey)}
        aria-pressed={isSelected}
        aria-label={describeDay(day, events)}
        aria-current={day.isToday ? 'date' : undefined}
        className="absolute inset-0 h-full w-full cursor-pointer rounded-g-md bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-g-accent"
      />

      <span className="pointer-events-none relative flex min-w-0 items-center gap-1" aria-hidden="true">
        <span className={cn('g-num t-small font-semibold', day.isToday ? 'text-g-accent' : 'text-g-text')}>{dayNumber}</span>
        {day.isToday ? <span className="hidden t-caption font-semibold text-g-accent lg:inline">· {t('Today')}</span> : null}
        {race ? <CalendarEventIcon type="race" className="text-partial lg:hidden" /> : null}
      </span>

      <span className="pointer-events-none relative flex min-h-[10px] items-center justify-center gap-1 lg:hidden" aria-hidden="true" data-day-dots>
        {dots.slice(0, 4).map((dot) => <CalendarDot key={dot.key} status={dot.status} filled={dot.filled} />)}
      </span>

      <span className="pointer-events-none relative hidden min-w-0 flex-col gap-1.5 lg:flex" data-day-rows>
        {rows.map((entry) => {
          const status = getEntryStatus(entry);
          const km = getEntryKmText(entry);
          return (
            <span key={entry.id} className="flex min-w-0 flex-col gap-0.5 leading-tight" data-day-row>
              <span className="break-words t-caption font-semibold text-g-text [overflow-wrap:break-word]">{getEntryTitle(entry)}</span>
              <span className="flex min-w-0 items-center gap-1.5">
                <CalendarDot status={status} filled={status !== 'planned' && status !== 'cancelled'} />
                {km ? <span className="g-num t-caption text-g-sub">{km}</span> : null}
              </span>
            </span>
          );
        })}
        {hidden > 0 ? <span className="t-caption text-g-muted">{t('+{count} more', { count: hidden })}</span> : null}
        {events.filter((event) => event.type !== 'race').slice(0, 1).map((event) => (
          <span key={event.eventId} className="inline-flex min-w-0 items-center gap-1 t-caption text-g-text-2" data-day-events>
            <CalendarEventIcon type={event.type} />
            <span className="min-w-0 break-words">{eventChipText(event)}</span>
          </span>
        ))}
        {race ? (
          <span className="inline-flex min-w-0 items-center gap-1 t-caption font-medium text-g-text" data-day-events>
            <CalendarEventIcon type="race" className="text-partial" />
            <span className="min-w-0 break-words">{eventChipText(race)}</span>
          </span>
        ) : null}
      </span>
    </div>
  );
}
