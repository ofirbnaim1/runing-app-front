import { EXECUTION_STATUS_LABELS } from '../../api/execution-status';
import { getBadgeToneClass, getExecutionStatusTone, type GlassTone } from '../glass';
import { cn } from '../ui/utils';
import type { CalendarDayCellModel, CalendarViewMode, CalendarWorkoutItem } from './types';

const DOT_CLASS: Record<GlassTone, string> = {
  actual: 'bg-actual',
  partial: 'bg-partial',
  missed: 'bg-missed',
  planned: 'bg-planned',
  neutral: 'bg-g-muted',
};

/** Glass tone of a calendar item, from the backend executionStatus only (neutral when absent). */
export function getCalendarItemTone(item: Pick<CalendarWorkoutItem, 'executionStatus'>): GlassTone {
  return item.executionStatus ? getExecutionStatusTone(item.executionStatus) : 'neutral';
}

export function CalendarStatusDot({ tone, className }: { tone: GlassTone; className?: string }) {
  return <span aria-hidden="true" className={cn('inline-block h-1.5 w-1.5 shrink-0 rounded-full', DOT_CLASS[tone], className)} />;
}

function describeCell(cell: CalendarDayCellModel) {
  const [year, month, day] = cell.dayKey.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const parts = [new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(date)];
  if (cell.isToday) parts.push('today');
  parts.push(
    cell.items.length === 0
      ? 'no workouts'
      : cell.items
        .map((item) => (item.executionStatus ? `${item.title}, ${EXECUTION_STATUS_LABELS[item.executionStatus]}` : item.title))
        .join('; '),
  );
  return parts.join(', ');
}

type TrainingCalendarCellProps = {
  cell: CalendarDayCellModel;
  viewMode: CalendarViewMode;
  onSelectDay: (dayKey: string) => void;
};

/**
 * One day of the calendar grid. Below `lg` it is a compact tile (number + status dots, like the mobile
 * day strip); from `lg` it lists the day's workouts as pills coloured by the backend executionStatus.
 */
export function TrainingCalendarCell({ cell, viewMode, onSelectDay }: TrainingCalendarCellProps) {
  const isWeek = viewMode === 'week';
  const pills = cell.items.slice(0, isWeek ? 5 : 2);
  const hiddenCount = Math.max(cell.items.length - pills.length, 0);
  const outsideMonth = !isWeek && !cell.inCurrentMonth;

  return (
    <button
      type="button"
      onClick={() => onSelectDay(cell.dayKey)}
      aria-pressed={cell.isSelected}
      aria-label={describeCell(cell)}
      aria-current={cell.isToday ? 'date' : undefined}
      className={cn(
        'flex w-full min-w-0 flex-col overflow-hidden rounded-g-md border text-left transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-g-accent',
        isWeek
          ? 'min-h-[60px] items-center gap-1.5 px-1 py-2 lg:min-h-[240px] lg:items-stretch lg:p-2.5'
          : 'min-h-[48px] items-center gap-1 px-1 py-1.5 lg:min-h-[104px] lg:items-stretch lg:gap-1.5 lg:p-2',
        cell.isSelected
          ? 'border-g-accent/70 bg-g-accent/15'
          : cell.isToday
            ? 'border-g-accent/40 bg-white/[0.045]'
            : 'border-g-hair bg-white/[0.025] hover:border-white/15 hover:bg-white/[0.05]',
        outsideMonth && 'opacity-45',
      )}
    >
      <span className="flex min-w-0 items-baseline gap-1">
        <span className={cn('g-num text-[13px] font-semibold', cell.isToday ? 'text-g-accent' : 'text-g-text')}>{cell.dayNumber}</span>
        {cell.isToday ? <span className="hidden text-[12px] font-semibold text-g-accent lg:inline">· Today</span> : null}
        {cell.monthLabel && !cell.isToday ? (
          <span className="hidden text-[10.5px] font-semibold uppercase tracking-[0.12em] text-g-muted lg:inline">{cell.monthLabel}</span>
        ) : null}
      </span>

      <span className="flex h-1.5 items-center justify-center gap-0.5 lg:hidden" aria-hidden="true">
        {cell.statuses.slice(0, 3).map((status) => (
          <CalendarStatusDot key={status} tone={getExecutionStatusTone(status)} />
        ))}
        {cell.statuses.length === 0 && cell.items.length > 0 ? <CalendarStatusDot tone="neutral" /> : null}
      </span>

      <span className="hidden min-w-0 flex-col gap-1 lg:flex" aria-hidden="true">
        {pills.map((item) => (
          <span
            key={item.id}
            className={cn('g-badge h-[22px] min-w-0 max-w-full shrink justify-start px-2 text-[11px]', getBadgeToneClass(getCalendarItemTone(item)))}
          >
            <span className="min-w-0 truncate">{item.title}</span>
          </span>
        ))}
        {hiddenCount > 0 ? <span className="g-small g-muted pl-1">+{hiddenCount} more</span> : null}
      </span>
    </button>
  );
}
