import { createContext, useContext } from 'react';
import type { Athlete } from '../../api/planning-contracts';
import type { AthletePaceContext } from '../coach-board/athlete-estimate';

/** One athlete whose Daniels paces the builder shows next to a VDOT target ("≈ 4:35/km for Dana"). */
export type BuilderPaceAthlete = { id: string; name: string; context: AthletePaceContext };

export const BuilderPaceContext = createContext<BuilderPaceAthlete | null>(null);

export function useBuilderPaceAthlete(): BuilderPaceAthlete | null {
  return useContext(BuilderPaceContext);
}

/** The max HR of the one athlete the builder edits for; null in the Library or for several athletes. */
export const BuilderMaxHrContext = createContext<number | null>(null);

/** Active athletes with Daniels paces, by name: the choices for the Library builder's pace preview. */
export function paceAthletesFrom(
  athletes: ReadonlyArray<Athlete>,
  nameOf: (athlete: Athlete) => string,
): BuilderPaceAthlete[] {
  return athletes
    .filter((athlete) => athlete.status !== 'archived' && athlete.paceAnchors)
    .map((athlete) => ({
      id: athlete.athleteId,
      name: nameOf(athlete),
      context: { anchors: athlete.paceAnchors, thresholdPaceSeconds: athlete.thresholdPaceSeconds, maxHr: athlete.maxHr },
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
