import { useCallback, useEffect, useState } from 'react';
import type { WorkoutStreamDto } from '../../api/contracts';
import { toApiError } from '../../api/client';
import { fetchWorkoutStreams } from '../../api/runcompare';

export type StreamState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; stream: WorkoutStreamDto };

/**
 * Loads the stream once for the whole workout page, so the route, charts, splits and the lap
 * tables (grade %) all read the same samples.
 */
export function useWorkoutStream(athleteEmail: string | null | undefined, activityId: string | null | undefined) {
  const [state, setState] = useState<StreamState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!athleteEmail || !activityId) return;
    let cancelled = false;
    setState({ status: 'loading' });
    fetchWorkoutStreams(athleteEmail, activityId)
      .then((stream) => {
        if (!cancelled) setState({ status: 'ready', stream });
      })
      .catch((err) => {
        if (!cancelled) setState({ status: 'error', message: toApiError(err).message });
      });
    return () => {
      cancelled = true;
    };
  }, [athleteEmail, activityId, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { state, retry };
}
