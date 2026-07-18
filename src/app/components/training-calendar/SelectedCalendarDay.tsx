import { Card } from '../ui/card';
import { formatAppDate } from '../../utils/formatters';
import { CalendarWorkoutCard } from './CalendarWorkoutCard';
import type { CalendarWorkoutItem } from './types';

type SelectedCalendarDayProps = {
  selectedDate: string;
  workouts: CalendarWorkoutItem[];
  periodHasWorkouts: boolean;
  onOpenWorkout: (workout: CalendarWorkoutItem) => void;
};

export function SelectedCalendarDay({
  selectedDate,
  workouts,
  periodHasWorkouts,
  onOpenWorkout,
}: SelectedCalendarDayProps) {
  return (
    <section className="space-y-3">
      <div className="space-y-1 px-1">
        <h2 className="text-lg font-semibold text-white">{formatAppDate(selectedDate) || 'Selected day'}</h2>
        <p className="text-sm text-zinc-400">
          {workouts.length} workout{workouts.length === 1 ? '' : 's'}
        </p>
      </div>

      {workouts.length === 0 ? (
        <Card className="border-zinc-800 bg-zinc-900/60 p-4 text-sm text-zinc-400">
          {periodHasWorkouts ? 'No workouts for this day.' : 'No workouts in this range yet.'}
        </Card>
      ) : (
        <div className="space-y-3">
          {workouts.map((workout) => (
            <CalendarWorkoutCard key={workout.id} workout={workout} onOpen={onOpenWorkout} />
          ))}
        </div>
      )}
    </section>
  );
}
