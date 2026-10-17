import { EXECUTION_STATUS_LABELS } from '../../api/execution-status';
import { getBadgeToneClass, getExecutionStatusTone, StatusGlyph, type GlassTone } from '../glass';
import { cn } from '../ui/utils';
import { getDayDistanceLabel, getPillDistanceLabel } from './calendar-utils.ts';
import { canOpenCalendarWorkout } from './CalendarWorkoutCard';
import type { CalendarDayCellModel, CalendarViewMode, CalendarWorkoutItem } from './types';
import { getLocale, t } from '../../i18n/i18n.ts';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { CalendarEventIcon } from '../calendar-events/CalendarEventChip';
import { eventChipText } from '../calendar-events/calendar-events';

/** Glass tone of a calendar item, from the backend executionStatus only (neutral when absent). */
export function getCalendarItemTone(item: Pick<CalendarWorkoutItem, 'executionStatus'>): GlassTone {
  return item.executionStatus ? getExecutionStatusTone(item.executionStatus) : 'neutral';
}

/** Status mark on a day cell: colour by meaning plus a shape (✓ ◐ ✕ ○ –), never colour alone. */
export function CalendarStatusDot({ tone, className }: { tone: GlassTone; className?: string }) {
  return <StatusGlyph tone={tone} size={8} className={className} />;
}

function spokenKm(label: string, suffix: string) {
  return label.startsWith('~') ? t('about {km} planned', { km: `${label.slice(1)}${suffix}` }) : `${label}${suffix}`;
}

function describeCell(cell: CalendarDayCellModel, events: CalendarEvent[] = []) {
  const [year, month, day] = cell.dayKey.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const parts = [new Intl.DateTimeFormat(getLocale(), { weekday: 'long', month: 'long', day: 'numeric' }).format(date)];
  if (cell.isToday) parts.push(t('today'));
  const km = getDayDistanceLabel(cell.items);
  if (km) parts.push(spokenKm(km, ` ${t('km')}`));
  parts.push(
    cell.items.length === 0
      ? t('no workouts')
      : cell.items
        .map((item) => (item.executionStatus ? `${item.title}, ${t(EXECUTION_STATUS_LABELS[item.executionStatus])}` : item.title))
        .join('; '),
  );
  if (events.length > 0) parts.push(events.map((event) => `${t(event.type === 'race' ? 'Race' : event.type === 'unavailable' ? 'Unavailable' : 'Note')}: ${eventChipText(event)}`).join('; '));
  return parts.join(', ');
}

function describePill(item: CalendarWorkoutItem) {
  const km = getPillDistanceLabel(item);
  return [
    t('Open {title}', { title: item.title || t('workout') }),
    km ? spokenKm(km, '') : '',
    item.executionStatus ? t(EXECUTION_STATUS_LABELS[item.executionStatus]) : '',
  ].filter(Boolean).join(', ');
}

type TrainingCalendarCellProps = {
  cell: CalendarDayCellModel;
  viewMode: CalendarViewMode;
  onSelectDay: (dayKey: string) => void;
  /** Opens a workout from its pill (desktop). Without it the pills only show. */
  onOpenWorkout?: (workout: CalendarWorkoutItem) => void;
  /** Races, notes and away days that fall on this day. */
  events?: CalendarEvent[];
};

/**
 * One day of the calendar grid. The whole tile selects the day. Below `lg` it is a compact tile
 * (number, km and status dots, like the mobile day strip); from `lg` it lists the day's workouts as
 * pills coloured by the backend executionStatus, each with its km, and a pill opens its workout.
 */
export function TrainingCalendarCell({ cell, viewMode, onSelectDay, onOpenWorkout, events = [] }: TrainingCalendarCellProps) {
  const isWeek = viewMode === 'week';
  const pills = cell.items.slice(0, isWeek ? 5 : 2);
  const hiddenCount = Math.max(cell.items.length - pills.length, 0);
  const outsideMonth = !isWeek && !cell.inCurrentMonth;
  const dayKm = getDayDistanceLabel(cell.items);

  return (
    <div
      className={cn(
        'relative flex w-full min-w-0 flex-col overflow-hidden rounded-g-md border text-start transition-colors',
        isWeek
          ? 'min-h-[60px] items-center gap-1 px-1 py-2 lg:min-h-[240px] lg:items-stretch lg:gap-1.5 lg:p-2.5'
          : 'min-h-[52px] items-center gap-0.5 px-1 py-1.5 lg:min-h-[104px] lg:items-stretch lg:gap-1.5 lg:p-2',
        cell.isSelected
          ? 'border-g-accent/70 bg-g-accent/15'
          : cell.isToday
            ? 'border-g-accent/40 bg-white/[0.045]'
            : 'border-g-hair bg-white/[0.025] hover:border-white/15 hover:bg-white/[0.05]',
        outsideMonth && 'opacity-45',
      )}
      data-day={cell.dayKey}
    >
      {/* The tile selects the day; the pills sit above it and open their workout. */}
      <button
        type="button"
        onClick={() => onSelectDay(cell.dayKey)}
        aria-pressed={cell.isSelected}
        aria-label={describeCell(cell, events)}
        aria-current={cell.isToday ? 'date' : undefined}
        className="absolute inset-0 h-full w-full cursor-pointer rounded-g-md bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-g-accent"
      />

      <span className="pointer-events-none relative flex min-w-0 items-baseline gap-1" aria-hidden="true">
        <span className={cn('g-num text-[13px] font-semibold', cell.isToday ? 'text-g-accent' : 'text-g-text')}>{cell.dayNumber}</span>
        {cell.isToday ? <span className="hidden text-[12px] font-semibold text-g-accent lg:inline">· {t('Today')}</span> : null}
        {cell.monthLabel && !cell.isToday ? (
          <span className="hidden text-[10.5px] font-semibold uppercase tracking-[0.12em] text-g-muted lg:inline">{cell.monthLabel}</span>
        ) : null}
      </span>

      {dayKm ? (
        <span className="g-num pointer-events-none relative text-[10.5px] leading-none text-g-sub lg:hidden" aria-hidden="true" data-day-km>{dayKm}</span>
      ) : null}

      {events.length > 0 ? (
        <span className="pointer-events-none relative flex min-w-0 flex-col gap-0.5" data-day-events>
          <span className="flex items-center justify-center gap-0.5 lg:hidden" aria-hidden="true">
            {events.slice(0, 3).map((event) => <CalendarEventIcon key={event.eventId} type={event.type} className={event.type === 'race' ? 'text-partial' : 'text-g-sub'} />)}
          </span>
          <span className="hidden min-w-0 flex-col gap-0.5 lg:flex">
            {events.slice(0, 2).map((event) => (
              <span key={event.eventId} className="inline-flex min-w-0 items-center gap-1 rounded-g-sm border border-g-hair bg-white/[0.04] px-1.5 py-0.5 text-[11px] text-g-text-2">
                <CalendarEventIcon type={event.type} className={event.type === 'race' ? 'text-partial' : undefined} />
                <span className="min-w-0 truncate">{eventChipText(event)}</span>
              </span>
            ))}
          </span>
        </span>
      ) : null}

      <span className="pointer-events-none relative flex h-2 items-center justify-center gap-0.5 lg:hidden" aria-hidden="true">
        {cell.statuses.slice(0, 3).map((status) => (
          <CalendarStatusDot key={status} tone={getExecutionStatusTone(status)} />
        ))}
        {cell.statuses.length === 0 && cell.items.length > 0 ? <CalendarStatusDot tone="neutral" /> : null}
      </span>

      <span className="pointer-events-none relative hidden min-w-0 flex-col gap-1 lg:flex">
        {pills.map((item) => {
          const km = getPillDistanceLabel(item);
          const title = item.title?.trim() && item.title.trim() !== '—' ? item.title.trim() : t('Unplanned');
          const pillClass = cn(
            'g-badge g-badge-plain h-auto min-h-7 min-w-0 max-w-full shrink gap-1.5 px-2 py-1 text-[11px]',
            isWeek ? 'flex-col items-start gap-0.5 py-1.5' : 'justify-start',
            getBadgeToneClass(getCalendarItemTone(item)),
          );
          const content = isWeek ? (
            <>
              <span className="w-full min-w-0 truncate text-start font-semibold">{title}</span>
              <span className="flex w-full min-w-0 items-center gap-1.5 opacity-80">
                <StatusGlyph tone={getCalendarItemTone(item)} size={9} />
                {km ? <span className="g-num">{km}</span> : null}
              </span>
            </>
          ) : (
            <>
              <StatusGlyph tone={getCalendarItemTone(item)} size={9} />
              <span className="min-w-0 flex-1 truncate text-start">{title}</span>
              {km ? <span className="g-num hidden shrink-0 opacity-80 xl:inline">{km}</span> : null}
            </>
          );
          return onOpenWorkout && canOpenCalendarWorkout(item) ? (
            <button
              key={item.id}
              type="button"
              className={cn(pillClass, 'pointer-events-auto cursor-pointer hover:brightness-125 focus-visible:outline-2 focus-visible:outline-g-accent')}
              aria-label={describePill(item)}
              data-calendar-pill
              onClick={(event) => {
                event.stopPropagation();
                onOpenWorkout(item);
              }}
            >
              {content}
            </button>
          ) : (
            <span key={item.id} className={pillClass} aria-hidden="true">{content}</span>
          );
        })}
        {hiddenCount > 0 ? <span className="g-small g-muted ps-1" aria-hidden="true">{t('+{count} more', { count: hiddenCount })}</span> : null}
      </span>
    </div>
  );
}
