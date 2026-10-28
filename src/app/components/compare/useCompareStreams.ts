import { useEffect, useState } from 'react';
import type { WorkoutStreamDto } from '../../api/contracts';
import { fetchWorkoutStreams } from '../../api/runcompare';

/**
 * The second-by-second stream of every compared run, loaded in parallel. A run without a stream (or whose request
 * failed) maps to null; the chart then draws the runs that have one.
 */
export function useCompareStreams(athleteEmail: string | null | undefined, activityIds: ReadonlyArray<string>) {
  const key = activityIds.join(',');
  const [state, setState] = useState<{ key: string; streams: Record<string, WorkoutStreamDto | null> }>({ key: '', streams: {} });

  useEffect(() => {
    if (!athleteEmail || !key) return;
    let cancelled = false;
    const ids = key.split(',');
    void Promise.all(
      ids.map((id) => fetchWorkoutStreams(athleteEmail, id).then(
        (stream) => [id, stream?.hasStream ? stream : null] as const,
        () => [id, null] as const,
      )),
    ).then((entries) => {
      if (!cancelled) setState({ key, streams: Object.fromEntries(entries) });
    });
    return () => {
      cancelled = true;
    };
  }, [athleteEmail, key]);

  const ready = state.key === key;
  return { streams: ready ? state.streams : {}, loading: Boolean(athleteEmail && key) && !ready };
}
