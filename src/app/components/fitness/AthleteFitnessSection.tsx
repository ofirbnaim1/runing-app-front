import { useEffect, useState } from 'react';
import { toApiError } from '../../api/client';
import { fetchMyFitness } from '../../api/runcompare';
import { isEndpointUnavailable } from '../../utils/coachGlass';
import { FitnessCard, type FitnessLoad } from './FitnessCard';

/** Athlete's own "Fitness & form" card: the last 90 days (B16). */
export function AthleteFitnessSection() {
  const [load, setLoad] = useState<FitnessLoad>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoad({ status: 'loading' });
    fetchMyFitness(90)
      .then((data) => {
        if (!cancelled) setLoad({ status: 'ready', data });
      })
      .catch((error) => {
        if (cancelled) return;
        setLoad(isEndpointUnavailable(error) ? { status: 'unavailable' } : { status: 'error', message: toApiError(error).message });
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  return <FitnessCard load={load} audience="you" labelId="weekly-fitness-title" onRetry={() => setReloadKey((value) => value + 1)} />;
}
