import { MoonStar } from 'lucide-react';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import type { AthleteWeek, WeekEntry } from '../../utils/athleteWeek.ts';
import { formatDuration, formatPaceText } from '../../utils/formatters';
import { WorkoutRow } from '../glass';
import { cn } from '../ui/utils';
import { DayEntries, DayHeading } from './CalendarDayPanel';
import { getEntryStatus } from './calendar-week-model.ts';
import { getEntryKmText } from './TrainingCalendarCell';

type CalendarWeekListProps = {
  week: AthleteWeek;
  selectedDate: string;
  details: Record<string, AssignedWorkout>;
  loading?: boolean;
  error?: boolean;
  onSelectDay: (dayKey: string) => void;
  onOpenPlan: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
};

function entryNumbers(entry: WeekEntry) {
  const run = entry.actual;
  return {
    distanceText: getEntryKmText(entry),
    durationText: run && run.seconds > 0 ? formatDuration(run.seconds) : entry.plannedSeconds ? `~${formatDuration(entry.plannedSeconds)}` : '',
    paceText: run?.pace ? formatPaceText(run.pace) : '',
  };
}

/**
 * The week as a vertical day axis: one block per day with its workouts (name, numbers, one status
 * chip). The selected day opens in place with the full workout cards; tapping any row selects its day.
 * Days are in reading order, Sunday first.
 */
export function CalendarWeekList({ week, selectedDate, details, loading = false, error = false, onSelectDay, onOpenPlan, onOpenRun }: CalendarWeekListProps) {
  return (
    <ol className="m-0 flex list-none min-w-0 flex-col p-0" aria-label={t('Day by day')} data-testid="week-timeline">
      {week.days.map((day) => {
        const selected = day.dayKey === selectedDate;
        return (
          <li
            key={day.dayKey}
            id={`week-day-${day.dayKey}`}
            className={cn('flex min-w-0 scroll-mt-4 flex-col gap-1 border-b border-g-hair-soft px-1 py-2.5 last:border-0', selected && 'rounded-g-md bg-g-accent/10 px-3')}
            data-testid="week-day"
            data-day={day.dayKey}
            data-selected={selected ? 'true' : undefined}
            aria-current={day.isToday ? 'date' : undefined}
          >
            <DayHeading dayKey={day.dayKey} isToday={day.isToday} count={day.entries.length} as="h3" />
            {selected ? (
              <DayEntries
                day={day}
                details={details}
                periodHasWorkouts={week.hasAnything}
                loading={loading}
                error={error}
                onOpenPlan={onOpenPlan}
                onOpenRun={onOpenRun}
              />
            ) : day.isRest ? (
              <button
                type="button"
                className="g-small g-muted inline-flex min-h-[44px] w-full items-center gap-2 bg-transparent p-0 text-start"
                onClick={() => onSelectDay(day.dayKey)}
                data-testid="week-rest-day"
              >
                <MoonStar aria-hidden="true" className="h-4 w-4" />
                {t('Rest day')}
              </button>
            ) : (
              <div className="flex min-w-0 flex-col">
                {day.entries.map((entry) => (
                  <WorkoutRow
                    key={entry.id}
                    status={getEntryStatus(entry)}
                    name={entry.state === 'extra' && !entry.title?.trim() ? '' : entry.title}
                    {...entryNumbers(entry)}
                    onClick={() => onSelectDay(day.dayKey)}
                  />
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
