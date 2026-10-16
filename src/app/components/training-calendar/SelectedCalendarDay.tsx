import { CalendarDays } from 'lucide-react';
import { formatAppDate } from '../../utils/formatters';
import { getSelectedDayEmptyMessage } from './calendar-utils.ts';
import { CalendarWorkoutCard } from './CalendarWorkoutCard';
import type { CalendarWorkoutItem } from './types';
import { getLocale, t, tn } from '../../i18n/i18n.ts';

type SelectedCalendarDayProps = {
  selectedDate: string;
  todayKey: string;
  workouts: CalendarWorkoutItem[];
  periodHasWorkouts: boolean;
  /** While the range loads (or failed) the day shows no empty message, only the screen's loader or error. */
  loading?: boolean;
  error?: boolean;
  onOpenWorkout: (workout: CalendarWorkoutItem) => void;
};

function formatEyebrow(dayKey: string, todayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number);
  if (!year || !month || !day) {
    return formatAppDate(dayKey) || t('Selected day');
  }

  const label = new Intl.DateTimeFormat(getLocale(), { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(year, month - 1, day));
  return dayKey === todayKey ? t('{date} · Today', { date: label }) : label;
}

export function SelectedCalendarDay({
  selectedDate,
  todayKey,
  workouts,
  periodHasWorkouts,
  loading = false,
  error = false,
  onOpenWorkout,
}: SelectedCalendarDayProps) {
  const emptyMessage = getSelectedDayEmptyMessage({ loading, error, dayCount: workouts.length, periodHasWorkouts });
  return (
    <section className="g-glass g-card flex min-w-0 flex-col gap-5 p-[18px] lg:p-[22px]" aria-labelledby="calendar-selected-day">
      <div className="flex min-w-0 items-baseline gap-2.5">
        <h2 className="g-label m-0" id="calendar-selected-day">{formatEyebrow(selectedDate, todayKey)}</h2>
        {workouts.length > 1 ? <span className="g-small g-muted">· {tn(workouts.length, '{count} workout', '{count} workouts')}</span> : null}
      </div>

      {workouts.length === 0 ? (
        emptyMessage ? (
          <div className="flex flex-col items-start gap-2 py-2">
            <CalendarDays aria-hidden="true" className="h-5 w-5 text-g-muted" />
            <p className="g-small g-sub m-0">{emptyMessage}</p>
          </div>
        ) : null
      ) : (
        <div className="flex min-w-0 flex-col gap-6">
          {workouts.map((workout, index) => (
            <div key={workout.id} className={index > 0 ? 'border-t border-g-hair pt-6' : undefined}>
              <CalendarWorkoutCard workout={workout} onOpen={onOpenWorkout} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
