import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { calculateStepSummaries, type SmartWorkoutTotalsContext } from './workout-step-utils.ts';

/** Accepts the planned step tree, not a flattened list of repeat occurrences.
 * Unresolved Run leaves are skipped; the result describes the estimable Run portions.
 */
export function calculateRunAveragePace(
  steps: WorkoutStep[],
  context?: SmartWorkoutTotalsContext,
): number | null {
  let totalSeconds = 0;
  let totalMeters = 0;

  const visit = (nodes: WorkoutStep[], multiplier = 1) => {
    for (const step of nodes) {
      const type = step.stepType.trim().toLowerCase();
      if (type === 'repeat') {
        const count = Number.isFinite(step.repeatCount) ? Math.max(1, Number(step.repeatCount)) : 1;
        visit(step.children || [], multiplier * count);
        continue;
      }
      if (type !== 'run' || step.children?.length || step.plannedNotes.trim().toLowerCase() === 'walk') continue;
      const [summary] = calculateStepSummaries([step], context);
      const seconds = summary.finalTimeSeconds * multiplier;
      const meters = summary.finalDistanceMeters * multiplier;
      if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(meters) || meters <= 0) continue;
      totalSeconds += seconds;
      totalMeters += meters;
    }
  };

  visit(steps);
  const pace = (totalSeconds / totalMeters) * 1000;
  return Number.isFinite(pace) && pace > 0 ? pace : null;
}
