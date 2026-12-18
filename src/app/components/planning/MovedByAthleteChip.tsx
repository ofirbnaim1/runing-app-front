import { ArrowLeftRight } from 'lucide-react';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { coachMovedTip } from '../../utils/moveToToday.ts';

/**
 * The coach's mark on a workout its athlete moved to today ("⇄ הועבר"), with the app's hover bubble:
 * "{first name} העביר מרביעי, 16.12". Nothing for a workout the athlete did not move (a coach reschedule clears it).
 * `compact` drops the word and keeps the arrows, for a cell too narrow for both.
 */
export function MovedByAthleteChip({ assignment, athleteName, compact = false, className = '' }: {
  assignment: Pick<AssignedWorkout, 'movedByAthleteAt' | 'movedByAthleteFromDate'>;
  athleteName?: string | null;
  compact?: boolean;
  className?: string;
}) {
  if (!assignment.movedByAthleteAt) return null;
  const tip = coachMovedTip(athleteName, assignment.movedByAthleteFromDate) || t('Moved');
  return (
    <span
      className={`g-moved-chip inline-flex shrink-0 items-center gap-1 rounded-full border border-g-hair bg-white/[0.04] px-2 py-0.5 t-caption font-medium text-g-text-2 ${className}`}
      title={tip}
      aria-label={`${t('Moved')}: ${tip}`}
      data-testid="moved-by-athlete"
    >
      <ArrowLeftRight className="h-3 w-3 shrink-0" aria-hidden="true" />
      {compact ? null : <span>{t('Moved')}</span>}
    </span>
  );
}
