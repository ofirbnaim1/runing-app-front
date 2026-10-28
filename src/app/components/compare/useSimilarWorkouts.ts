import { useEffect, useState } from 'react';
import type { SimilarWorkoutsResponseDto } from '../../api/contracts';
import { fetchSimilarWorkouts } from '../../api/runcompare';

/** The past runs grouped against one run; null while loading, on an error or with no run. */
export function useSimilarWorkouts(athleteEmail: string | null | undefined, activityId: string | null | undefined) {
  const [similar, setSimilar] = useState<SimilarWorkoutsResponseDto | null>(null);
  useEffect(() => {
    setSimilar(null);
    if (!athleteEmail || !activityId) return;
    let cancelled = false;
    fetchSimilarWorkouts(athleteEmail, activityId)
      .then((result) => { if (!cancelled) setSimilar(result); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [athleteEmail, activityId]);
  return similar;
}
