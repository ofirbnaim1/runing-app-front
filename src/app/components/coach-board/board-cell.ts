import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { splitCodeTotal } from '../planning/workout-code-reading.ts';
import { estimateLeaf, estimateWorkoutForAthlete, feelWordOf, type AthletePaceContext } from './athlete-estimate.ts';
import { recipeRows } from './workout-recipe.ts';

// Board studio, stage 5: a workout in a board cell (option B). No chart: the type tag, the main block's code,
// the distance and the main pace for this athlete, and an edge in the workout's intensity.

export type CellEdge = 'hard' | 'easy' | 'recovery';

export type CellSummary = {
  /** The main block without the type prefix: "5×(1.5K+90s)@10K". */
  block: string;
  meters: number | null;
  /** This athlete's pace on the main block (or the run when there is none), sec/km. */
  mainPace: number | null;
  edge: CellEdge;
};

/** "INTV·5×(1.5K+90s)@10K·~12.5KM" → "5×(1.5K+90s)@10K"; a code with no type prefix stays whole. */
export function mainBlockOf(code: string | null | undefined): string {
  const { head } = splitCodeTotal(code);
  const at = head.indexOf('·');
  return (at > 0 && /^[A-Z]{2,5}$/.test(head.slice(0, at)) ? head.slice(at + 1) : head).trim();
}

export function cellSummary(input: {
  steps: ReadonlyArray<WorkoutStep>;
  code: string | null | undefined;
  pace: AthletePaceContext | null | undefined;
  /** The backend's estimate, used when the athlete's paces cannot give a distance. */
  estimatedMeters?: number | null;
}): CellSummary {
  const context = input.pace ?? { anchors: null };
  const rows = recipeRows(input.steps);
  const main = rows.find((row) => row.main) ?? rows.find((row) => row.part === 'run') ?? null;
  const estimate = estimateWorkoutForAthlete(input.steps, context);
  const meters = estimate.status === 'complete' && estimate.meters > 0
    ? estimate.meters
    : input.estimatedMeters && input.estimatedMeters > 0 ? input.estimatedMeters : null;
  const edge: CellEdge = rows.some((row) => row.main) ? 'hard' : rows.some((row) => row.part === 'run' || row.part === 'strides') ? 'easy' : 'recovery';
  // A main block run by feel shows no pace: its code already says "@fast".
  const mainPace = main && !feelWordOf(main.step.plannedNotes) ? estimateLeaf(main.step, context).pace : null;
  return { block: mainBlockOf(input.code), meters, mainPace, edge };
}
