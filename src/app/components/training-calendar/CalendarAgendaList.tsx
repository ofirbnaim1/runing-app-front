import { ChevronRight } from 'lucide-react';
import { StatusBadge, ToneBadge } from '../glass';
import { formatDistanceValue } from '../../utils/formatters';
import { cn } from '../ui/utils';
import { getAgendaEmptyMessage } from './calendar-utils.ts';
import { canOpenCalendarWorkout } from './CalendarWorkoutCard';
import type { CalendarWorkoutItem } from './types';
import { getLocale, t } from '../../i18n/i18n.ts';

type CalendarAgendaListProps = {
  title: string;
  /** Items in day order; each item must have a displayDate. */
  items: CalendarWorkoutItem[];
  selectedDate?: string;
  emptyLabel: string;
  /** The range is still loading or failed: no empty line then (the screen shows the loader or error). */
  loading?: boolean;
  error?: boolean;
  onSelectDay: (dayKey: string) => void;
  onOpenWorkout: (workout: CalendarWorkoutItem) => void;
  className?: string;
};

function formatAgendaDay(dayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number);
  if (!year || !month || !day) return dayKey;
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'short', day: 'numeric' }).format(new Date(year, month - 1, day));
}

// A completed run reads best as its distance ("6.1 km"); the colour still follows executionStatus.
function getBadgeLabel(item: CalendarWorkoutItem) {
  if (item.executionStatus === 'completed' && item.primaryStatus === 'completed' && item.distanceMeters && item.distanceMeters > 0) {
    return `${formatDistanceValue(item.distanceMeters / 1000)} ${t('km')}`;
  }
  return null;
}

export function CalendarAgendaList({ title, items, selectedDate, emptyLabel, loading = false, error = false, onSelectDay, onOpenWorkout, className }: CalendarAgendaListProps) {
  const emptyMessage = getAgendaEmptyMessage({ loading, error, count: items.length, emptyLabel });
  return (
    <section className={cn('flex min-w-0 flex-col gap-2.5', className)} aria-label={title}>
      <h2 className="g-label m-0 px-1">{title}</h2>
      {items.length === 0 ? (
        emptyMessage ? (
          <div className="g-glass g-card p-[18px]">
            <p className="g-small g-muted m-0">{emptyMessage}</p>
          </div>
        ) : null
      ) : (
        <ul className="g-glass g-card m-0 flex list-none flex-col p-0 px-4 py-1.5">
          {items.map((item) => {
            const dayKey = item.displayDate ?? '';
            const label = getBadgeLabel(item);
            const canOpen = canOpenCalendarWorkout(item);
            return (
              <li key={`${dayKey}-${item.id}`} className="border-b border-g-hair-soft last:border-0">
                <button
                  type="button"
                  className={cn(
                    'flex min-h-[52px] w-full min-w-0 items-center gap-3 py-2.5 text-start',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-g-accent',
                    selectedDate === dayKey && 'text-g-accent',
                  )}
                  onClick={() => {
                    // One navigation per tap: open the workout, or select its day.
                    if (canOpen) onOpenWorkout(item);
                    else onSelectDay(dayKey);
                  }}
                >
                  <span className="g-small g-muted w-14 shrink-0">{formatAgendaDay(dayKey)}</span>
                  <span className="min-w-0 flex-1 truncate text-[15px] text-g-text">{item.title}</span>
                  {item.executionStatus ? (
                    <StatusBadge status={item.executionStatus} label={label} />
                  ) : (
                    <ToneBadge tone="neutral">{label ?? t('Unplanned')}</ToneBadge>
                  )}
                  {canOpen ? <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
