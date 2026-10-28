import { GitCompareArrows } from 'lucide-react';
import { Link } from 'react-router';
import { t } from '../../i18n/i18n.ts';
import { compareHref, pastRunsCompareIds } from '../../navigation/compareSelection.ts';
import { useSimilarWorkouts } from './useSimilarWorkouts';

/** A run's way into Compare: "Compare with past times (N)" for a repeated workout, else "Compare with similar runs". */
export function CompareWithPastLink({ athleteEmail, activityId }: { athleteEmail: string; activityId: string }) {
  const similar = useSimilarWorkouts(athleteEmail, activityId);
  if (!similar) return null;
  const ids = pastRunsCompareIds(activityId, similar);
  if (ids.length < 2) return null;
  const label = (similar.sameWorkoutCount ?? 0) > 0
    ? t('Compare with past times ({count})', { count: similar.sameWorkoutCount })
    : t('Compare with similar runs');
  return (
    <Link to={compareHref(ids)} className="g-meta-action" data-testid="compare-with-past-link">
      <GitCompareArrows aria-hidden="true" />
      {label}
    </Link>
  );
}
