import type { AssignedWorkout, UpdateAssignmentContentRequest } from '../../api/planning-contracts.ts';
import { toPlanSteps } from '../planning/workout-builder-state.ts';
import { blocksCode, blocksToSteps, type WorkoutBlock } from '../planning/workout-blocks.ts';
import { describeWorkout } from '../planning/workout-description.ts';

/**
 * What עריכה from a workout's card on the board changes: the name, code and steps, and the description written
 * from those same steps. The old text never stays: it would tell the athlete and the watch about the workout the
 * edit replaced (owner 2026-12-22, Amit: steps 3×3K@10K under "5 חזרות של 3 ק"מ בקצב חצי מרתון").
 */
export function boardEditPatch(
  assignment: Pick<AssignedWorkout, 'name' | 'workoutType'>,
  blocks: WorkoutBlock[],
): Pick<UpdateAssignmentContentRequest, 'name' | 'code' | 'steps' | 'description'> {
  const workoutType = assignment.workoutType ?? '';
  const code = blocksCode(workoutType, blocks);
  return {
    name: code || assignment.name,
    code,
    steps: toPlanSteps(blocksToSteps(blocks)),
    description: describeWorkout(workoutType, blocks),
  };
}
