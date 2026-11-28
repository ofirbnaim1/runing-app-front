// Two easy runs into one (owner 2026-11-28): a run dropped right on another easy run of the same athlete becomes
// one run with the two lengths added up. Only plain easy or recovery runs of the same measure (both by distance or
// both by time) merge; anything else is simply added to the day. Pure, no React.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { generateWorkoutCode, normalizeWorkoutType } from '../planning/workout-code.ts';

export type MergeableRun = {
  assignedWorkoutId: string;
  athleteId: string;
  workoutType?: string | null;
  status?: string | null;
  deliveryStatus?: string | null;
  resolvedSteps?: ReadonlyArray<WorkoutStep> | null;
};

const EASY_TYPES: ReadonlySet<string> = new Set(['easy', 'recovery']);
const kindOf = (step: WorkoutStep) => (step.stepType || '').toLowerCase();

type Size = { kind: 'distance'; meters: number } | { kind: 'time'; seconds: number };

function sizeOf(step: WorkoutStep): Size | null {
  const value = Number(step.durationValue);
  if (!Number.isFinite(value) || value <= 0) return null;
  switch ((step.durationUnit || '').toLowerCase()) {
    case 'km': return { kind: 'distance', meters: Math.round(value * 1000) };
    case 'meters': return { kind: 'distance', meters: Math.round(value) };
    case 'minutes': return { kind: 'time', seconds: Math.round(value * 60) };
    case 'seconds': return { kind: 'time', seconds: Math.round(value) };
    default: return null;
  }
}

/** A plain easy run: one continuous run, and nothing else but repeat blocks (the Strides that finish it). */
function plainRun(steps: ReadonlyArray<WorkoutStep>): { index: number; size: Size; repeats: WorkoutStep[] } | null {
  const runs = steps.map((step, index) => ({ step, index })).filter(({ step }) => kindOf(step) === 'run');
  if (runs.length !== 1) return null;
  if (steps.some((step) => kindOf(step) !== 'run' && kindOf(step) !== 'repeat')) return null;
  const size = sizeOf(runs[0].step);
  if (!size) return null;
  return { index: runs[0].index, size, repeats: steps.filter((step) => kindOf(step) === 'repeat') };
}

/**
 * The steps of `into` with the length of `added` added to its run. Strides stay once: those of `into`, else those
 * of `added`. Null when the two do not merge (not plain runs, or one by distance and one by time).
 */
export function mergeEasySteps(into: ReadonlyArray<WorkoutStep>, added: ReadonlyArray<WorkoutStep>): WorkoutStep[] | null {
  const base = plainRun(into);
  const extra = plainRun(added);
  if (!base || !extra || base.size.kind !== extra.size.kind) return null;
  const run = into[base.index];
  let length: Pick<WorkoutStep, 'durationValue' | 'durationUnit'>;
  if (base.size.kind === 'distance' && extra.size.kind === 'distance') {
    const meters = base.size.meters + extra.size.meters;
    length = (run.durationUnit || '').toLowerCase() === 'meters' ? { durationValue: meters, durationUnit: run.durationUnit } : { durationValue: meters / 1000, durationUnit: 'km' };
  } else if (base.size.kind === 'time' && extra.size.kind === 'time') {
    const seconds = base.size.seconds + extra.size.seconds;
    length = seconds % 60 === 0 ? { durationValue: seconds / 60, durationUnit: 'minutes' } : { durationValue: seconds, durationUnit: 'seconds' };
  } else {
    return null;
  }
  const merged = into.map((step, index) => (index === base.index ? { ...step, ...length } : step));
  return base.repeats.length === 0 ? [...merged, ...extra.repeats] : merged;
}

const isOpenEasyRun = (run: MergeableRun) =>
  EASY_TYPES.has(normalizeWorkoutType(run.workoutType))
  && (run.status ?? 'assigned') === 'assigned'
  && run.deliveryStatus !== 'completed';

/**
 * What `into` becomes when `dragged` is merged into it: its new steps and code (the name is the code, as after an
 * edit on the board). Null when the two do not merge, and the drop just adds the run to the day.
 */
export function mergedRunContent(dragged: MergeableRun | undefined, into: MergeableRun | undefined): { steps: WorkoutStep[]; code: string } | null {
  if (!dragged || !into || dragged.assignedWorkoutId === into.assignedWorkoutId || dragged.athleteId !== into.athleteId) return null;
  if (!isOpenEasyRun(dragged) || !isOpenEasyRun(into)) return null;
  const steps = mergeEasySteps(into.resolvedSteps ?? [], dragged.resolvedSteps ?? []);
  if (!steps) return null;
  return { steps, code: generateWorkoutCode(normalizeWorkoutType(into.workoutType), steps) };
}
