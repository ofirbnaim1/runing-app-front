import { ChevronLeft, ChevronRight } from 'lucide-react';
import { canGoToNextWeek, formatWeekRange, shiftWeek } from '../../utils/coachGlass';

type WeekNavigatorProps = {
  weekStart: string;
  currentWeekStart: string;
  onChange: (weekStart: string) => void;
  /** Accessible name prefix, e.g. "Team week". */
  label?: string;
  className?: string;
};

/** Previous / next week arrows (Sunday-first weeks) with a "This week" shortcut; next stops at the current week. */
export function WeekNavigator({ weekStart, currentWeekStart, onChange, label = 'Week', className }: WeekNavigatorProps) {
  const isCurrent = weekStart === currentWeekStart;
  const range = formatWeekRange(weekStart);

  return (
    <div className={`flex min-w-0 flex-wrap items-center gap-2 ${className ?? ''}`} role="group" aria-label={`${label}: ${range}`}>
      <button
        type="button"
        className="g-icon-btn disabled:cursor-not-allowed disabled:opacity-40"
        aria-label="Previous week"
        onClick={() => onChange(shiftWeek(weekStart, -1))}
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      </button>
      <span className="g-small g-num min-w-[8.5rem] text-center" aria-live="polite">{range}</span>
      <button
        type="button"
        className="g-icon-btn disabled:cursor-not-allowed disabled:opacity-40"
        aria-label="Next week"
        disabled={!canGoToNextWeek(weekStart, currentWeekStart)}
        onClick={() => onChange(shiftWeek(weekStart, 1))}
      >
        <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      </button>
      {!isCurrent ? (
        <button type="button" className="g-btn g-btn-sm" onClick={() => onChange(currentWeekStart)}>
          This week
        </button>
      ) : null}
    </div>
  );
}
