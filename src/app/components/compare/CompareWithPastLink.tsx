import { GitCompareArrows } from 'lucide-react';
import { Link } from 'react-router';
import { t } from '../../i18n/i18n.ts';
import { compareHref, pastRunsCompareIds } from '../../navigation/compareSelection.ts';
import { useSimilarWorkouts } from './useSimilarWorkouts';

/** A run's way into Compare: one short "Compare" beside Share; past times of the same workout come first, else similar runs. */
export function CompareWithPastLink({ athleteEmail, activityId }: { athleteEmail: string; activityId: string }) {
  const similar = useSimilarWorkouts(athleteEmail, activityId);
  if (!similar) return null;
  const ids = pastRunsCompareIds(activityId, similar);
  if (ids.length < 2) return null;
  return (
    <Link to={compareHref(ids)} className="g-meta-action shrink-0" data-testid="compare-with-past-link">
      <GitCompareArrows aria-hidden="true" />
      {t('Compare')}
    </Link>
  );
}
