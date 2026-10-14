import { CalendarDays } from 'lucide-react';
import { formatAppDate } from '../../utils/formatters';
import { CalendarWorkoutCard } from './CalendarWorkoutCard';
import type { CalendarWorkoutItem } from './types';

type SelectedCalendarDayProps = {
  selectedDate: string;
  todayKey: string;
  workouts: CalendarWorkoutItem[];
  periodHasWorkouts: boolean;
  onOpenWorkout: (workout: CalendarWorkoutItem) => void;
};

function formatEyebrow(dayKey: string, todayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number);
  if (!year || !month || !day) {
    return formatAppDate(dayKey) || 'Selected day';
  }

  const label = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(year, month - 1, day));
  return dayKey === todayKey ? `${label} · Today` : label;
}

export function SelectedCalendarDay({
  selectedDate,
  todayKey,
  workouts,
  periodHasWorkouts,
  onOpenWorkout,
}: SelectedCalendarDayProps) {
  return (
    <section className="g-glass g-card flex min-w-0 flex-col gap-5 p-[18px] lg:p-[22px]" aria-labelledby="calendar-selected-day">
      <div className="flex items-center justify-between gap-3">
        <h2 className="g-label m-0" id="calendar-selected-day">{formatEyebrow(selectedDate, todayKey)}</h2>
        {workouts.length > 1 ? <span className="g-small g-muted">{workouts.length} workouts</span> : null}
      </div>

      {workouts.length === 0 ? (
        <div className="flex flex-col items-start gap-2 py-2">
          <CalendarDays aria-hidden="true" className="h-5 w-5 text-g-muted" />
          <p className="g-small g-sub m-0">
            {periodHasWorkouts ? 'Nothing planned or recorded on this day.' : 'No workouts in this range yet.'}
          </p>
        </div>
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
