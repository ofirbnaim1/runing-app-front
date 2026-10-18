import { useEffect, useRef, useState } from 'react';
import { getCoachAthleteTrainingProfile } from '../../../api/coach';
import { toApiError } from '../../../api/client';
import { calculateRace, type RaceCalculatorResponseDto } from '../../../api/race-calculator';
import { describeVdotSource } from '../../../utils/trainingProfile';
import { mapWithLimit } from '../../../utils/raceGroup';

export type RunnerState =
  | { status: 'loading' }
  | { status: 'novdot' }
  | { status: 'error'; message: string }
  | { status: 'ready'; vdot: number; vdotSource: string; response: RaceCalculatorResponseDto };

const PROFILE_LANES = 4;

/**
 * Loads each selected athlete's VDOT (training profile) and the backend prediction for that VDOT.
 * The Daniels maths stays on the server; this hook only fans out the calls (4 at a time) and caches
 * them, so ticking a whole group costs one request per runner and one per distinct VDOT.
 */
export function useRunnerPredictions(ids: readonly string[]) {
  const [states, setStates] = useState<Record<string, RunnerState>>({});
  const profiles = useRef(new Map<string, Promise<{ vdot: number; source: string } | null>>());
  const calcs = useRef(new Map<number, Promise<RaceCalculatorResponseDto>>());
  const key = ids.join('|');

  useEffect(() => {
    const missing = ids.filter((id) => !profiles.current.has(id));
    for (const id of missing) {
      profiles.current.set(id, getCoachAthleteTrainingProfile(id).then((profile) => {
        const value = profile.vdot?.value;
        return typeof value === 'number' && Number.isFinite(value) ? { vdot: value, source: describeVdotSource(profile.vdot) } : null;
      }));
    }
    const todo = ids.filter((id) => !states[id] || states[id].status === 'error');
    if (todo.length === 0) return undefined;
    setStates((current) => {
      const next = { ...current };
      for (const id of todo) next[id] = { status: 'loading' };
      return next;
    });
    void mapWithLimit(todo, PROFILE_LANES, async (id) => {
      let state: RunnerState;
      try {
        const profile = await profiles.current.get(id)!;
        if (!profile) {
          state = { status: 'novdot' };
        } else {
          let calc = calcs.current.get(profile.vdot);
          if (!calc) {
            calc = calculateRace({ vdot: profile.vdot });
            calcs.current.set(profile.vdot, calc);
          }
          state = { status: 'ready', vdot: profile.vdot, vdotSource: profile.source, response: await calc };
        }
      } catch (error) {
        profiles.current.delete(id);
        state = { status: 'error', message: toApiError(error).message };
      }
      setStates((current) => ({ ...current, [id]: state }));
    });
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return states;
}
